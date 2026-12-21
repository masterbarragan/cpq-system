# UAT — Slice 013: Retire GitLab after the first green GitHub deploy

**Jira:** [PLAY-69](https://masterbarragan.atlassian.net/browse/PLAY-69) · **Spec:** [docs/slices/013-retire-gitlab.md](../slices/013-retire-gitlab.md)

**Staging:** https://cpq-staging-160000359021.us-east4.run.app/catalog (team-only, don't share) · **GitHub:** https://github.com/masterbarragan/cpq-system · **GitLab:** https://gitlab.com/masterbarragan/cpq-system

## How this checklist works
- **Phase 1 (now, before `/approve 013`):** the GCP removal is done. You do the GitLab steps below, then check the rows marked **1**.
- **Phase 2 (after `/approve 013` and the push):** the repo and docs rows marked **2**. A6 has to wait until after 26 December, 11:00 UTC.

## Your GitLab steps (Phase 1, in this order)
Do them on https://gitlab.com/masterbarragan/cpq-system. The settings are read-only once the project is archived, so archiving comes last.

| Step | Do this | Done |
|---|---|---|
| G1 | Settings › General › Naming, description, topics › Project description = `Moved to https://github.com/masterbarragan/cpq-system (archived <today, YYYY-MM-DD>)` › Save changes |  |
| G2 | Build › Pipeline schedules › "staging keep-alive" › Edit (pencil) › untick **Activated** › Save changes. Don't delete it |  |
| G3 | Settings › General › Advanced › **Archive project** › confirm. Don't use "Delete project". Leave CI/CD on and the visibility on Public (your decisions) |  |

Don't touch the other GitLab project, `masterbarragan/cpq-qa`: it stays active.

## Setup
In PowerShell:
```powershell
$GH = "masterbarragan/cpq-system"
$S  = "https://cpq-staging-160000359021.us-east4.run.app"
$GL = "masterbarragan%2Fcpq-system"
```
- **Tools:** `gh` (logged in), `git`, `gcloud` (project `cpq-project-515816`), `curl.exe`.
- **GitLab API (A5, A6):** a personal access token with `read_api` in `$env:GLT`. Delete it afterwards.
- **SQL:** Supabase Dashboard › project › SQL Editor.
- **Copying commands:** `\|` in a table command is an escaped `|`; remove the backslash if you copy from the raw file.
- **Seed data:** the **staging reseed** workflow. It deletes and reloads the staging catalog.

## API
| # | AC | Phase | Request (method, URL, body) | Expected status | Expected response (key fields) | ✅/❌ | Notes |
|---|---|---|---|---|---|---|---|
| A1 | AC1 | 1 | `gh api "repos/$GH/actions/runs?branch=main&event=push&per_page=1" --jq '.workflow_runs[0] \| {name, head_sha, conclusion}'`; `curl.exe -s $S/api/health` | 200 / 200 | `CI`, `success`; health `version` = `head_sha[0:8]` |  |  |
| A2 | AC1 | 1 | `gh run list -R $GH --workflow keepalive --event schedule --limit 1 --json conclusion,createdAt` | (exit 0) | one entry, `success` |  |  |
| A3 | AC2 | 1 (after GCP commands) | `gh workflow run "staging reseed" -R $GH --ref main`, wait, `gh run list -R $GH --workflow "staging reseed" --limit 1 --json conclusion`; then `curl.exe -s $S/api/products`; error case `curl.exe -s -i $S/api/does-not-exist` | 200 / 404 | `success`; `total` 10, `items[0].sku` `CAB-CAT6A-50` / `{"detail":"Not Found"}` JSON |  |  |
| A4 | AC2 | 1 | `gh run rerun <latest main CI run id> -R $GH`, wait, `gh run view <id> -R $GH --json conclusion,jobs --jq '.conclusion, (.jobs[] \| [.name, .conclusion] \| @tsv)'`; `curl.exe -s $S/api/health` | (exit 0) / 200 | `success`, `release:staging` `success`; `version` unchanged from A1 |  |  |
| A5 | AC3 | 1 | `curl.exe -s -H "PRIVATE-TOKEN: $env:GLT" "https://gitlab.com/api/v4/projects/$GL"` (look at `archived`, `description`); `curl.exe -s -H "PRIVATE-TOKEN: $env:GLT" "https://gitlab.com/api/v4/projects/$GL/pipeline_schedules"`; then the same project URL without the token; error case `curl.exe -s -i "https://gitlab.com/api/v4/projects/$GL/pipeline_schedules/1" -H "PRIVATE-TOKEN: invalid"` | 200 / 200 / 200 / 401 | `"archived":true`, description starts `Moved to https://github.com/`; schedule "staging keep-alive" `"active":false`; without the token: 200 with the public fields only (the project is public, decision 7) |  |  |
| A6 | AC3 | 2 (after 2026-12-26 11:00 UTC, when the paused schedule would have run) | `curl.exe -s -H "PRIVATE-TOKEN: $env:GLT" "https://gitlab.com/api/v4/projects/$GL/pipelines?per_page=1"` | 200 | the newest pipeline's `created_at` is before the project was archived (on 2026-12-21 the newest was #3227884447, created 11:10 UTC) |  |  |
| A7 | AC4 | 2 | `gh api repos/$GH/contents/.gitlab-ci.yml?ref=main` | 404 | `"message":"Not Found"` |  |  |
| A8 | AC4 | 2 | `gh api repos/$GH/commits/<013 commit SHA>/check-runs --jq .total_count`; `curl.exe -s $S/api/health` | 200 / 200 | `0`; `version` unchanged from A1 |  |  |

## Backend / SQL, gcloud and git
| # | AC | Phase / after | Query or command (exact) | Expected rows / values | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| S1 | AC1 | 1 | SQL: `SELECT version_num FROM alembic_version;` | exactly 1 row: `0004` (head of the deployed commit `8bc31a28`) |  |  |
| S2 | AC2 | 1 | gcloud: `gcloud iam workload-identity-pools providers list --location=global --workload-identity-pool=cpq-gitlab --project cpq-project-515816 --format='value(name.basename(),state)'`; same with `--show-deleted` | `github ACTIVE` and `gitlab-cpq-qa ACTIVE`; with `--show-deleted`: also `gitlab DELETED` |  |  |
| S3 | AC2 | 1 | gcloud: `gcloud iam service-accounts get-iam-policy cpq-ci-deployer@cpq-project-515816.iam.gserviceaccount.com --project cpq-project-515816 --format=json` | `roles/iam.workloadIdentityUser` has exactly one member: `principalSet://…/cpq-gitlab/attribute.repository/masterbarragan/cpq-system`; no `attribute.project_path` member |  |  |
| S10 | AC2 | 1 | gcloud: `gcloud iam service-accounts get-iam-policy cpq-qa-reseeder@cpq-project-515816.iam.gserviceaccount.com --project cpq-project-515816 --format=json` | exactly one member, for `roles/iam.workloadIdentityUser`: `principalSet://…/cpq-gitlab/attribute.project_id/89565368` (unchanged) |  |  |
| S4 | AC2 | 1 | gcloud: `gcloud iam workload-identity-pools describe cpq-gitlab --location=global --project cpq-project-515816 --format='value(displayName,state)'`; `foreach ($sa in 'cpq-ci-deployer','cpq-runtime','cpq-migrator','cpq-qa-reseeder') { gcloud iam service-accounts keys list --iam-account "$sa@cpq-project-515816.iam.gserviceaccount.com" --managed-by=user --project cpq-project-515816 }` | `CPQ CI	ACTIVE`; no keys |  |  |
| S5 | AC2 | 1 (A3) | SQL: `SELECT (SELECT COUNT(*) FROM categories), (SELECT COUNT(*) FROM products), (SELECT COUNT(DISTINCT sku) FROM products), (SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL);` | `7 \| 10 \| 10 \| 0` |  |  |
| S6 | AC3 | 1 | git: in any clone, `git push https://gitlab.com/masterbarragan/cpq-system.git HEAD:refs/heads/qa-archived-probe ; $LASTEXITCODE` | rejected (message says the project is archived / read-only, or "You are not allowed to push code to this project"); exit code not `0`; no branch created |  |  |
| S7 | AC4 | 2 | git: `git fetch origin ; git ls-tree origin/main --name-only \| Select-String '^\.gitlab-ci\.yml$'`; `git show ad9df28:.gitlab-ci.yml \| Select-Object -First 1` | no match; `# CPQ pipeline (slice 011). See docs/deploy/staging.md.` |  |  |
| S8 | AC4 | 2 | git: `git remote -v`; `git show --stat --format= <013 commit SHA>` | only `origin` → `https://github.com/masterbarragan/cpq-system.git`; the commit lists only `.gitlab-ci.yml`, `README.md`, `CLAUDE.md`, `docs/…` |  |  |
| S9 | AC5 | 2 | git: `git grep -n -i 'gitlab' -- README.md CLAUDE.md docs/deploy/staging.md` | README: only the build-order history line and the table rows of slices 011 and 013; CLAUDE.md: none; staging.md: the "History: GitLab" note with the date and the rollback commands, the pool id `cpq-gitlab`, the `gitlab-cpq-qa` provider (PLAY-89), and the slice 011 evidence in section 9. Nothing describes GitLab as a current deploy path |  |  |

## UI
| # | AC | Phase | Steps (click-by-click, exact URL) | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| U1 | AC1 | 1 | `https://github.com/$GH/actions` › **CI** latest `main` run; then **keepalive** › filter "Event: schedule" | CI run all green; at least one green scheduled keepalive run |  |  |
| U2 | AC2 | 1 | GCP Console › IAM & Admin › Workload Identity Federation | pool display name "CPQ CI" (id `cpq-gitlab`); two providers, `github` and `gitlab-cpq-qa`, both Enabled; no `gitlab` in the list |  |  |
| U3 | AC2 | 1 | IAM & Admin › Service accounts › `cpq-ci-deployer` › Principals with access | one `Workload Identity User` principal set, the GitHub one; Keys tab: none |  |  |
| U4 | AC2 | 1 | After A3: open `$S/catalog` | "10 products"; row 1 `CAB-CAT6A-50` "Cat6A Patch Cable, 50-pack"; `SRV-EDGE-02` and `UPS-3KVA-RM` "Inactive" |  |  |
| U5 | AC3 | 1 | Open `https://gitlab.com/masterbarragan/cpq-system` | archived banner ("This project is archived. Its data is read-only."); description `Moved to https://github.com/masterbarragan/cpq-system (archived <date>)` |  |  |
| U6 | AC3 | 1 | Open `https://gitlab.com/masterbarragan/cpq-system/-/pipelines/3124204929`, then the same URL with `3124294728`, and Code › Repository › Commits | both 011 pipelines and their jobs still show (read-only); the newest commit on GitLab's `main` is still `ad9df280`, as at the 012 freeze |  |  |
| U7 | AC3 | 1 | Open `https://gitlab.com/masterbarragan/cpq-system/-/pipeline_schedules` | "staging keep-alive" listed as inactive (if GitLab hides this page on an archived project, A5 is the evidence) |  |  |
| U8 | AC4 | 2 | `https://github.com/$GH` file list on `main`; then Actions › "All workflows" | no `.gitlab-ci.yml`; no run for the 013 commit |  |  |
| U9 | AC5 | 2 | Open `docs/deploy/staging.md` and `README.md` on `https://github.com/$GH` | the AC5 content; the History note shows the date and the rollback steps |  |  |

## Phase 1 results (checked by Claude during the build, 2026-12-21)
Re-run any of them to confirm. The ✅/❌ columns above are yours.

| Row | Result |
|---|---|
| A1 | `CI` run 50100221875 `success` at `8bc31a28`; health `version` `8bc31a28` |
| A2 | latest scheduled `keepalive` `success`, 2026-12-20 |
| A3 | reseed run 50835007746 `success`; `total` 10, first SKU `CAB-CAT6A-50`; unknown path 404 `{"detail":"Not Found"}` |
| A4 | run 50100221875 attempt 2: all 5 jobs `success`; `version` unchanged |
| S2 | `github` and `gitlab-cpq-qa` ACTIVE; `gitlab` DELETED (purged 2027-01-20) |
| S3 | one member, the GitHub principalSet |
| S4 | `CPQ CI`, ACTIVE; no user-managed keys |
| S10 | one member, the cpq-qa principalSet |
| U4 | staging `/catalog` after the reseed: 10 products, first row `CAB-CAT6A-50`; `SRV-EDGE-02` and `UPS-3KVA-RM` Inactive |
| G1–G3 | done by the owner, 2026-12-21 |
| A5 | description `Moved to https://github.com/masterbarragan/cpq-system (archived 2026-12-21)`; schedule `active` false; public without a token; invalid token 401. The `archived` field needs a token, so the archived state was confirmed by the banner (U5) and S6 |
| S6 | run as `git push --dry-run`: "You can't push code to an archived project.", HTTP 403, exit 128; only `main` exists |
| U5 | banner "This project is archived. Its data is read-only."; description as in A5 |
| U6 | #3124204929 and #3124294728 open and list their jobs; `main` still `ad9df280` |
| U7 | read through the GitLab API, not the page: "staging keep-alive" inactive |

Not checked by Claude: S1 and S5 (Supabase SQL Editor) and U1–U3 (web consoles; the same facts were checked by command in A1, A2 and S2–S4).
