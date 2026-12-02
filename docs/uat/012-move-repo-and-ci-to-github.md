# UAT — Slice 012: Move the repo to GitHub and deploy staging with GitHub Actions

**Jira:** [PLAY-68](https://masterbarragan.atlassian.net/browse/PLAY-68) · **Spec:** [docs/slices/012-move-repo-and-ci-to-github.md](../slices/012-move-repo-and-ci-to-github.md)

**Repo:** https://github.com/masterbarragan/cpq-system · **Staging:** https://cpq-staging-160000359021.us-east4.run.app (team-only, don't share)

## How this checklist works

Nothing is committed before `/approve`, and the workflows only run once they are committed to `main`. So there are two phases:

- **Phase 1 (now, before `/approve 012`):** the repo copy, the GCP provider and binding, the 6 repository variables, and the workflow files as uncommitted files. Run the rows marked **1**.
- **Phase 2 (after `/approve 012` and the push to `main`):** the first GitHub Actions run deploys staging. Run the rows marked **2**, including the branch probes. A failing first run is fixed with `/revise 012`.

Mark each row ✅ or ❌, and add a note for anything that looks off.

## Setup

In PowerShell:

```powershell
$GH = "masterbarragan/cpq-system"
$S  = "https://cpq-staging-160000359021.us-east4.run.app"
$L  = "http://localhost:8000"
```

- **Tools:** `gh` (logged in), `git`, `gcloud` (project `cpq-project-515816`), `curl.exe`.
- **SQL:** Supabase Dashboard › project › SQL Editor.
- **Reseed before the staging data checks (Phase 2):** GitHub › Actions › **staging reseed** › Run workflow › branch `main` › Run workflow, and wait until it's green.
- **Local API (A13 only):** from `backend/`: `uv run alembic upgrade head ; uv run python -m app.seed --reset ; uv run uvicorn app.main:app --port 8000`.

**GitLab is frozen:** don't push to `gitlab.com/masterbarragan/cpq-system` from now on. It keeps working as the fallback until slice 013.

### Branch probes (Phase 2)

Push each from a clone of the GitHub repo. Don't merge any of them, and delete each afterwards with `git push origin --delete <branch>`.

| Probe | Branch | Change | Then |
|---|---|---|---|
| B1 | `qa/frontend-only` | add a comment line to `frontend/src/main.tsx` | open a **draft** pull request into `main` |
| B2 | `qa/image-only` | add a comment line to `.dockerignore` | |
| B3 | `qa/docs-only` | add `docs/qa-probe.md` with one line | |
| B4 | `qa/failing-test` | add `backend/tests/test_qa_probe.py` with `def test_probe(): assert 1 == 2` | |
| B5 | `qa/wif-refused` | add `.github/workflows/qa-wif-probe.yml` (below) | |
| B6 | `qa/frontend-only` | push a second commit, then a third within 30 s | |
| M1 | `main` (optional, your OK) | push the B4 file to `main` (`qa: deliberately failing test, revert follows`), wait for CI, then `git revert` it and push | |

B5 workflow file:

```yaml
name: qa-wif-probe
on: { push: { branches: [qa/wif-refused] } }
permissions: { contents: read, id-token: write }
jobs:
  probe:
    runs-on: ubuntu-24.04
    steps:
      - uses: google-github-actions/auth@v3
        with:
          workload_identity_provider: ${{ vars.GCP_WIF_PROVIDER }}
          service_account: ${{ vars.GCP_CI_SA }}
      - run: gcloud run services describe cpq-staging --region us-east4
```

## API

| # | AC | Phase | Request | Expected | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| A1 | AC1 | 1 | `gh api repos/$GH --jq '{private, default_branch, visibility}'` | `{"default_branch":"main","private":true,"visibility":"private"}` | ✅ | `{"default_branch":"main","private":true}`, repo id 1477115505 (checked by Claude, 2026-11-29) |
| A2 | AC1 | 1 | `gh api repos/$GH/commits/ef8e3d2 --jq .sha`, then the same for `059a3e3` and `ad9df28`; error case `gh api repos/$GH/commits/0000000` | three full 40-character SHAs starting with those prefixes / 422 `No commit found for SHA: 0000000` | ✅ | `ef8e3d2d…`, `059a3e3c…`, `ad9df280…` resolve with full SHAs (checked by Claude, 2026-11-29) |
| A3 | AC2 | 2 | `curl.exe -s $S/api/health` | `{"status":"ok","db":"postgresql","version":"<first 8 chars of the main head SHA>"}` | ✅ | f1871ba4 — `{"status":"ok","db":"postgresql","version":"f1871ba4"}` (2026-11-29) |
| A4 | AC2, AC12 | 2 | `gh api "repos/$GH/actions/runs?branch=main&event=push&per_page=1" --jq '.workflow_runs[0] \| {id, name, head_sha, conclusion, run_started_at, updated_at}'`, then `gh api repos/$GH/actions/runs/<id>/jobs --jq '.jobs[] \| [.name, .conclusion] \| @tsv'` | `CI`, `success`; jobs `changes`, `test:backend`, `test:frontend`, `build:image`, `release:staging` all `success`. Write the duration (updated − started) in the notes | ✅ | run 46324697664: all 5 jobs success; 23:41:44 → 23:43:51 UTC = 2 min 7 s; last GitLab `main` push pipeline (3127174253) took 2 min 39 s |
| A5 | AC3 | 2 (M1) | after the M1 failing run: `curl.exe -s $S/api/health`, and the A4 jobs call for that run | `version` unchanged from A3; `test:backend` `failure`, `release:staging` `skipped`. After the revert's run: `version` = the revert's 8-char SHA | | |
| A6 | AC4 | 2 (B1, B2) | the A4 jobs call for the B1 run, then the B2 run | B1: `changes` and `test:frontend` success, the others skipped. B2: `changes` and `build:image` success, both tests skipped. `release:staging` skipped in both | ✅ | B1 (13f98c60): changes, test:frontend success; others skipped. B2 (7f8b15c2): changes, build:image success; others skipped. release:staging skipped in both |
| A7 | AC4 | 2 (B1) | `gh pr checks <B1 PR number> -R $GH` | only `changes` and `test:frontend` passed; no `release:staging` success | ✅ | PR #1: changes pass, test:frontend pass; test:backend, build:image, release:staging skipping |
| A8 | AC5 | 2 (B3) | `gh api repos/$GH/commits/<B3 head SHA>/check-runs --jq .total_count` | `0` | ✅ | B3 acc648d6: 0 check runs; no run created on the first push of the new branch |
| A9 | AC6 | 2 (B6) | `gh api "repos/$GH/actions/runs?branch=qa/frontend-only&per_page=3" --jq '.workflow_runs[] \| [.head_sha[0:8], .conclusion] \| @tsv'` | the older run(s) `cancelled`, the newest `success` | ✅ | 01464461 and bc4644bc cancelled (test:frontend cancelled); 13f98c60 success |
| A10 | AC8 | 2 (B5) | `gh run view <B5 run id> -R $GH --log-failed` | the auth step fails; the log contains `unauthorized_client` and "rejected by the attribute condition" (write the exact wording in the notes) | ✅ | auth step: `unauthorized_client` — "The given credential is rejected by the attribute condition."; gcloud step skipped |
| A11 | AC9 | 1 | `gh variable list -R $GH`; `gh secret list -R $GH` | exactly the 6 variables in AC9 with those values; no secrets | ✅ | the 6 AC9 variables; no secrets (checked by Claude, 2026-11-29) |
| A12 | AC10 | 2 | Reseed twice (Setup); `curl.exe -s $S/api/products`; error case `curl.exe -s -i $S/api/does-not-exist` | `total` 10; `items[0].sku` `CAB-CAT6A-50`, `items[0].name` `Cat6A Patch Cable, 50-pack`; `items[3].sku` `SRV-EDGE-02` with `is_active` false; `items[9].sku` `UPS-3KVA-RM` / 404 `{"detail":"Not Found"}` | ✅ | reseed runs 46325592467 and 46325665792 green; `total` 10; `items[0]` `CAB-CAT6A-50` "Cat6A Patch Cable, 50-pack"; `items[3]` `SRV-EDGE-02` inactive; `items[9]` `UPS-3KVA-RM`; ids 1–10; `/api/does-not-exist` → 404 `{"detail":"Not Found"}` |
| A13 | AC11 | 2 | `gh workflow run keepalive -R $GH --ref main`, wait, then `gh run list -R $GH --workflow keepalive --limit 1 --json conclusion,event`; local regression `curl.exe -s $L/api/health` | `success`, event `workflow_dispatch`; the run log shows the A3 JSON. Local: `{"status":"ok","db":"sqlite","version":"dev"}` | ✅ | run 46325789879 `success`, event `workflow_dispatch`, log shows `{"status":"ok","db":"postgresql","version":"f1871ba4"}`; local `{"status":"ok","db":"sqlite","version":"dev"}` |

## Backend / SQL (and git / gcloud where SQL doesn't apply)

SQL applies only where staging data is the evidence (S4, S7, S16, S17). Repo, pipeline and IAM state have no table, so those rows use `git`, `gcloud` or the workflow file, as stated.

| # | AC | Phase | Command or query | Expected | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| S1 | AC1 | 1 | In an empty folder: `git clone --mirror https://gitlab.com/masterbarragan/cpq-system.git gl.git ; git clone --mirror https://github.com/$GH.git gh.git ; git -C gl.git for-each-ref --format='%(objectname) %(refname)' refs/heads refs/tags > gl.txt ; git -C gh.git for-each-ref --format='%(objectname) %(refname)' refs/heads refs/tags > gh.txt ; Compare-Object (Get-Content gl.txt) (Get-Content gh.txt)` | no output (both have `ad9df280… refs/heads/main`, no tags). In Phase 2 the only differences are `main` (GitHub ahead) and `qa/*` | ✅ | Phase 1: GitLab and GitHub both `refs/heads/main` = `ad9df280…`, no tags (checked by Claude, 2026-11-29) |
| S2 | AC1 | 2 | `git -C gh.git fetch ; git -C gh.git merge-base --is-ancestor ad9df280baf09f9c4efafd64fc1744b2da0b0836 refs/heads/main ; $LASTEXITCODE` | `0` | ✅ | exit `0`: `ad9df28` is an ancestor of GitHub `main` (checked by Claude, 2026-11-29) |
| S3 | AC1 | 1 | `git ls-remote https://github.com/$GH.git \| Select-String 'refs/(merge-requests\|keep-around\|pipelines\|environments)/'`; `git -C gh.git cat-file -t ef8e3d2` | no output; `commit` | ✅ | no GitLab-internal refs on GitHub (`refs/merge-requests/1/*` not pushed); `ef8e3d2` is a commit (checked by Claude, 2026-11-29) |
| S4 | AC2 | 2 | SQL: `SELECT version_num FROM alembic_version;` | 1 row: `0002` | ✅ | passed (checked by the owner, 2026-11-29) |
| S5 | AC2 | 2 | `gcloud run services describe cpq-staging --region us-east4 --project cpq-project-515816 --format="value(spec.template.spec.containers[0].image,spec.template.spec.serviceAccountName,spec.template.metadata.annotations.'autoscaling.knative.dev/maxScale')"` | `us-east4-docker.pkg.dev/cpq-project-515816/cpq/cpq:<A3 version>`, `cpq-runtime@cpq-project-515816.iam.gserviceaccount.com`, `2` | ✅ | `…/cpq/cpq:f1871ba4`, `cpq-runtime@…`, `2` (checked by Claude, 2026-11-29; format string fixed in this row) |
| S6 | AC2 | 2 | `gcloud artifacts docker tags list us-east4-docker.pkg.dev/cpq-project-515816/cpq/cpq --project cpq-project-515816 --format='value(tag)' \| Select-String <A3 version>`; `gcloud run jobs executions list --job cpq-migrate-staging --region us-east4 --project cpq-project-515816 --limit 1 --format='value(name,status.succeededCount)'` | the tag exists once; the latest migrate execution succeeded (`1`) at the time of the A4 run | ✅ | tag `f1871ba4` exists once; `cpq-migrate-staging-c45s6` succeeded at 23:43:10 UTC, during run 46324697664 (checked by Claude, 2026-11-29) |
| S7 | AC3, AC4 | 2 (M1, B1–B4) | SQL: `SELECT version_num FROM alembic_version;` | still `0002` | | |
| S8 | AC3, AC4 | 2 (M1, B1–B4) | The S6 tag query with the M1 failing SHA and each probe SHA; `gcloud run revisions list --service cpq-staging --region us-east4 --project cpq-project-515816 --limit 3 --format='value(name,creationTimestamp)'` | no tag for any of those SHAs; no revision created during the M1 failing run or the probes | ✅ | only tag f1871ba4 in AR; newest revision cpq-staging-00007 at 23:43:32 (the main deploy); no revision from probes |
| S9 | AC5 | 2 (B3) | `git diff --name-only origin/main...origin/qa/docs-only` | only `docs/qa-probe.md` | ✅ | B3 touched only docs/qa-probe.md |
| S10 | AC6 | 1 | `Select-String -Path .github/workflows/*.yml -Pattern 'group:\|cancel-in-progress:'` | `changes`, `test-*`, `build-image`: group `ci-${{ github.ref }}-…`, `cancel-in-progress: true`; `release-staging` and `reseed`: group `staging`, `cancel-in-progress: false` | ✅ | as expected: `ci-${{ github.ref }}-…` cancel true; `staging` cancel false (checked by Claude, 2026-11-29) |
| S11 | AC7 | 1 | `gcloud iam workload-identity-pools providers describe github --location=global --workload-identity-pool=cpq-gitlab --project cpq-project-515816 --format='yaml(name,state,oidc,attributeMapping,attributeCondition)'` | `state: ACTIVE`; issuer `https://token.actions.githubusercontent.com`; no `allowedAudiences`; mapping `google.subject`, `attribute.repository`, `attribute.repository_id`, `attribute.ref`; condition `assertion.repository == 'masterbarragan/cpq-system' && assertion.repository_id == '1477115505' && assertion.ref == 'refs/heads/main'` | ✅ | ACTIVE, issuer, mapping and condition with repository_id `1477115505` (checked by Claude, 2026-11-29) |
| S12 | AC7 | 1 | `gcloud iam service-accounts get-iam-policy cpq-ci-deployer@cpq-project-515816.iam.gserviceaccount.com --project cpq-project-515816 --format=json` | `roles/iam.workloadIdentityUser` has exactly two members: `…/attribute.repository/masterbarragan/cpq-system` and `…/attribute.project_path/masterbarragan/cpq-system` | ✅ | exactly the two principalSets (checked by Claude, 2026-11-29) |
| S13 | AC7 | 1 | `foreach ($sa in 'cpq-ci-deployer','cpq-runtime','cpq-migrator') { gcloud iam service-accounts keys list --iam-account "$sa@cpq-project-515816.iam.gserviceaccount.com" --managed-by=user --project cpq-project-515816 }`; `gcloud iam workload-identity-pools providers describe gitlab --location=global --workload-identity-pool=cpq-gitlab --project cpq-project-515816 --format='value(state)'`; `Select-String -Path .github/workflows/*.yml -Pattern 'id-token\|credentials_json'` | no keys; `ACTIVE`; `id-token: write` only in `release-staging` (ci.yml) and `reseed` (staging-reseed.yml); no `credentials_json` | ✅ | 0 user-managed keys on all 3 SAs; `gitlab` ACTIVE; `id-token: write` only in release and reseed; no `credentials_json` (checked by Claude, 2026-11-29) |
| S14 | AC8 | 2 (B5) | `gcloud logging read 'protoPayload.serviceName="sts.googleapis.com" AND severity>=WARNING' --project cpq-project-515816 --freshness=1h --limit 5 --format='value(timestamp,protoPayload.status.message)'`; the S8 revision list | a refused exchange at the B5 time, or nothing logged (then A10 and U13 are the evidence); no new revision | ✅ | STS refusal not in Cloud Logging (data-access logs off); A10/U13 are the evidence; no new revision |
| S15 | AC9 | 1 | `git grep -nE 'private_key\|pooler\.supabase\.com\|postgresql://postgres\.' -- . ':!docs'` | no hits | ✅ | no hits (checked by Claude, 2026-11-29) |
| S16 | AC10 | 2 (after 2 reseeds) | SQL: `SELECT (SELECT COUNT(*) FROM categories), (SELECT COUNT(*) FROM products), (SELECT COUNT(DISTINCT sku) FROM products), (SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL);` | `7 \| 10 \| 10 \| 0` | ✅ | passed (run by the owner in the Supabase SQL Editor, 2026-11-29) |
| S17 | AC10 | 2 | SQL: `SELECT 'products', last_value, is_called FROM products_id_seq UNION ALL SELECT 'categories', last_value, is_called FROM categories_id_seq;` and `SELECT sku FROM products WHERE is_active = false ORDER BY sku;` | `products 10 true`, `categories 7 true`; `SRV-EDGE-02`, `UPS-3KVA-RM` | ✅ | passed (run by the owner in the Supabase SQL Editor, 2026-11-29) |
| S18 | AC10 | 2 | `gcloud run jobs describe cpq-seed-staging --region us-east4 --project cpq-project-515816 --format='value(spec.template.spec.template.spec.containers[0].image)'`; `gcloud run jobs executions list --job cpq-seed-staging --region us-east4 --project cpq-project-515816 --limit 2 --format='value(name,status.succeededCount)'` | the same image as S5; the two latest executions succeeded | ✅ | job image = service image = `…/cpq/cpq:f1871ba4`; executions `cpq-seed-staging-kqlx5` and `-h67vl` succeeded (23:52 UTC) |
| S19 | AC11 | 1 | `Get-Content .github/workflows/keepalive.yml` | `cron: '10 15 * * *'`, `workflow_dispatch`, one job with `curl -fsS --retry 3 --retry-delay 20 "$STAGING_URL/api/health"`; no `id-token`, no `google-github-actions/auth` | ✅ | cron, `workflow_dispatch`, curl job, no auth (checked by Claude, 2026-11-29) |
| S20 | AC12 | 1 | `Select-String -Path .github/workflows/ci.yml -Pattern 'runs-on:\|container:\|uses:\|retention-days\|compression-level\|docker build\|docker push\|skopeo\|dind'` | every `runs-on: ubuntu-24.04`; no `container:`; every `uses:` pinned to a 40-character SHA with a version comment; `retention-days: 1`, `compression-level: 1`; `docker build` only in `build-image`; no `skopeo` or `dind`; the file starts with the speed-rules comment | ✅ | `ubuntu-24.04`, no `container:`, 7 SHA pins verified against their tags, retention 1, compression 1, speed-rules header (checked by Claude, 2026-11-29) |
| S21 | AC13 | 1 | `git grep -n -i 'gitlab' -- README.md CLAUDE.md docs/deploy/staging.md`; the first lines of `docs/slices/011-deploy-catalog-to-staging.md` and `docs/uat/011-deploy-catalog-to-staging.md` | README and CLAUDE.md: GitLab only as the fallback until 013; staging.md: GitLab only in blocks marked "retired in 013"; both 011 files start with the "Historical: CI/CD moved to GitHub Actions in slice 012" line | ✅ | GitLab only as the fallback until 013; both 011 files have the pointer line (checked by Claude, 2026-11-29) |

## UI

| # | AC | Phase | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| U1 | AC1 | 1 | Open https://github.com/masterbarragan/cpq-system; the branch dropdown › "View all branches"; "Tags"; then https://github.com/masterbarragan/cpq-system/commit/ef8e3d2 | "Private" badge; default branch `main`; one branch (`main`), no tags, same as GitLab; the commit page shows the full SHA starting `ef8e3d2` and the same message and date as on GitLab | ✅ | passed (checked by the owner, 2026-11-29) |
| U2 | AC2 | 2 | https://github.com/masterbarragan/cpq-system/actions › **CI** › latest run on `main` | graph: `changes` → `test:backend`, `test:frontend`, `build:image` side by side → `release:staging`; all green | ✅ | run 46324697664: `changes` → 3 parallel jobs → `release:staging`, all green (jobs API, checked by Claude, 2026-11-29) |
| U3 | AC2, AC12 | 2 | In that run open `test:backend`, then `release:staging` | `test:backend`: Postgres service started, ruff passes, pytest shows the `postgres` tests passed, 0 skipped. `release:staging`: `== push`, `== migrate`, `== deploy`, `== smoke` in order; push to `us-east4-docker.pkg.dev/cpq-project-515816/cpq/cpq:<SHORT_SHA>`; no key file used | ✅ | pytest 98 passed, 0 skipped (postgres ran); `== push`, `== migrate`, `== deploy`, `== smoke` in order; WIF auth, no key (checked by Claude, 2026-11-29, from the run log) |
| U4 | AC2 | 2 | After the reseed, open https://cpq-staging-160000359021.us-east4.run.app/ | redirects to `/catalog`; "Catalog", "10 products"; row 1 `CAB-CAT6A-50`, row 10 `UPS-3KVA-RM`; `SRV-EDGE-02` and `UPS-3KVA-RM` "Inactive"; search box and status chips (slice 003) present | ✅ | `/` → `/catalog`, "Catalog", "10 products", rows `CAB-CAT6A-50` … `UPS-3KVA-RM`, `SRV-EDGE-02` and `UPS-3KVA-RM` Inactive, search and status chips present |
| U5 | AC3 | 2 (M1) | Actions › CI › the M1 failing run | `test:backend` red; `release:staging` grey "skipped"; then the revert's run all green | | |
| U6 | AC3 | 2 (M1) | GCP Console › Cloud Run › `cpq-staging` › Revisions (region `us-east4`) | no revision created during the M1 failing run; the newest revision's image tag = the revert's SHA | | |
| U7 | AC4 | 2 (B1, B2) | Actions › CI › the B1 run, then the B2 run | B1: `changes` and `test:frontend` green, the others skipped. B2: `changes` and `build:image` green, the others skipped. `release:staging` skipped in both | ✅ | as A6 (checked via the jobs API) |
| U8 | AC4 | 2 (B1) | Open the B1 draft PR › "Checks" | only the B1 checks; no `release:staging` success; the merge button isn't blocked by checks (Free plan) | ✅ | checks as A7; PR closed without merge after UAT |
| U9 | AC5 | 2 (B3) | Actions › "All workflows", filter branch `qa/docs-only`; then open the B3 commit page | no run listed; no status icon on the commit | ✅ | no run for qa/docs-only; 0 check runs on the commit |
| U10 | AC6 | 2 (B6) | Actions › CI › filter branch `qa/frontend-only` | the older B6 runs show "Cancelled" (with `test:frontend` cancelled); the newest run green | ✅ | as A9 |
| U11 | AC7 | 1 | GCP Console › IAM & Admin › Workload Identity Federation › pool `cpq-gitlab` | two providers: `gitlab` (issuer `https://gitlab.com`) and `github` "GitHub Actions" (issuer `https://token.actions.githubusercontent.com`), both Enabled; `github` shows the S11 condition | ✅ | passed (checked by the owner, 2026-11-29) |
| U12 | AC7 | 1 | IAM & Admin › Service accounts › `cpq-ci-deployer` › "Principals with access"; then "Keys" | "Workload Identity User" for both principal sets; no user-managed key | ✅ | passed (checked by the owner, 2026-11-29) |
| U13 | AC8 | 2 (B5) | Actions › `qa-wif-probe` › the run › `probe` | the auth step red with the A10 message; the `gcloud` step never ran | ✅ | as A10 |
| U14 | AC8 | 2 | Actions › **staging reseed** › Run workflow › "Use workflow from" `qa/frontend-only` › Run workflow | the run finishes with job `reseed` grey "skipped"; Cloud Run › Jobs › `cpq-seed-staging` › Executions shows no new execution | ✅ | run 46325333948 from qa/frontend-only: conclusion skipped; no new cpq-seed-staging execution (latest 2026-11-27) |
| U15 | AC9 | 1 | https://github.com/masterbarragan/cpq-system/settings/variables/actions; then the "Secrets" tab | 6 repository variables with the AC9 values; no secrets; no environments used | ✅ | passed (checked by the owner, 2026-11-29) |
| U16 | AC10 | 2 | Actions › **staging reseed** › Run workflow › branch `main` › Run workflow (twice) | both runs green; the log shows the image from S5 | ✅ | both runs green; log: `Deployed image: …/cpq/cpq:f1871ba4` |
| U17 | AC10 | 2 | SQL Editor: `UPDATE products SET name = 'X' WHERE id = 1;`, run U16 once, reload https://cpq-staging-160000359021.us-east4.run.app/catalog | row 1 name is "Cat6A Patch Cable, 50-pack" again; "10 products" | ✅ | passed (owner; reseed run 46326184454 restored product 1) |
| U18 | AC11 | 2 | Actions › **keepalive** › Run workflow › `main` | green; the log shows the A3 JSON | ✅ | as A13 |
| U19 | AC11 | 2 (within 1 day) | Actions › keepalive › list | a run with event "schedule" at about 15:10 UTC (10:10 Bogota), any day, green. Write its start delay in the notes | ✅ | run 46887642462, event `schedule`, green, started 2026-12-02 13:04 UTC. Most likely the 2026-12-01 15:10 slot, about 22 h late (GitHub does not show the slot); delay accepted by the owner, 2026-12-02. Earlier slots, including 2026-12-01 11:00 UTC, produced no run |
| U20 | AC13 | 1 | Open `README.md`, `CLAUDE.md`, `docs/deploy/staging.md`, `docs/slices/011-…md`, `docs/uat/011-…md` locally (Phase 1) or on GitHub (Phase 2) | the AC13 content; links to https://github.com/masterbarragan/cpq-system work | ✅ | passed (checked by the owner, 2026-11-29) |

## Phase 1 results (checked by Claude during the build)

Rows A1, A2, A11, S1, S3, S10–S13, S15, S19–S21 were run during `/build 012`; the results are in the "Phase 1 results" table in the spec's Build notes. Re-run them yourself to confirm. S10, S19–S21 and U20 check the workflow and doc files, so they can run in Phase 1 on the uncommitted files (the spec lists them as Phase 2).
