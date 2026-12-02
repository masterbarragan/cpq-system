---
id: 012
type: story
epic: Online deployment
title: Move the repo to GitHub and deploy staging with GitHub Actions
status: committed
approved_on: 2026-11-29
jira: PLAY-68
jira_epic: PLAY-60
depends_on: [011]
---

## User story
As **the team (owner, devs and QA)**, I want the CPQ repository and its whole CI/CD pipeline to live on a private GitHub repo with GitHub Actions, with the full git history and the same deploy-to-staging behaviour as today, so that we work in one place (`gh` CLI, GitHub UI) while every commit hash quoted in Jira still resolves and staging keeps deploying from `main` with no service-account keys.

This slice adds no business feature and changes no app code, schema or screen. It is infrastructure, like slice 011:
- **Repo:** every branch and tag moved from https://gitlab.com/masterbarragan/cpq-system to the new, empty, private GitHub repo `masterbarragan/cpq-system` (GitHub Free), with identical commit hashes.
- **CI/CD:** `.github/workflows/ci.yml`, `staging-reseed.yml` and `keepalive.yml` with feature parity to the current `.gitlab-ci.yml` (commit `ad9df28`).
- **GCP:** a GitHub OIDC provider `github` in the existing WIF pool `cpq-gitlab`, and its `workloadIdentityUser` binding on `cpq-ci-deployer`. The GitLab provider stays for now.
- **Docs:** `README.md`, `CLAUDE.md`, `docs/deploy/staging.md`, and a pointer in slice 011 and its UAT.

**GitLab keeps working as the fallback during this slice.** The `.gitlab-ci.yml` file, the GitLab WIF provider and the GitLab keep-alive schedule are untouched. They are retired in slice 013, only after this slice has deployed green once.

GitHub repo: `masterbarragan/cpq-system` (https://github.com/masterbarragan/cpq-system), private, GitHub Free.

## Preconditions (before `/build 012`; human unless stated)
1. **GitHub repo:** create an **empty private** repo `masterbarragan/cpq-system` on GitHub Free: no README, no `.gitignore`, no license. Run `gh auth login` on the owner's machine (scopes `repo`, `workflow`).
2. **Freeze GitLab:** no pushes or merges to GitLab from step 3 on. Any open GitLab merge request is merged or recreated as a GitHub branch first.
3. **Mirror the history** (run by the build session at the start of `/build 012`, after checking the GitHub repo is still empty; PowerShell, any empty folder):
   ```powershell
   git clone --mirror https://gitlab.com/masterbarragan/cpq-system.git cpq-mirror.git
   cd cpq-mirror.git
   git push https://github.com/masterbarragan/cpq-system.git 'refs/heads/*:refs/heads/*' 'refs/tags/*:refs/tags/*'
   ```
   Only branches and tags are pushed. GitLab's internal refs (`refs/merge-requests/*`, `refs/keep-around/*`, `refs/pipelines/*`, `refs/environments/*`) are left out on purpose. No workflow runs yet: the migrated history has no `.github/workflows/`.
4. **Default branch** on GitHub is `main` (Settings › General). Settings › Actions › General: "Allow all actions and reusable workflows" (or allow-list `actions/*`, `google-github-actions/*`, `astral-sh/*` plus the path-filter action, see Decision 7); **Workflow permissions: "Read repository contents and packages permissions"**; "Allow GitHub Actions to create and approve pull requests" **off**.
5. **Local clone:** `git remote rename origin gitlab ; git remote add origin https://github.com/masterbarragan/cpq-system.git ; git fetch origin ; git branch -u origin/main main`. The `gitlab` remote is removed in 013.

## UAT phases (same constraint as 011)
Nothing is committed before `/approve`, and the workflows only run once they are committed to `main`. So:
- **Phase 1 (before `/approve`):** repo mirrored (preconditions), GCP provider and binding created, the 6 repository variables set, workflow files reviewed uncommitted. QA runs the rows marked **Phase 1**.
- **Phase 2 (after `/approve 012` and the push to `main`):** the first GitHub Actions run deploys staging. QA runs everything else, including the branch probes. A failing first run is fixed with `/revise 012`.

## Acceptance criteria

### Repository
- **AC1 (full history, same hashes):** Given the mirror push, Then on GitHub `masterbarragan/cpq-system`:
  - the repo is **Private**, default branch `main`
  - every `refs/heads/*` and `refs/tags/*` on GitLab exists on GitHub and points at the **same object id** (if GitLab has no tags, both tag lists are empty)
  - GitLab's `main` at the freeze is an ancestor of (or equal to) GitHub `main`
  - commits quoted in Jira resolve with the same full hash: `ef8e3d2` (011's first green pipeline #3124204929), `059a3e3` (slice 003), `ad9df28` (CI rework). GitHub web: `https://github.com/masterbarragan/cpq-system/commit/<sha>` shows the commit.
  - GitHub has no `refs/merge-requests/*`, `refs/keep-around/*`, `refs/pipelines/*` or `refs/environments/*`
  - _Coverage: API A1, A2 · git S1, S2, S3 (SQL n/a: no DB involved) · UI U1_

### Pipeline (`.github/workflows/ci.yml`, workflow name `CI`)
- **AC2 (main deploys, feature parity):** Given a push to `main` on GitHub that changes a code path (Decision 4), Then workflow `CI` runs and every job is green:
  1. `changes` (path detection, Decision 7; on `main` it reports all sides changed)
  2. in parallel: `test-backend`, `test-frontend`, `build-image`
     - `test-backend`: Python 3.12, `uv` `0.13.9`, `uv sync --frozen`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run pytest -rs -v`, with a **`postgres:17`** service container, `CPQ_TEST_POSTGRES_URL=postgresql://postgres:ci-only-throwaway@localhost:5432/cpq_test`, **`CPQ_REQUIRE_PG_TESTS=1`**. The log shows the `postgres`-marked tests **passed**, 0 skipped.
     - `test-frontend`: Node 22, `npm ci`, `npm run test` (incl. `vitest-axe`), `npm run lint`, `npm run build` (typecheck + Vite build)
     - `build-image`: `docker build --build-arg CPQ_VERSION=<SHORT_SHA> -t cpq:<SHORT_SHA> .`; on `main` only, `docker save` + upload as a workflow artifact
  3. `release-staging` (needs all three), one job, stops at the first failing step:
     1. push: `docker load` the artifact (no rebuild), push to `us-east4-docker.pkg.dev/cpq-project-515816/cpq/cpq:<SHORT_SHA>`
     2. migrate: the exact `gcloud run jobs deploy cpq-migrate-staging … --command alembic --args upgrade,head --max-retries 0 --execute-now --wait --quiet` from `.gitlab-ci.yml`
     3. deploy: the exact `gcloud run deploy cpq-staging … --max-instances 2 --allow-unauthenticated --quiet` from `.gitlab-ci.yml`
     4. smoke: `curl -fsS --retry 5 --retry-delay 5 "$STAGING_URL/api/health"` contains `"version":"<SHORT_SHA>"`
     5. the image artifact is deleted
  - `<SHORT_SHA>` = the first **8** characters of `github.sha` (Decision 5), so tags keep the GitLab-era length (`ef8e3d2d`).
  - Afterwards `GET $S/api/health` → `200 {"status":"ok","db":"postgresql","version":"<SHORT_SHA>"}`, Cloud Run `cpq-staging` runs image `…/cpq/cpq:<SHORT_SHA>`, and `alembic_version` = the repo head (`0002` today).
  - _Coverage: API A3, A4 · SQL S4 · gcloud S5, S6 · UI U2, U3, U4_
- **AC3 (gating: nothing broken reaches staging):**
  - Given any of `test-backend`, `test-frontend` or `build-image` fails on `main`, Then `release-staging` is **skipped**, no image tag for that SHA exists in Artifact Registry, no new Cloud Run revision or migrate execution exists, and `/api/health` `version` is unchanged.
  - Given the migrate step fails, Then the deploy and smoke steps don't run (same job, bash `-e` default, `--max-retries 0`, `--wait`).
  - Given the smoke check doesn't find the SHA, Then `release-staging` is red.
  - _Coverage: API A5 · SQL S7 · gcloud S8 · UI U5, U6_
- **AC4 (branches and pull requests: tests and build only):** Given a push to any branch other than `main` (with or without an open pull request) that changes a code path, Then:
  - only the jobs whose side changed against `main` run: `test-backend` if `backend/**` or `ci.yml` changed; `test-frontend` if `frontend/**` or `ci.yml` changed; `build-image` (build only, no `docker save`, no artifact) if any image path changed (Decision 4). The others are shown as **skipped**.
  - `release-staging` is always **skipped**; no job outside `release-staging` has `id-token: write`
  - a pull request into `main` shows exactly these checks (from the push run on its head commit; Decision 3)
  - examples: a `frontend/`-only change runs `changes` + `test-frontend`; a `.dockerignore`-only change runs `changes` + `build-image`
  - _Coverage: API A6, A7 · SQL: n/a, staging state is unchanged (S7 repeated) · gcloud S8 · UI U7, U8_
- **AC5 (docs-only changes run nothing):** Given a push (to `main` or any branch) whose changes are all outside the code paths (e.g. only `docs/`, `*.md`, `.claude/`, `spikes/`, `.gitlab-ci.yml`), Then **no** `CI` run is created, and the commit has 0 check runs. The keep-alive schedule and manual dispatches are unaffected.
  - _Coverage: API A8 · SQL: n/a (nothing runs, nothing to query) · git S9 · UI U9_
- **AC6 (a newer push cancels older runs; staging changes are never cancelled):**
  - Given two pushes to the same branch less than a minute apart, Then the older run's `changes`, `test-*` and `build-image` jobs end **cancelled** and the newer run completes.
  - `release-staging` and the reseed job use concurrency group **`staging`** with `cancel-in-progress: false`: two jobs never change staging at the same time, and a running release is never cancelled. (GitHub keeps one pending job per group: a newer pending release replaces an older pending one. That is accepted: the newest `main` wins.)
  - _Coverage: API A9 · SQL: n/a (no DB state involved) · git/yaml S10 · UI U10_

### GCP wiring
- **AC7 (keyless auth via GitHub OIDC):**
  - Provider **`github`** in pool **`cpq-gitlab`** (project `cpq-project-515816`, number `160000359021`): issuer `https://token.actions.githubusercontent.com`; attribute mapping `google.subject=assertion.sub, attribute.repository=assertion.repository, attribute.repository_id=assertion.repository_id, attribute.ref=assertion.ref`; attribute condition `assertion.repository == 'masterbarragan/cpq-system' && assertion.repository_id == '<repo-id>' && assertion.ref == 'refs/heads/main'` (`<repo-id>` = `gh api repos/masterbarragan/cpq-system --jq .id`; Decision 6). State `ACTIVE`, default audience.
  - `cpq-ci-deployer` has `roles/iam.workloadIdentityUser` for `principalSet://iam.googleapis.com/projects/160000359021/locations/global/workloadIdentityPools/cpq-gitlab/attribute.repository/masterbarragan/cpq-system`. Its other roles are unchanged from 011 (no new role).
  - Workflows authenticate with `google-github-actions/auth` (`workload_identity_provider: ${{ vars.GCP_WIF_PROVIDER }}`, `service_account: ${{ vars.GCP_CI_SA }}`). No service-account key exists (0 user-managed keys on every CPQ service account), no `credentials_json`, no repository secret.
  - Only `release-staging` and the reseed job have `permissions: id-token: write`; every workflow's top-level `permissions` is `contents: read`.
  - The GitLab provider `gitlab` and its binding are **still present and `ACTIVE`** (removed in 013).
  - _Coverage: API: n/a (no app endpoint involved; A3 shows the deploy worked) · gcloud S11, S12, S13 · UI U11, U12_
- **AC8 (GCP refuses everything except `main` of this repo):**
  - Given a workflow on a branch other than `main` that requests a GCP token (QA probe `qa/wif-refused`), Then the `google-github-actions/auth` step fails at the STS exchange with an error that contains `unauthorized_client` / "rejected by the attribute condition", and no GCP call is made.
  - Given `staging reseed` is dispatched from a branch other than `main`, Then its job is **skipped** by `if: github.ref == 'refs/heads/main'` (and would be refused by GCP even without the `if`).
  - Given a `pull_request` event (ref `refs/pull/<n>/merge`), Then the condition rejects it too (covered by the same `ref` check; no workflow in this slice requests a token on pull requests).
  - _Coverage: API A10 · gcloud S14 · UI U13, U14_
- **AC9 (configuration in repository variables):** Settings › Secrets and variables › Actions › **Variables** › Repository variables has exactly these 6, and the **Secrets** tab has none:

  | Variable | Value |
  |---|---|
  | `GCP_PROJECT_ID` | `cpq-project-515816` |
  | `GCP_REGION` | `us-east4` |
  | `GCP_WIF_PROVIDER` | `projects/160000359021/locations/global/workloadIdentityPools/cpq-gitlab/providers/github` (**new value**) |
  | `GCP_CI_SA` | `cpq-ci-deployer@cpq-project-515816.iam.gserviceaccount.com` |
  | `AR_REPO` | `cpq` |
  | `STAGING_URL` | `https://cpq-staging-160000359021.us-east4.run.app` |

  None is a secret (same as 011). No DB URL, password or project ref appears in the variables, the workflow files or any workflow log.
  - _Coverage: API A11 · gcloud/git S15 · UI U15_

### Operations
- **AC10 (manual reseed, the recovery path):** Workflow `staging reseed` (`.github/workflows/staging-reseed.yml`), trigger `workflow_dispatch` only:
  - job `reseed` runs only when `github.ref == 'refs/heads/main'`; `permissions: id-token: write, contents: read`; concurrency group `staging`, `cancel-in-progress: false`
  - it reads the image **currently deployed** on `cpq-staging` (`gcloud run services describe cpq-staging --region us-east4 --format='value(spec.template.spec.containers[0].image)'`), so it always matches staging (Decision 8), then runs the exact `gcloud run jobs deploy cpq-seed-staging … --command python --args=-m,app.seed,--reset --max-retries 0 --execute-now --wait --quiet` from `.gitlab-ci.yml`
  - afterwards: 7 categories, 10 products (002's ids, SKUs, flags), `categories_id_seq` = `7|t`, `products_id_seq` = `10|t`, no orphans, no duplicates; running it twice gives the same state
  - _Coverage: API A12 · SQL S16, S17 · gcloud S18 · UI U16, U17_
- **AC11 (keep-alive on GitHub):** Workflow `keepalive` (`.github/workflows/keepalive.yml`):
  - triggers: `schedule: cron: '10 15 * * *'` (UTC; = 10:10 America/Bogota, which is UTC-5 with no DST; daily since 2026-12-01) and `workflow_dispatch` (so QA can run it)
  - one job `keepalive` on `ubuntu-24.04`: `curl -fsS --retry 3 --retry-delay 20 "$STAGING_URL/api/health"`; no checkout, no GCP auth, `permissions: {}` or `contents: read`
  - **Known limitations** (Decision 9): GitHub cron is UTC only; scheduled runs can start late or be dropped under load; GitHub disables scheduled workflows after 60 days without repository activity (GitHub documents this for public repos; it is treated as possible here, **verify during build**). `docs/deploy/staging.md` says how to re-enable it (Actions › keepalive › "Enable workflow") and keeps the Supabase manual restore as the fallback.
  - The GitLab schedule keeps running until 013 (two keep-alives in parallel are harmless).
  - _Coverage: API A13 · SQL: n/a (`SELECT 1` leaves no rows) · yaml S19 · UI U18, U19_
- **AC12 (speed rules kept):** `ci.yml` starts with a header comment that keeps the current speed rules, adapted to GitHub:
  - every job pays runner start-up; don't split work that runs in sequence into separate jobs (`release-staging` stays one job: push → migrate → deploy → smoke)
  - jobs run directly on `ubuntu-24.04` (pinned, not `ubuntu-latest`), no `container:` images; Docker is native (no DinD, no `skopeo`)
  - `uv` cache keyed on `backend/uv.lock`, npm cache keyed on `frontend/package-lock.json`
  - the image is built once; `release-staging` loads the artifact, never rebuilds; artifact `retention-days: 1`, `compression-level: 1`, deleted at the end of `release-staging` (Decision 10)
  - a newer push cancels the older run's test/build jobs; `main` always runs both test suites (it is the deploy gate)
  - the build notes record the measured duration of the first green `main` run next to the last GitLab `main` pipeline (no hard limit)
  - _Coverage: API A4 (run timing from the REST API) · yaml S20 · UI U3_
- **AC13 (docs):**
  - `README.md` › Staging: "Deployed from `main` by GitHub Actions (`.github/workflows/ci.yml`)"; reseed = Actions › **staging reseed** › Run workflow (branch `main`); the "Build order for online deployment" line points at the GitHub repo; repo link `https://github.com/masterbarragan/cpq-system`.
  - `CLAUDE.md`: a short "Repository and CI" note: code on GitHub `masterbarragan/cpq-system` (private, GitHub Free), CI/CD = GitHub Actions (`.github/workflows/`), GitHub access through the **`gh` CLI** authenticated by the human (no GitHub MCP server), and the Free-plan limitations of Decision 2. Nothing else in `CLAUDE.md` changes.
  - `docs/deploy/staging.md`: pipeline diagram, section 1.5 gains the GitHub provider commands (GitLab block kept, marked "retired in 013"), 1.6 becomes the GitHub repository variables, sections 3, 6 and 7 describe the GitHub workflows, the docs-only rule, the reseed workflow and the keep-alive limitations.
  - `docs/slices/011-deploy-catalog-to-staging.md` and `docs/uat/011-deploy-catalog-to-staging.md`: one line at the top: "Historical: CI/CD moved to GitHub Actions in slice 012 (`docs/slices/012-move-repo-and-ci-to-github.md`). GitLab links below are kept as the record." The rest of both files is untouched. Slices and spike 009/010 are not changed.
  - _Coverage: API: n/a (documentation) · git S21 · UI U20_

## Decisions
1. **Split into two slices.** 012 = move the repo + GitHub Actions + first deploy (GitLab left intact as the fallback). 013 = retire GitLab (remove the GitLab WIF provider, delete `.gitlab-ci.yml`, pause/disable/archive the GitLab project). Each is QA-testable on its own and delivers something: 012 a working GitHub deploy path, 013 a single deploy path with a smaller attack surface. No spike: WIF and Cloud Run are proven by 011.
2. **GitHub Free private-repo limitations, accepted:** no Environments (no required reviewers, no environment-scoped variables), no branch protection or rulesets, no required status checks. Consequences:
   - anyone with write access can push to `main`, and a push to `main` deploys. Write access = deploy access; keep collaborators to the team.
   - a red check does not block merging a pull request; the deploy gate is `needs:` inside the run, not GitHub settings
   - the real lock on GCP is the OIDC attribute condition (`refs/heads/main` of this repo id); the `if: github.ref == 'refs/heads/main'` guards only avoid pointless runs, because a branch can edit its own workflow file
   - config lives in repository **variables** (none is secret), not secrets
3. **Triggers:** `CI` runs on `push` to **all branches** (tags ignored), path-filtered, and **not** on `pull_request`. Pull request checks come from the push run on the head commit. This matches GitLab (branch head tested, no duplicate MR + branch pipeline) and avoids two runs per push.
4. **Path sets (same as GitLab, `.gitlab-ci.yml` replaced by `.github/workflows/ci.yml`):**
   - code paths (workflow-level `on.push.paths`): `backend/**`, `frontend/**`, `Dockerfile`, `.dockerignore`, `.github/workflows/ci.yml`
   - backend: `backend/**`, `.github/workflows/ci.yml`
   - frontend: `frontend/**`, `.github/workflows/ci.yml`
   - image: `Dockerfile`, `.dockerignore`, `backend/pyproject.toml`, `backend/uv.lock`, `backend/.python-version`, `frontend/package.json`, `frontend/package-lock.json`, `.github/workflows/ci.yml`
   - branches compare against `main` (merge base), like GitLab's `compare_to: refs/heads/main` for MRs
5. **Short SHA = 8 characters** (`${GITHUB_SHA::8}`), computed once per job into `$GITHUB_ENV`. Same length as GitLab's `CI_COMMIT_SHORT_SHA`, so image tags and health versions stay uniform across the migration.
6. **Attribute condition also pins `repository_id`**, not only the name, so a deleted-and-recreated or transferred repo with the same name can't deploy. The user asked for "this repo on `refs/heads/main`"; this is the stricter form of that.
7. **Path detection job `changes`:** a light first job that outputs `backend`, `frontend`, `image` (all `true` on `main`). Implementation is either `dorny/paths-filter` (third-party, pinned to a full commit SHA) or a `git diff --name-only origin/main...HEAD` step; the dev picks one and records it. It costs one short job (~10 s), the price of path-scoped tests on branches.
8. **Reseed uses the currently deployed image**, not "the image of the pipeline you clicked". This removes GitLab's "run reseed from the latest pipeline only" caveat; there is no per-run reseed button on GitHub.
9. **Keep-alive cron is UTC** (`10 15 * * *`, daily, = 10:10 Bogota, which has no DST). Was `0 11 */5 * *` until 2026-12-01; changed by the owner after that day's run was dropped. The longest gap is about 1 day.
10. **Image hand-off via a 1-day workflow artifact, deleted after release.** Parity with 011 ("the image from `build`, not a rebuild"). GitHub Free private repos have 500 MB of artifact storage and 2,000 Actions minutes a month; deleting the artifact keeps storage near zero. `release-staging` gets `actions: write` only for that delete.
11. **All actions pinned to a full commit SHA** with the version as a comment (`actions/checkout`, `actions/setup-python`, `actions/setup-node`, `actions/upload-artifact`, `actions/download-artifact`, `astral-sh/setup-uv`, `google-github-actions/auth`, any path-filter action). `release-staging` holds GCP credentials, so no floating tags. `gcloud` is the one preinstalled on `ubuntu-24.04` (**verify during build**; if missing or too old, add `google-github-actions/setup-gcloud` pinned).

## Contract

### Workflow files
| File | Workflow name | Triggers | Jobs |
|---|---|---|---|
| `.github/workflows/ci.yml` | `CI` | `push` (branches `**`, `tags-ignore: ['**']`, `paths:` code paths) | `changes`, `test-backend`, `test-frontend`, `build-image`, `release-staging` |
| `.github/workflows/staging-reseed.yml` | `staging reseed` | `workflow_dispatch` | `reseed` |
| `.github/workflows/keepalive.yml` | `keepalive` | `schedule` `10 15 * * *`, `workflow_dispatch` | `keepalive` |

Top level of every file: `permissions: contents: read`. Workflow-level `env` from variables: `GCP_PROJECT_ID`, `GCP_REGION`, `AR_REPO`, `STAGING_URL`, `IMAGE_REPO=${{ vars.GCP_REGION }}-docker.pkg.dev/${{ vars.GCP_PROJECT_ID }}/${{ vars.AR_REPO }}/cpq`, `UV_VERSION=0.13.9`.

### `CI` jobs
| Job (display name) | `if` | Needs | Concurrency (group / cancel) | Permissions | Notes |
|---|---|---|---|---|---|
| `changes` | always | | `ci-${{ github.ref }}-changes` / true | `contents: read` | outputs `backend`, `frontend`, `image` |
| `test-backend` (`test:backend`) | `needs.changes.outputs.backend == 'true'` | `changes` | `ci-${{ github.ref }}-backend` / true | `contents: read` | `services: postgres:17` (`POSTGRES_DB=cpq_test`, `POSTGRES_USER=postgres`, `POSTGRES_PASSWORD=ci-only-throwaway`, port `5432:5432`, health `pg_isready`); env `CPQ_TEST_POSTGRES_URL`, `CPQ_REQUIRE_PG_TESTS=1` |
| `test-frontend` (`test:frontend`) | `needs.changes.outputs.frontend == 'true'` | `changes` | `ci-${{ github.ref }}-frontend` / true | `contents: read` | Node 22, npm cache |
| `build-image` (`build:image`) | `needs.changes.outputs.image == 'true'` | `changes` | `ci-${{ github.ref }}-image` / true | `contents: read` | `docker build`; on `main`: `docker save` → artifact `cpq-image-<SHORT_SHA>` |
| `release-staging` (`release:staging`) | `github.ref == 'refs/heads/main' && github.event_name == 'push'` | `test-backend`, `test-frontend`, `build-image` | `staging` / **false** | `contents: read`, `id-token: write`, `actions: write` | no checkout; steps: download + `docker load` → auth → `gcloud auth configure-docker us-east4-docker.pkg.dev --quiet` → `docker push` → migrate → deploy → smoke → delete artifact. `echo "== push"` / `== migrate` / `== deploy` / `== smoke` markers as today |

On `main` the three test/build jobs always run, so `release-staging`'s `needs` are always satisfied by real results; a skipped or failed need skips it.

### `staging reseed` job
`reseed`: `if: github.ref == 'refs/heads/main'`, concurrency `staging` / false, permissions `contents: read`, `id-token: write`; steps: auth → read the deployed image → `gcloud run jobs deploy cpq-seed-staging --image "$IMAGE" --region "$GCP_REGION" --service-account "cpq-migrator@$GCP_PROJECT_ID.iam.gserviceaccount.com" --set-secrets DATABASE_URL=cpq-staging-database-url:latest --set-env-vars CPQ_REQUIRE_DATABASE_URL=1 --command python --args=-m,app.seed,--reset --max-retries 0 --execute-now --wait --quiet`.

### GCP resources (changes only)
```bash
P=cpq-project-515816; PN=160000359021; GH=masterbarragan/cpq-system
RID=$(gh api repos/$GH --jq .id)
gcloud iam workload-identity-pools providers create-oidc github --display-name="GitHub Actions" \
  --location=global --workload-identity-pool=cpq-gitlab --project $P \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.repository_id=assertion.repository_id,attribute.ref=assertion.ref" \
  --attribute-condition="assertion.repository == '$GH' && assertion.repository_id == '$RID' && assertion.ref == 'refs/heads/main'"
gcloud iam service-accounts add-iam-policy-binding cpq-ci-deployer@$P.iam.gserviceaccount.com \
  --role=roles/iam.workloadIdentityUser --project $P \
  --member="principalSet://iam.googleapis.com/projects/$PN/locations/global/workloadIdentityPools/cpq-gitlab/attribute.repository/$GH"
```
Unchanged: Artifact Registry `cpq`, the three service accounts and their roles, both secrets, Cloud Run service `cpq-staging`, jobs `cpq-migrate-staging` and `cpq-seed-staging`, the GitLab provider and binding. GitLab tokens carry no `repository` attribute and GitHub tokens no `project_path`, so neither principal matches the other's binding.

### API
No new endpoints. The staging contracts are 010/011's: `GET /api/health` → `200 {"status":"ok","db":"postgresql","version":"<SHORT_SHA>"}`; unknown `/api/*` → `404 {"detail":"Not Found"}`.

## Pricing examples
Not applicable: no pricing behaviour.

## Data model changes
None. No migration, no seed change. The migrate step applies whatever head the commit has (`0002` today).

## UI
No product UI change. QA uses the GitHub web UI, the GCP Console and the existing staging app.

## QA test steps

**Setup**
- `$GH` = `masterbarragan/cpq-system`; `$S` = `https://cpq-staging-160000359021.us-east4.run.app` (team-only, don't share); local API `$L` = `http://localhost:8000` (from `backend/`: `uv run alembic upgrade head ; uv run python -m app.seed --reset ; uv run uvicorn app.main:app --port 8000`).
- Tools: `gh` (authenticated with read access to `$GH`), `git`, `gcloud` (authenticated as a project viewer or owner, project `cpq-project-515816`), `curl.exe` in PowerShell. GitHub REST calls go through `gh api` (an HTTP API, used here as the "API level" for CI checks).
- **Reseed before the staging checks:** GitHub › `$GH` › Actions › **staging reseed** › Run workflow › branch `main` › Run workflow. Wait until green (Phase 2; in Phase 1 use GitLab `staging:reseed` as in 011).
- SQL: Supabase Dashboard › project › SQL Editor (owner).
- **QA probes** (Phase 2; push from a clone of `$GH`, delete each branch afterwards with `git push origin --delete <branch>`). None is merged.
  - **B1 `qa/frontend-only`:** add a comment line to `frontend/src/main.tsx`. Push. Then open a draft pull request into `main` from it.
  - **B2 `qa/image-only`:** add a comment line to `.dockerignore`. Push.
  - **B3 `qa/docs-only`:** add `docs/qa-probe.md` with one line. Push.
  - **B4 `qa/failing-test`:** add `backend/tests/test_qa_probe.py` with `def test_probe(): assert 1 == 2`. Push.
  - **B5 `qa/wif-refused`:** add `.github/workflows/qa-wif-probe.yml`:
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
    Push. (The file is outside the `CI` code paths, so only `qa-wif-probe` runs.)
  - **B6 concurrency:** on `qa/frontend-only`, push a second commit (another comment line), then a third within 30 s.
  - **M1 main gate (owner-approved, optional but recommended):** push the B4 file to `main` (commit `qa: deliberately failing test, revert follows`), wait for `CI` to finish, then `git revert` it and push. Staging must stay on the previous version until the revert deploys.

### API
| # | AC | Phase | Request (method, URL, body) | Expected status | Expected response (key fields) |
|---|---|---|---|---|---|
| A1 | AC1 | 1 | `gh api repos/$GH --jq '{private, default_branch, visibility}'` | 200 | `{"private":true,"default_branch":"main","visibility":"private"}` |
| A2 | AC1 | 1 | `gh api repos/$GH/commits/ef8e3d2 --jq .sha`; same for `059a3e3`, `ad9df28`; error case `gh api repos/$GH/commits/0000000` | 200 ×3 / 422 | full 40-char SHAs starting with `ef8e3d2`, `059a3e3`, `ad9df28` (identical to `git rev-parse` of the same prefixes in a GitLab clone) / `No commit found for SHA: 0000000` |
| A3 | AC2 | 2 | `curl.exe -s $S/api/health` | 200 | `{"status":"ok","db":"postgresql","version":"<first 8 chars of the main head SHA>"}` |
| A4 | AC2, AC12 | 2 | `gh api "repos/$GH/actions/runs?branch=main&event=push&per_page=1" --jq '.workflow_runs[0] | {name, head_sha, conclusion, run_started_at, updated_at}'`, then `gh api repos/$GH/actions/runs/<id>/jobs --jq '.jobs[] | [.name, .conclusion] | @tsv'` | 200 / 200 | `name` `CI`, `conclusion` `success`; jobs `changes`, `test:backend`, `test:frontend`, `build:image`, `release:staging` all `success`. Duration (updated − started) recorded in the build notes |
| A5 | AC3 | 2 (M1) | `curl.exe -s $S/api/health` after the M1 failing commit's run finished; `gh api repos/$GH/actions/runs/<M1 run>/jobs --jq '.jobs[] | [.name, .conclusion] | @tsv'` | 200 / 200 | `version` unchanged from A3; `test:backend` `failure`, `release:staging` `skipped`. After the revert's run: `version` = the revert's 8-char SHA |
| A6 | AC4 | 2 (B1, B2) | the A4 jobs call for the B1 run and the B2 run | 200 | B1: `changes` success, `test:frontend` success, `test:backend` skipped, `build:image` skipped, `release:staging` skipped. B2: `build:image` success, both tests skipped, `release:staging` skipped |
| A7 | AC4 | 2 (B1) | `gh pr checks <B1 PR number> -R $GH` | (exit 0) | only `changes` and `test:frontend` pass; the others skipped; no `release:staging` success |
| A8 | AC5 | 2 (B3) | `gh api repos/$GH/commits/<B3 head SHA>/check-runs --jq .total_count`; same for any docs-only commit on `main` (e.g. the 013 or a status-update commit) | 200 | `0` |
| A9 | AC6 | 2 (B6) | `gh api "repos/$GH/actions/runs?branch=qa/frontend-only&per_page=3" --jq '.workflow_runs[] | [.head_sha[0:8], .conclusion] | @tsv'` | 200 | the older run(s) `cancelled`, the newest `success` |
| A10 | AC8 | 2 (B5) | `gh run view <B5 run id> -R $GH --log-failed` | (exit 0) | the auth step fails; log contains `unauthorized_client` and "rejected by the attribute condition" (exact wording recorded at build) |
| A11 | AC9 | 1 | `gh variable list -R $GH`; `gh secret list -R $GH` | (exit 0) | exactly the 6 AC9 variables with those values; secret list empty |
| A12 | AC10 | 2 | Run the reseed (Setup) twice; `curl.exe -s $S/api/products`; error case `curl.exe -s -i $S/api/does-not-exist` | 200 / 404 | `total` 10; `items[0].sku` `CAB-CAT6A-50`, `items[0].name` `Cat6A Patch Cable, 50-pack`; `items[3].sku` `SRV-EDGE-02` `is_active:false`; `items[9].sku` `UPS-3KVA-RM` / `{"detail":"Not Found"}` JSON |
| A13 | AC11 | 2 | `gh workflow run keepalive -R $GH --ref main`, wait, `gh run list -R $GH --workflow keepalive --limit 1 --json conclusion,event`; local regression `curl.exe -s $L/api/health` | 200 / 200 | keepalive `success`, event `workflow_dispatch`; the run log shows the A3 JSON. Local: `{"status":"ok","db":"sqlite","version":"dev"}` (local dev unchanged) |

### Backend / SQL (and git / gcloud where SQL doesn't apply)
SQL applies only where the DB state is the evidence (S4, S7, S16, S17: Supabase SQL Editor). Repo, pipeline and IAM checks have no table to query, so they use `git`, `gcloud` or the workflow file instead; each row says which.

| # | AC | Phase / after | Query or command (exact) | Expected rows / values |
|---|---|---|---|---|
| S1 | AC1 | 1 | git: `git clone --mirror https://gitlab.com/masterbarragan/cpq-system.git gl.git ; git clone --mirror https://github.com/$GH.git gh.git ; git -C gl.git for-each-ref --format='%(objectname) %(refname)' refs/heads refs/tags > gl.txt ; git -C gh.git for-each-ref --format='%(objectname) %(refname)' refs/heads refs/tags > gh.txt ; Compare-Object (Get-Content gl.txt) (Get-Content gh.txt)` | no difference in Phase 1. In Phase 2 the only differences are `refs/heads/main` (GitHub ahead) and `refs/heads/qa/*` |
| S2 | AC1 | 2 | git: `git -C gh.git merge-base --is-ancestor <GitLab main SHA from gl.txt> refs/heads/main ; $LASTEXITCODE` | `0` |
| S3 | AC1 | 1 | git: `git ls-remote https://github.com/$GH.git | Select-String 'refs/(merge-requests|keep-around|pipelines|environments)/'`; `git -C gh.git cat-file -t ef8e3d2` | no output; `commit` |
| S4 | AC2 | 2 | SQL: `SELECT version_num FROM alembic_version;` | exactly 1 row: `0002` (= `alembic heads` at the deployed commit) |
| S5 | AC2 | 2 | gcloud: `gcloud run services describe cpq-staging --region us-east4 --project cpq-project-515816 --format="value(spec.template.spec.containers[0].image,spec.template.spec.serviceAccountName,spec.template.metadata.annotations.'autoscaling.knative.dev/maxScale')"` | `us-east4-docker.pkg.dev/cpq-project-515816/cpq/cpq:<A3 version>`, `cpq-runtime@cpq-project-515816.iam.gserviceaccount.com`, `2` |
| S6 | AC2 | 2 | gcloud: `gcloud artifacts docker tags list us-east4-docker.pkg.dev/cpq-project-515816/cpq/cpq --project cpq-project-515816 --format='value(tag)' | Select-String <A3 version>`; `gcloud run jobs executions list --job cpq-migrate-staging --region us-east4 --project cpq-project-515816 --limit 1 --format='value(name,status.succeededCount)'` | the tag exists once; latest migrate execution succeeded (`1`) and its time matches the A4 run |
| S7 | AC3, AC4 | 2 (M1, B1-B4) | SQL: `SELECT version_num FROM alembic_version;` | unchanged (`0002`) |
| S8 | AC3, AC4 | 2 (M1, B1-B4) | gcloud: S6 tag query with the M1 failing SHA and each B-probe SHA; `gcloud run revisions list --service cpq-staging --region us-east4 --project cpq-project-515816 --limit 3 --format='value(name,creationTimestamp)'` | no tag for any of those SHAs; no revision created during the M1 failing run or the probes |
| S9 | AC5 | 2 (B3) | git: `git diff --name-only origin/main...origin/qa/docs-only` | only `docs/qa-probe.md` (proves the probe touched no code path; A8 shows nothing ran) |
| S10 | AC6 | 2 | yaml: `Select-String -Path .github/workflows/*.yml -Pattern 'group:|cancel-in-progress:'` | `ci.yml` test/build/changes jobs: group `ci-${{ github.ref }}-…`, `cancel-in-progress: true`; `release-staging` and `staging-reseed.yml` `reseed`: group `staging`, `cancel-in-progress: false` |
| S11 | AC7 | 1 | gcloud: `gcloud iam workload-identity-pools providers describe github --location=global --workload-identity-pool=cpq-gitlab --project cpq-project-515816 --format='yaml(name,state,oidc,attributeMapping,attributeCondition)'` | `name: projects/160000359021/locations/global/workloadIdentityPools/cpq-gitlab/providers/github`, `state: ACTIVE`, `issuerUri: https://token.actions.githubusercontent.com`, no `allowedAudiences`, mapping and condition exactly as AC7 with the real owner and repo id |
| S12 | AC7 | 1 | gcloud: `gcloud iam service-accounts get-iam-policy cpq-ci-deployer@cpq-project-515816.iam.gserviceaccount.com --project cpq-project-515816 --format=json` | `roles/iam.workloadIdentityUser` members: the GitHub principalSet (`…/attribute.repository/masterbarragan/cpq-system`) **and** the GitLab one (`…/attribute.project_path/masterbarragan/cpq-system`); nothing else |
| S13 | AC7 | 1 | gcloud: `foreach ($sa in 'cpq-ci-deployer','cpq-runtime','cpq-migrator') { gcloud iam service-accounts keys list --iam-account "$sa@cpq-project-515816.iam.gserviceaccount.com" --managed-by=user --project cpq-project-515816 }`; `gcloud iam workload-identity-pools providers describe gitlab --location=global --workload-identity-pool=cpq-gitlab --project cpq-project-515816 --format='value(state)'`; yaml: `Select-String -Path .github/workflows/*.yml -Pattern 'id-token|credentials_json'` | no keys listed; `ACTIVE`; `id-token: write` only in `release-staging` and `reseed` (and in no other job); no `credentials_json` |
| S14 | AC8 | 2 (B5) | gcloud: `gcloud logging read 'protoPayload.serviceName="sts.googleapis.com" AND severity>=WARNING' --project cpq-project-515816 --freshness=1h --limit 5 --format='value(timestamp,protoPayload.status.message)'` (needs STS data-access logs; if they are off, record "not logged" and rely on A10/U13); S8 revision list | a refused exchange at the B5 time, or "not logged"; no new revision |
| S15 | AC9 | 1 | git: `git grep -nE 'private_key|pooler\.supabase\.com|postgresql://postgres\.' -- . ':!docs'` | no hits |
| S16 | AC10 | 2 (reseed ×2) | SQL: `SELECT (SELECT COUNT(*) FROM categories), (SELECT COUNT(*) FROM products), (SELECT COUNT(DISTINCT sku) FROM products), (SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL);` | `7 | 10 | 10 | 0` |
| S17 | AC10 | 2 | SQL: `SELECT 'products', last_value, is_called FROM products_id_seq UNION ALL SELECT 'categories', last_value, is_called FROM categories_id_seq;` and `SELECT sku FROM products WHERE is_active = false ORDER BY sku;` | `products | 10 | true`, `categories | 7 | true`; `SRV-EDGE-02`, `UPS-3KVA-RM` |
| S18 | AC10 | 2 | gcloud: `gcloud run jobs describe cpq-seed-staging --region us-east4 --project cpq-project-515816 --format='value(spec.template.spec.template.spec.containers[0].image)'`; `gcloud run jobs executions list --job cpq-seed-staging --region us-east4 --project cpq-project-515816 --limit 2 --format='value(name,status.succeededCount)'` | the same image as S5; the two latest executions succeeded |
| S19 | AC11 | 2 | yaml: `Get-Content .github/workflows/keepalive.yml` | `cron: '10 15 * * *'`, `workflow_dispatch`, one job, `curl -fsS --retry 3 --retry-delay 20 "$STAGING_URL/api/health"`, no `id-token`, no `google-github-actions/auth` |
| S20 | AC12 | 2 | yaml: `Select-String -Path .github/workflows/ci.yml -Pattern 'runs-on:|container:|uses:|retention-days|compression-level|docker build|docker push|skopeo|dind'` | every `runs-on: ubuntu-24.04`; no `container:`; every `uses:` pinned to a 40-char SHA with a version comment; `retention-days: 1`, `compression-level: 1`; `docker build` only in `build-image`; no `skopeo`/`dind`; header comment with the AC12 speed rules |
| S21 | AC13 | 2 | git: `git grep -n -i 'gitlab' -- README.md CLAUDE.md docs/deploy/staging.md`; `Select-Object -First 12` of `docs/slices/011-deploy-catalog-to-staging.md` and `docs/uat/011-deploy-catalog-to-staging.md` | README/CLAUDE.md: GitLab only as "fallback until 013"; staging.md: GitLab only in the blocks marked "retired in 013"; both 011 files start with the AC13 pointer line |

### UI
| # | AC | Phase | Steps (click-by-click, exact URL) | Expected on screen |
|---|---|---|---|---|
| U1 | AC1 | 1 | Open `https://github.com/$GH`; then branch dropdown › "View all branches"; then "Tags"; then `https://github.com/$GH/commit/ef8e3d2` | "Private" badge; default branch `main`; the same branch and tag names as GitLab › Code › Branches / Tags; the commit page shows the full SHA starting `ef8e3d2` and the same message and date as on GitLab |
| U2 | AC2 | 2 | `https://github.com/$GH/actions` › workflow **CI** › latest run on `main` | graph: `changes` → (`test:backend`, `test:frontend`, `build:image` side by side) → `release:staging`; all green |
| U3 | AC2, AC12 | 2 | In that run open `test:backend`, then `release:staging` | `test:backend`: Postgres service started, ruff check/format pass, pytest summary shows the `postgres` tests passed, 0 skipped. `release:staging`: `== push`, `== migrate`, `== deploy`, `== smoke` in order; auth via Workload Identity Federation (no key file); push to `us-east4-docker.pkg.dev/cpq-project-515816/cpq/cpq:<SHORT_SHA>`; run duration shown in the summary |
| U4 | AC2 | 2 | Open `$S/` (after the reseed) | URL becomes `/catalog`; H1 "Catalog"; "10 products"; row 1 `CAB-CAT6A-50`, row 10 `UPS-3KVA-RM`; `SRV-EDGE-02` and `UPS-3KVA-RM` "Inactive" |
| U5 | AC3 | 2 (M1) | Actions › CI › the M1 failing run | `test:backend` red; `release:staging` grey "skipped"; then the revert's run all green |
| U6 | AC3 | 2 | GCP Console › Cloud Run › `cpq-staging` › Revisions (region `us-east4`) | no revision created during the M1 failing run; the newest revision's image tag = the revert's SHA |
| U7 | AC4 | 2 (B1, B2) | Actions › CI › the B1 run, then the B2 run | B1: `changes` and `test:frontend` green, others "skipped". B2: `changes` and `build:image` green, others skipped. `release:staging` skipped in both |
| U8 | AC4 | 2 (B1) | Open the B1 draft pull request › "Checks" tab | only the B1 checks; no `release:staging` success; the merge box does not require checks (Free plan, Decision 2) |
| U9 | AC5 | 2 (B3) | Actions › "All workflows", filter branch `qa/docs-only`; open the B3 commit page | no run listed; the commit shows no status icon |
| U10 | AC6 | 2 (B6) | Actions › CI › filter branch `qa/frontend-only` | the older B6 runs show "Cancelled" with `test:frontend` cancelled; the newest run green |
| U11 | AC7 | 1 | GCP Console › IAM & Admin › Workload Identity Federation › pool `cpq-gitlab` | two providers: `gitlab` (issuer `https://gitlab.com`) and `github` (issuer `https://token.actions.githubusercontent.com`), both Enabled; `github` shows the AC7 condition |
| U12 | AC7 | 1 | IAM & Admin › Service accounts › `cpq-ci-deployer` › Principals with access; then › Keys | `Workload Identity User` for both principalSets; Keys tab: no user-managed key |
| U13 | AC8 | 2 (B5) | Actions › `qa-wif-probe` › the run › `probe` | the auth step red with the A10 message; the `gcloud` step never ran |
| U14 | AC8 | 2 | Actions › **staging reseed** › Run workflow › "Use workflow from" `qa/frontend-only` › Run workflow | the run completes with job `reseed` grey "skipped"; Cloud Run › Jobs › `cpq-seed-staging` › Executions shows no new execution |
| U15 | AC9 | 1 | `https://github.com/$GH/settings/variables/actions`; then the "Secrets" tab | 6 repository variables with the AC9 values; "There are no secrets for this repository"; no "Environments" used |
| U16 | AC10 | 2 | Actions › **staging reseed** › Run workflow › branch `main` › Run workflow (twice) | both runs green; log shows the deployed image from S5 and ends with `Seeded (reset=True, empty=False).` (from the job execution) |
| U17 | AC10 | 2 | Change product 1 in the app (`$S/catalog`, if the edit slice is deployed) or in SQL Editor `UPDATE products SET name = 'X' WHERE id = 1;`, run U16 once, reload `$S/catalog` | row 1 name "Cat6A Patch Cable, 50-pack" again; "10 products" |
| U18 | AC11 | 2 | Actions › **keepalive** › Run workflow › `main` | green; log shows the A3 JSON |
| U19 | AC11 | 2 (≤ 1 day later) | Actions › keepalive › list | a run with event "schedule" at about 15:10 UTC (10:10 Bogota), green. Record its start delay in the build notes |
| U20 | AC13 | 2 | Open `README.md`, `CLAUDE.md`, `docs/deploy/staging.md`, `docs/slices/011-…md`, `docs/uat/011-…md` on `https://github.com/$GH` | the AC13 content; links to `https://github.com/$GH` work |

## Automated tests (shipped in this slice)
- No new app test. The full existing pytest suite (SQLite + `postgres`-marked tests with `CPQ_REQUIRE_PG_TESTS=1`) and the Vitest suite (incl. `vitest-axe`) run in `CI` and must be green.
- The workflows are checked with `actionlint` locally before `/approve` (dev step, no new CI job).

## Definition of Done
- [ ] History mirrored; `.github/workflows/ci.yml`, `staging-reseed.yml`, `keepalive.yml`, the GCP provider + binding, the 6 variables and the AC13 docs implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) green locally and in the first `main` run of `CI` (Postgres tests passed, not skipped). There is no Playwright here; E2E is standalone QA.
- [ ] First green `main` run deployed `cpq-staging`; A3 shows its 8-char SHA
- [ ] Every **verify during build** item confirmed or corrected in this file (preinstalled `gcloud`, push `paths` behaviour on a new branch's first push, artifact delete, STS refusal message, 60-day schedule rule for private repos, first scheduled keepalive start delay)
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Retiring GitLab: removing the GitLab WIF provider and binding, deleting `.gitlab-ci.yml`, pausing the GitLab schedule, disabling GitLab CI/CD, archiving the GitLab project (slice 013).
- Renaming the WIF pool (`cpq-gitlab` can't be renamed; display name change is 013).
- Paid GitHub plans and what they would add: Environments with required reviewers, branch protection / rulesets, required status checks, larger runners.
- `pull_request` workflows, fork PRs, merge queues, Dependabot, CodeQL, preview environments per branch.
- Moving GitLab issues, merge requests, wiki or CI history (only git refs move; GitLab pipeline history stays on the archived project).
- Any change to the app code, schema, Dockerfile, Cloud Run settings, secrets or Supabase.
- The cpq-qa repo's own hosting and CI.
- Build caching beyond the uv/npm caches (e.g. Docker layer cache via `type=gha`): see Open question 4.

## Open questions
None. Resolved by the human at Gate 1 (2026-11-29):
1. **GitHub repo:** `masterbarragan/cpq-system` (https://github.com/masterbarragan/cpq-system), private, GitHub Free.
2. **Epic:** reuse **Online deployment** (PLAY-60).
3. **Mirror push** (precondition 3): run by the build session at the start of `/build 012`, after checking the GitHub repo is empty.
4. **Docker layer cache:** not in this slice; decide after A4's measured duration.
5. **Keep-alive minute:** keep `0 11 */5 * *`. Changed on 2026-12-01 after the 11:00 run was dropped: first to `23 11 */5 * *`, then (owner) to daily `10 15 * * *`.
6. **OIDC `event_name` condition:** not added.
7. **Branch pushes without a pull request:** keep running CI (GitLab parity).
8. **GitHub for Jira app:** optional human step, not an AC.

## Build notes
Written during `/build 012` (repo part, before `/approve`). Workflows have not run yet.

**Implementation choices**
- `changes` job: a `git diff --name-only origin/main...HEAD` step (checkout with `fetch-depth: 0`, `persist-credentials: false`), not `dorny/paths-filter`. Why: no third-party action to pin and trust in the path that gates every job, the same merge-base rule GitLab used (`compare_to: refs/heads/main`), and the path sets stay readable in one place. On `main` it emits all `true` without diffing; if `origin/main` cannot be resolved it also emits all `true` (fail open to testing). `dorny/paths-filter` v4.0.3 (`ceb8a2b8f2d89434be7ff52d3de7ec3738c5cc9d`) was resolved and not used.
- `release-staging` smoke step keeps GitLab's `curl ... | grep -q` pipe; the shell is `bash` (adds `pipefail`) through `defaults.run.shell`.
- The artifact delete step runs with `if: always()` (also after a failed push/migrate/deploy), so a failed release does not leave the image tar behind. It uses the runner's `gh` with `GH_TOKEN: github.token` and `actions: write`; the artifact is found by name in the run's artifact list.
- Workflow `env` and job `env` use `vars.*`; `gcloud` project comes from `CLOUDSDK_CORE_PROJECT`. Everything else (migrate, deploy and seed commands and flags) is copied from `.gitlab-ci.yml` at `ad9df28` unchanged.
- Pinned action versions (full SHA in each `uses:`, version in the comment):

| Action | Version | Commit SHA |
|---|---|---|
| `actions/checkout` | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| `actions/setup-python` | v7.1.0 | `6d4fd22b20465ccc0f7354476588e8df7c9ca0e0` |
| `actions/setup-node` | v7.1.0 | `949feb2413d6458794dcd2491c4babbbce0c15c1` |
| `actions/upload-artifact` | v7.0.2 | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` |
| `actions/download-artifact` | v8.0.2 | `9000827ccba6bdab643e8b6fd33ac0654aef8333` |
| `astral-sh/setup-uv` | v10.4.0 | `1db35dd8eee11c5894872e0b383ae6c406cf738d` |
| `google-github-actions/auth` | v3.0.0 | `7c6bc770dae815cd3e89ee6cdf493a5fab2cc093` |

Resolved with `gh api repos/<owner>/<repo>/git/ref/tags/<tag>` (annotated tags dereferenced through `git/tags/<sha>`) and confirmed as commits with `git/commits/<sha>`. The QA probe B5 uses `google-github-actions/auth@v3` (a throwaway probe, not pinned); the real workflows use the pinned v3.0.0.

**Verify-during-build results**
| Item | Result |
|---|---|
| `gcloud` preinstalled on `ubuntu-24.04` | **Verified** from the actions/runner-images `Ubuntu2404-Readme.md` (image version 20261122.23.1): Google Cloud CLI 594.0.1 (same major as the 594.0.0 image GitLab used), Docker Client 28.0.4, Node.js 22.x. No `setup-gcloud` needed. |
| `on.push.paths` on a new branch's first push | **Documented, not yet observed.** GitHub docs: "Pushes to new branches: a two-dot diff against the parent of the ancestor of the deepest commit pushed." So the filter looks at the commits pushed to the new branch, not at the diff against `main`. A first push whose commits touch no code path runs nothing even if the branch differs from `main` in code paths elsewhere; the `changes` job (diff against `origin/main`) decides which jobs run once a run exists. Also: a push of more than 1,000 commits, or a diff timeout, always runs; with more than 3,000 changed files and no match in the first 3,000, nothing runs. Observe with probes B1 to B3 in Phase 2. |
| Scheduled workflows paused after 60 days | **Partly verified.** GitHub docs state the rule for **public** repositories only ("In a public repository, scheduled workflows are automatically disabled when no repository activity has occurred in 60 days"). For private repos: **unverified**, treated as possible. Pushes to `main` count as activity; `docs/deploy/staging.md` section 7 documents the re-enable path. |
| Artifact delete with `actions: write` | To record in Phase 2 (first `main` run log of `release:staging`). |
| STS refusal message (B5) | To record in Phase 2. |
| First scheduled keepalive start delay | About 22 h (inferred): run 46887642462 started 2026-12-02 13:04 UTC, most likely for the 2026-12-01 15:10 slot. GitHub does not show which slot a run belongs to. |
| Duration of first green `main` run vs last GitLab `main` pipeline | GitHub 2 min 7 s (run 46324697664, `f1871ba`) vs GitLab 2 min 39 s (push pipeline 3127174253, `ad9df28`, 2026-11-28): 32 s, about 20 %, faster. Both ran the two test jobs, the image build and the release. Wall clock, start/creation to last update; one run each, on different commits. |

**Lint**
- `actionlint` 1.7.12 (rhysd/actionlint release binary) on `ci.yml`, `staging-reseed.yml`, `keepalive.yml`: no findings, exit 0. `shellcheck` is not installed on this machine, so actionlint did not lint the `run:` scripts with it.
- `uv run pytest -q` in `backend/`: 88 passed, 10 skipped (the 10 are the `postgres`-marked tests; locally `CPQ_TEST_POSTGRES_URL` is unset, and CI sets `CPQ_REQUIRE_PG_TESTS=1`). `uv run ruff check .`: all checks passed. No app code changed.

**Open points for review (nothing contradicts the spec)**
- `gcloud auth configure-docker` followed by `docker push` relies on the Docker credential helper picking up the WIF credentials file exported by `google-github-actions/auth` (`CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE`). This is the documented Artifact Registry pattern, but it is first exercised in Phase 2. Fallback if it fails: `token_format: access_token` on the auth step plus `docker login -u oauth2accesstoken --password-stdin`.
- Any change to `.github/workflows/ci.yml` itself triggers all three test/build jobs (it is in every path set, as in the spec).

**Review fixes (code-reviewer PASS, nits applied)**
- Smoke check reads the body into a variable, prints it, then greps it (no `curl | grep -q` under pipefail).
- `changes`: a failing `git diff` emits all `true` (fails open to testing), matching the stated fallback.
- `timeout-minutes` on every job (30; keepalive 5).
- Provider created with `--display-name="GitHub Actions"`; the Contract command now says so.
- B5 probe uses `google-github-actions/auth@v3`.
- `docs/deploy/staging.md` §3 gains the edge cases (artifact kept when a test fails, job-level cancel, reseed displacing a pending release).
- Not done: `shellcheck` on the `run:` scripts (not installed locally).

**Phase 1 results (run by the build session, 2026-11-29)**

| Row | Result |
|---|---|
| A1 | `{"default_branch":"main","private":true}` (repo id 1477115505) |
| A2 | `ef8e3d2d7a634606a1c70c0625d14e6728107990`, `059a3e3c25bac7182ac75a9ef98be11c3ba4380e`, `ad9df280baf09f9c4efafd64fc1744b2da0b0836` |
| A11 | the 6 variables with the AC9 values; secret list empty |
| S1 | GitLab: one branch `refs/heads/main` = `ad9df280…`, no tags; GitHub: `refs/heads/main` = `ad9df280…` (identical) |
| S3 | no `merge-requests`/`keep-around`/`pipelines`/`environments` refs on GitHub (GitLab had `refs/merge-requests/1/*`, not pushed) |
| S10 | `ci-${{ github.ref }}-changes/backend/frontend/image` cancel `true`; `release-staging` and `reseed` group `staging` cancel `false` |
| S11 | provider `github` `ACTIVE`, issuer `https://token.actions.githubusercontent.com`, mapping and condition as AC7 with repository_id `1477115505` |
| S12 | `workloadIdentityUser`: `…/attribute.project_path/masterbarragan/cpq-system` and `…/attribute.repository/masterbarragan/cpq-system` |
| S13 | 0 user-managed keys on `cpq-ci-deployer`, `cpq-runtime`, `cpq-migrator`; `id-token: write` only in `release-staging` and `reseed`; no `credentials_json` |
| S15 | no hits |
| S19 | `cron: '10 15 * * *'`, `workflow_dispatch`, curl job, no auth |
| S20 | all `ubuntu-24.04`, no `container:`, 7 `uses:` pinned to SHAs (each verified against its release tag), `retention-days: 1`, `compression-level: 1`, speed-rules header |
| S21 | README/CLAUDE.md mention GitLab only as the fallback until 013; both 011 files carry the pointer line |
| Local suites | pytest 88 passed / 10 skipped (postgres, no local DB), ruff clean; Vitest 49/49, lint, typecheck clean; actionlint 1.7.12 clean |

GitLab `main` at the freeze: `ad9df280baf09f9c4efafd64fc1744b2da0b0836`.

**Phase 2 results (probes run by the build session, 2026-11-29; branches and PR #1 deleted afterwards)**

| Row | Result |
|---|---|
| A3/A4 | first `main` run 46324697664 (`f1871ba4`): `changes`, `test:backend` (98 passed, 0 skipped: the postgres tests ran), `test:frontend` (49), `build:image`, `release:staging` all success; 2 min 7 s; `/api/health` `version` `f1871ba4`; artifact deleted (0 left) |
| A6/U7 | B1 `qa/frontend-only`: only `changes` + `test:frontend`; B2 `qa/image-only`: only `changes` + `build:image`; `release:staging` skipped |
| A7/U8 | PR #1 checks: `changes`, `test:frontend` pass; the rest skipping |
| A8/U9 | B3 `qa/docs-only`: no run, 0 check runs |
| A9/U10 | B6: two older runs cancelled, newest success |
| AC3 (branch) | B4 `qa/failing-test`: `test:backend` failure (1 failed, 98 passed), release skipped |
| A10/U13 | B5: `unauthorized_client`, "The given credential is rejected by the attribute condition."; the gcloud step skipped |
| U14 | reseed dispatched from `qa/frontend-only`: job skipped; no seed execution |
| S8/S14 | no image tag or revision from any probe; STS refusals aren't logged (data-access logs off) |

**Verify-during-build, now confirmed**
- `on.push.paths` on a new branch's first push: B3's first push created no run, and B1/B2/B4's first pushes ran only their side.
- Artifact delete with `actions: write`: works (0 artifacts left on the first run).
- STS refusal message: as in A10.
- U19 passed (owner, 2026-12-02): first scheduled keepalive run 46887642462, event `schedule`, green, 2026-12-02 13:04 UTC, about 22 h late (inferred). The 2026-12-01 11:00 UTC slot produced no run (GitLab's keep-alive ran green at 11:10 UTC that day), so the owner moved the cron to daily `10 15 * * *`. One late run does not prove reliability: check for a few more scheduled runs before 013 pauses GitLab's keep-alive.
- AC12 duration recorded (2026-12-02), see the table above. The second GitHub `main` run (46450113376, `c10b607`, which added the Docker layer cache) took 3 min 43 s: `build:image` went from 39 s to 1 min 52 s and `release:staging` from 1 min 13 s to 1 min 37 s. It was the first run with that cache, so probably a cold cache; compare the next code push.
- Not run: M1 (deliberately failing commit on `main`), needs the owner's OK. The branch-level failing test (B4) already shows the gate.

**Reseed and keep-alive rows (run by the build session, 2026-11-29)**
- A12/U16/S18: `staging reseed` from `main` twice (runs 46325592467, 46325665792), both green with the deployed image `f1871ba4`; products API back to the seed (10 items, 2 inactive); 404 case OK; two new seed executions succeeded.
- U4: staging `/catalog` shows the seeded catalog with slice 003's search and status chips.
- A13/U18: `keepalive` dispatched (run 46325789879), green; local API health `sqlite`/`dev`.
- S16, S17, U17: passed, run by the owner in the Supabase SQL Editor (U17 with reseed run 46326184454).

