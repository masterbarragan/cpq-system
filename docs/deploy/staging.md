# Staging deployment (slices 011 and 012)

> **Team-only.** The staging URL has **no login** and is **writable by anyone who has it** (human decision). Do not share it outside the team. If the data gets messed up, run the **staging reseed** workflow (section 6): it is the recovery path.

- **Staging URL:** https://cpq-staging-160000359021.us-east4.run.app (Swagger UI: `/docs`)
- **Where it runs:** Cloud Run service `cpq-staging` (GCP project `cpq-project-515816`, number `160000359021`, region `us-east4`) with Supabase Postgres in AWS `us-east-2` (Ohio).
- **Repository and pipeline:** https://github.com/masterbarragan/cpq-system (private), GitHub Actions in `.github/workflows/` (`ci.yml`, `staging-reseed.yml`, `keepalive.yml`). Since slice 012. The old GitLab pipeline (`.gitlab-ci.yml`, https://gitlab.com/masterbarragan/cpq-system) stays as a fallback until slice 013.

```
push to main:  changes -> test:backend + test:frontend + build:image (parallel) -> release:staging
               release:staging = load image artifact -> push -> migrate -> deploy -> smoke check, in one job,
               then the image artifact is deleted
branch:        changes, then only the test job whose side changed against main (backend/ or frontend/);
               build:image (build only) if Dockerfile, .dockerignore, lockfiles or ci.yml changed;
               release:staging always skipped. Pull request checks = the push run on the head commit.
docs-only push (nothing under backend/, frontend/, Dockerfile, .dockerignore, ci.yml): no run at all
manual:        staging reseed (workflow_dispatch, main only)
schedule:      keepalive (10 15 * * *, UTC, daily)
A newer push cancels the older run's changes/test/build jobs. release:staging and reseed share the
concurrency group "staging" and are never cancelled.
```

Secrets (`DATABASE_URL`, `MIGRATION_DATABASE_URL`) live only in Secret Manager. Below, `<...>` marks a value that is never written in this repo.

## 1. One-time setup checklist

"done" = executed against the real project on 2026-11-27 during the build.

### 1.1 Supabase (human)
1. Project in **East US (Ohio) = AWS us-east-2**, Free plan, generated **alphanumeric** DB password.
2. Do **not** disable the Data API yet (section 2).
3. Connect: copy the **Transaction pooler** (6543) and **Session pooler** (5432) strings and add `?sslmode=require` by hand (the copy button omits it). Paste them only into Secret Manager.
4. Note the anon / publishable key, only for the QA `curl` in section 2.

### 1.2 GCP APIs (done)
```bash
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com \
  iamcredentials.googleapis.com sts.googleapis.com iam.googleapis.com cloudresourcemanager.googleapis.com \
  --project cpq-project-515816
```
`cloudbuild.googleapis.com` is also enabled (used only for the first local-machine deploy, see 1.7).

### 1.3 Artifact Registry (done)
```bash
gcloud artifacts repositories create cpq --repository-format=docker --location=us-east4 --project cpq-project-515816
```
Images: `us-east4-docker.pkg.dev/cpq-project-515816/cpq/cpq:<short-sha>`.

**Storage stays under the 0.5 GB free tier** (done 2026-11-30, when the repo had reached 505.7 MB):
- **Cleanup policy** [`artifact-registry-cleanup.json`](artifact-registry-cleanup.json): keep the 3 most recent versions, delete anything older than 7 days. Artifact Registry applies it about once a day. The deployed image is always among the 3 newest, even when the newest push failed to deploy. Re-apply after editing the file:
  ```bash
  gcloud artifacts repositories set-cleanup-policies cpq --location us-east4 --project cpq-project-515816 \
    --policy docs/deploy/artifact-registry-cleanup.json --no-dry-run
  ```
- **Layer reuse:** `build:image` uses the GitHub Actions layer cache, and the Dockerfile declares `CPQ_VERSION` only after the dependency layers. Unchanged layers keep their digests, so a deploy adds only the app layers instead of ~67 MB.
- Check the size: `gcloud artifacts repositories describe cpq --location us-east4 --project cpq-project-515816 | grep "Repository Size"`.
- Deleting old images means their Cloud Run revisions can no longer be rolled back to. Roll back only to a revision whose image is still listed.

### 1.4 Service accounts, secrets, roles (done)
```bash
P=cpq-project-515816; R=us-east4
for sa in ci-deployer runtime migrator; do gcloud iam service-accounts create cpq-$sa --project $P; done

# Secrets: piped from a variable, never on the command line. Add ?sslmode=require (once) first.
printf '%s' "$DATABASE_URL"           | gcloud secrets create cpq-staging-database-url           --data-file=- --replication-policy=automatic --project $P
printf '%s' "$MIGRATION_DATABASE_URL" | gcloud secrets create cpq-staging-migration-database-url --data-file=- --replication-policy=automatic --project $P

# Secret-level accessor only (no project-level role for runtime / migrator)
gcloud secrets add-iam-policy-binding cpq-staging-database-url           --member=serviceAccount:cpq-runtime@$P.iam.gserviceaccount.com  --role=roles/secretmanager.secretAccessor --project $P
gcloud secrets add-iam-policy-binding cpq-staging-database-url           --member=serviceAccount:cpq-migrator@$P.iam.gserviceaccount.com --role=roles/secretmanager.secretAccessor --project $P
gcloud secrets add-iam-policy-binding cpq-staging-migration-database-url --member=serviceAccount:cpq-migrator@$P.iam.gserviceaccount.com --role=roles/secretmanager.secretAccessor --project $P

# CI deployer
gcloud artifacts repositories add-iam-policy-binding cpq --location=$R --member=serviceAccount:cpq-ci-deployer@$P.iam.gserviceaccount.com --role=roles/artifactregistry.writer --project $P
gcloud projects add-iam-policy-binding $P --member=serviceAccount:cpq-ci-deployer@$P.iam.gserviceaccount.com --role=roles/run.admin --condition=None
for t in runtime migrator; do
  gcloud iam service-accounts add-iam-policy-binding cpq-$t@$P.iam.gserviceaccount.com \
    --member=serviceAccount:cpq-ci-deployer@$P.iam.gserviceaccount.com --role=roles/iam.serviceAccountUser --project $P
done
```
| Service account | Roles |
|---|---|
| `cpq-ci-deployer@cpq-project-515816.iam.gserviceaccount.com` | `artifactregistry.writer` on repo `cpq`; project `run.admin`; `iam.serviceAccountUser` on `cpq-runtime` and `cpq-migrator`; `iam.workloadIdentityUser` for the GitHub principalSet and the GitLab principalSet (1.5; the GitLab one is retired in 013) |
| `cpq-runtime@cpq-project-515816.iam.gserviceaccount.com` | `secretmanager.secretAccessor` on `cpq-staging-database-url` only |
| `cpq-migrator@cpq-project-515816.iam.gserviceaccount.com` | `secretmanager.secretAccessor` on both secrets |

No service account has a user-managed key. Do not create one.

### 1.5 Workload Identity Federation (GitHub since slice 012; GitLab retired in 013)
The pool is `cpq-gitlab` (a pool cannot be renamed) and holds one provider per CI system.

**GitHub provider `github` (slice 012).** The condition pins the repository name, the numeric repository id (a deleted-and-recreated or transferred repo with the same name cannot deploy) and `refs/heads/main`. Pull requests (`refs/pull/<n>/merge`) and other branches are refused.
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
- **Provider resource name:** `projects/160000359021/locations/global/workloadIdentityPools/cpq-gitlab/providers/github` (default audience, no `allowedAudiences`). The `google-github-actions/auth` action takes it as `workload_identity_provider`.
- Only the jobs `release-staging` (in `ci.yml`) and `reseed` have `permissions: id-token: write`. Free plan: no Environments or branch protection, so the attribute condition is the real lock; the `if: github.ref == 'refs/heads/main'` guards only avoid pointless runs.

**GitLab provider `gitlab` (retired in 013; kept until then as the fallback).**
```bash
P=cpq-project-515816; PN=160000359021; GL=masterbarragan/cpq-system
gcloud iam workload-identity-pools create cpq-gitlab --location=global --display-name="CPQ GitLab" --project $P
gcloud iam workload-identity-pools providers create-oidc gitlab \
  --location=global --workload-identity-pool=cpq-gitlab --project $P --issuer-uri="https://gitlab.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.project_path=assertion.project_path,attribute.ref=assertion.ref,attribute.ref_type=assertion.ref_type" \
  --attribute-condition="assertion.project_path == '$GL' && assertion.ref == 'main' && assertion.ref_type == 'branch'"
gcloud iam service-accounts add-iam-policy-binding cpq-ci-deployer@$P.iam.gserviceaccount.com \
  --role=roles/iam.workloadIdentityUser --project $P \
  --member="principalSet://iam.googleapis.com/projects/$PN/locations/global/workloadIdentityPools/cpq-gitlab/attribute.project_path/$GL"
```
- **Provider resource name:** `projects/160000359021/locations/global/workloadIdentityPools/cpq-gitlab/providers/gitlab` (state `ACTIVE`, no `allowedAudiences`, so the default audience applies).
- **Token audience (`aud`)** in CI = `https://iam.googleapis.com/projects/160000359021/locations/global/workloadIdentityPools/cpq-gitlab/providers/gitlab`, the default allowed audience; `.gitlab-ci.yml` builds it as `https://iam.googleapis.com/$GCP_WIF_PROVIDER`.
- A pipeline on any ref other than `main` (or another project) cannot exchange its token: the attribute condition rejects it.

**GitLab provider `gitlab-cpq-qa` (PLAY-89, for the standalone QA project `masterbarragan/cpq-qa`, id 89565368).** It lets cpq-qa's CI reseed staging before each test run, and nothing else. The condition pins the numeric project id and path and accepts any branch (QA runs from working branches too); tags and other projects are refused. Its service account can only run and read the seed job and read the staging service: it cannot deploy, change a job, read secrets or touch the database.
```bash
QA=89565368
gcloud iam service-accounts create cpq-qa-reseeder --display-name="cpq-qa reseed" --project $P
gcloud iam workload-identity-pools providers create-oidc gitlab-cpq-qa \
  --location=global --workload-identity-pool=cpq-gitlab --project $P --issuer-uri="https://gitlab.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.project_id=assertion.project_id,attribute.project_path=assertion.project_path,attribute.ref=assertion.ref,attribute.ref_type=assertion.ref_type" \
  --attribute-condition="assertion.project_id == '$QA' && assertion.project_path == 'masterbarragan/cpq-qa' && assertion.ref_type == 'branch'"
gcloud iam service-accounts add-iam-policy-binding cpq-qa-reseeder@$P.iam.gserviceaccount.com --project $P \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PN/locations/global/workloadIdentityPools/cpq-gitlab/attribute.project_id/$QA"
SA=serviceAccount:cpq-qa-reseeder@$P.iam.gserviceaccount.com
gcloud run jobs add-iam-policy-binding cpq-seed-staging --region us-east4 --project $P --member=$SA --role=roles/run.invoker
gcloud run jobs add-iam-policy-binding cpq-seed-staging --region us-east4 --project $P --member=$SA --role=roles/run.viewer
gcloud run services add-iam-policy-binding cpq-staging --region us-east4 --project $P --member=$SA --role=roles/run.viewer
```
- **Provider resource name:** `projects/160000359021/locations/global/workloadIdentityPools/cpq-gitlab/providers/gitlab-cpq-qa`. cpq-qa's CI/CD variables `GCP_WIF_PROVIDER` (this name) and `GCP_RESEED_SA` (`cpq-qa-reseeder@cpq-project-515816.iam.gserviceaccount.com`).
- cpq-qa never updates the seed job's image: when it differs from the image `cpq-staging` runs, cpq-qa's reseed stops and the human runs the **staging reseed** workflow (section 6) once.
- To revoke: `gcloud iam workload-identity-pools providers disable gitlab-cpq-qa --location=global --workload-identity-pool=cpq-gitlab --project $P`.

### 1.6 GitHub repository variables (human, Settings > Secrets and variables > Actions > Variables)
Exactly these 6 repository **variables** (none is a secret; the Secrets tab stays empty). Set with `gh variable set <NAME> --body <value> -R masterbarragan/cpq-system`.

| Variable | Value |
|---|---|
| `GCP_PROJECT_ID` | `cpq-project-515816` |
| `GCP_REGION` | `us-east4` |
| `GCP_WIF_PROVIDER` | `projects/160000359021/locations/global/workloadIdentityPools/cpq-gitlab/providers/github` |
| `GCP_CI_SA` | `cpq-ci-deployer@cpq-project-515816.iam.gserviceaccount.com` |
| `AR_REPO` | `cpq` |
| `STAGING_URL` | `https://cpq-staging-160000359021.us-east4.run.app` |

Settings > Actions > General: workflow permissions "Read repository contents and packages permissions"; "Allow GitHub Actions to create and approve pull requests" off.

**GitLab CI/CD variables (retired in 013).** All 6: **Protected** on, **Masked** off, none is a secret. `main` must be a **protected branch** (Settings > Repository > Protected branches), otherwise protected variables are not injected.

| Variable | Value |
|---|---|
| `GCP_PROJECT_ID` | `cpq-project-515816` |
| `GCP_REGION` | `us-east4` |
| `GCP_WIF_PROVIDER` | `projects/160000359021/locations/global/workloadIdentityPools/cpq-gitlab/providers/gitlab` |
| `GCP_CI_SA` | `cpq-ci-deployer@cpq-project-515816.iam.gserviceaccount.com` |
| `AR_REPO` | `cpq` |
| `STAGING_URL` | `https://cpq-staging-160000359021.us-east4.run.app` |

GitLab schedule (retired in 013): Build > Pipeline schedules > `staging keep-alive`, cron `0 6 */5 * *` (timezone `America/Bogota`), target `main`, active (section 7).

### 1.7 First deploy from the owner's machine (done, before the first pipeline)
The first staging deploy was run by the project owner with the same commands the pipeline uses (image tag `<sha>-local`; `gcloud run jobs deploy/execute` for `cpq-migrate-staging` (`0001 -> 0002`) and `cpq-seed-staging`; `gcloud run deploy cpq-staging`). Docker was not running on that machine, so the image was built with **Cloud Build** from the same `Dockerfile`. That needed these extra grants for the default compute service account `160000359021-compute@developer.gserviceaccount.com`; CI does not use them:
- `artifactregistry.writer` on repo `cpq`
- project `roles/logging.logWriter`
- `roles/storage.objectViewer` on bucket `gs://cpq-project-515816_cloudbuild` (created in `us-east4` for the build source)

They are also the grants the Cloud Build fallback needs if Docker-in-Docker does not work on the shared runners.

**Done on 2026-11-27, after the first pipeline proved DinD:** these commands removed all the grants above, the legacy Cloud Build role, the bucket and the `cloudbuild` API. To restore the fallback, re-grant the three roles above and re-enable `cloudbuild.googleapis.com`.
```bash
P=cpq-project-515816; CN=160000359021-compute@developer.gserviceaccount.com
gcloud artifacts repositories remove-iam-policy-binding cpq --location=us-east4 --member=serviceAccount:$CN --role=roles/artifactregistry.writer --project $P
gcloud projects remove-iam-policy-binding $P --member=serviceAccount:$CN --role=roles/logging.logWriter --condition=None
gcloud storage buckets remove-iam-policy-binding gs://${P}_cloudbuild --member=serviceAccount:$CN --role=roles/storage.objectViewer
# legacy Cloud Build service account: its builds.builder role (check first with: gcloud projects get-iam-policy $P)
gcloud projects remove-iam-policy-binding $P --member=serviceAccount:160000359021@cloudbuild.gserviceaccount.com --role=roles/cloudbuild.builds.builder --condition=None
gcloud storage rm -r gs://${P}_cloudbuild
gcloud services disable cloudbuild.googleapis.com --project $P
```

## 2. Disable the Data API (human, once, after the first green deploy)
1. **Before** disabling, run the anon `curl` (Git Bash; `<ref>` = project ref, `<ANON_KEY>` = Project Settings > API key) for `products`, `categories`, `alembic_version`, and paste the output on the Jira ticket. Expected: HTTP **401**, body code **`42501`**.
   ```bash
   curl -s -w "\nHTTP %{http_code}\n" "https://<ref>.supabase.co/rest/v1/products?select=*&limit=3" -H "apikey: <ANON_KEY>"
   curl -s -w "\nHTTP %{http_code}\n" -X POST "https://<ref>.supabase.co/rest/v1/products" \
     -H "apikey: <ANON_KEY>" -H "Content-Type: application/json" -H "Prefer: return=representation" \
     -d '{"sku":"HACK-1","name":"x","category_id":1,"created_at":"2026-01-01T00:00:00","updated_at":"2026-01-01T00:00:00"}'
   ```
2. Supabase Dashboard > Project Settings > **Data API** (older UIs: Settings > API) > turn off "Enable Data API" > Save. (Menu path **not yet verified**.)
3. Run the `curl` again. Expect a non-2xx status with no row data and no `42501`. Measured on 2026-11-27: `HTTP 503`, `{"code":"PGRST002",...,"message":"Could not query the database for the schema cache. Retrying."}`. Paste the status and body into the Jira ticket and into slice 011, QA step A11.
4. Same for `categories` (note: no `updated_at`, that column does not exist):
   ```bash
   curl -s -w "
HTTP %{http_code}
" -X POST "https://<ref>.supabase.co/rest/v1/categories"      -H "apikey: <ANON_KEY>" -H "Content-Type: application/json" -H "Prefer: return=representation"      -d '{"name":"HACK-ANON","created_at":"2026-01-01T00:00:00"}'
   ```
5. Check the app still works: `curl $STAGING_URL/api/health` returns 200 (the app uses the pooler, not the Data API).

Evidence collected at build time (Data API still enabled): HTTP 401 / `42501` for `GET` on `products`, `categories`, `alembic_version`; HTTP 401 for `POST` on `products` and `categories`; no HACK row exists.

## 3. Deploying
Push or merge to `main`; every job of workflow **CI** must be green. Then `GET <staging>/api/health` shows `"version"` = the first 8 characters of the commit SHA. `release:staging` runs the steps in order and stops at the first failure: load the image built by `build:image` (workflow artifact, 1-day retention, deleted at the end of the job), push it to Artifact Registry, run migrations (Cloud Run job `cpq-migrate-staging`, `alembic upgrade head`, `--max-retries 0`, `--execute-now --wait`), deploy `cpq-staging` only if they succeeded, then the health smoke check. The log marks each step `== push`, `== migrate`, `== deploy`, `== smoke`. Cloud Run revisions can be rolled back by hand if needed.

**Docs-only changes don't deploy.** A push whose changes are all outside `backend/`, `frontend/`, `Dockerfile`, `.dockerignore` and `.github/workflows/ci.yml` creates no `CI` run (the `on.push.paths` filter). Examples: `docs/`, `README.md`, `CLAUDE.md`, `.claude/`, `spikes/`, the other two workflow files. `keepalive` runs on its schedule and manually; reseed is manual. A push that changes `.github/workflows/ci.yml` runs all three test/build jobs.

**Branches:** CI runs on every branch push (not on `pull_request`). The `changes` job compares the branch with `origin/main` (merge base) and only the affected jobs run. A pull request shows the checks of the push run on its head commit. GitHub applies the `paths` filter on a branch's first push to the commits pushed, not to the diff against `main`; `changes` then decides what runs.

**Free-plan limits:** no Environments, no branch protection or required checks. Anyone with write access can push to `main` and that deploys. A red check does not block a merge; the gate is `needs:` inside the run.


**Edge cases (slice 012 review):**
- On a `main` run where a test fails but `build:image` succeeds, `release:staging` is skipped, so the image artifact stays until its 1-day retention ends.
- A cancelled job is only replaced when the newer run starts the same job. If the newer push doesn't touch that side, the older run's job finishes.
- `release:staging` and `staging reseed` share the `staging` concurrency group. If a reseed is queued while one release runs and another is pending, the pending release is dropped: re-run that `CI` run (Actions › the run › "Re-run all jobs").
- Every job has `timeout-minutes` (30; keepalive 5), so a hung `--wait` can't hold the `staging` group for hours.

## 4. The postgres tests must not be skipped
`test:backend` (job `test-backend`) sets `CPQ_REQUIRE_PG_TESTS=1` and `CPQ_TEST_POSTGRES_URL` (database `cpq_test`, `postgres:17` service container). If the URL is missing, the postgres-marked tests fail with `CPQ_REQUIRE_PG_TESTS=1 but CPQ_TEST_POSTGRES_URL is not set` instead of skipping.

## 5. Secrets hygiene
No DB URL, password or project ref in the repo, image, pipeline logs or `/api/health`. To rotate a password: add a new version to both secrets, then redeploy (`:latest` is read when an instance or job starts).

## 6. Seeding and reseeding (the recovery path)
`migrate` never seeds. Data changes through the app, the **staging reseed** workflow, or cpq-qa's CI, which executes `cpq-seed-staging` (without redeploying it) at the start of every QA test run (PLAY-89, provider `gitlab-cpq-qa` in 1.5).
- **Documented first-time run:** the first staging data was seeded once from the owner's machine (`cpq-seed-staging`, `python -m app.seed --reset`, log `Seeded (reset=True, empty=False).`). On a brand-new Supabase project, run the **staging reseed** workflow once after the first green deploy.
- **Later:** GitHub > Actions > **staging reseed** > Run workflow > branch `main` > Run workflow (`gh workflow run "staging reseed" --ref main -R masterbarragan/cpq-system`). It reads the image **currently deployed** on `cpq-staging`, deploys `cpq-seed-staging` with it and executes it, so it always matches staging. It runs only on `main` and shares the concurrency group `staging` with the release. Result: 7 categories, 10 products; running it twice gives the same state. It deletes the catalog data first.

## 7. Keep-alive and the paused-project restore
- Workflow `keepalive` (`.github/workflows/keepalive.yml`): `schedule: cron: '10 15 * * *'` (UTC, = 10:10 America/Bogota, which has no DST; daily since 2026-12-01, owner's choice, after the 11:00 */5 run that day was dropped) plus `workflow_dispatch`. One job calls `$STAGING_URL/api/health` (`curl -fsS --retry 3 --retry-delay 20`), which runs `SELECT 1` through the pooler. No checkout, no GCP auth. Longest gap about 1 day, below the free tier's roughly 7-day inactivity pause (**unverified**: whether pooler traffic counts as activity, the exact rule, the paused-state response).
- **GitHub limitations:** cron is UTC only; scheduled runs can start late or be dropped under load; GitHub disables scheduled workflows after 60 days without repository activity (documented for public repos, treated as possible for this private repo; see the slice 012 build notes). **Re-enable:** Actions > keepalive > "Enable workflow". Fallback: the Supabase restore below.
- The GitLab schedule `staging keep-alive` (`0 6 */5 * *`, America/Bogota) keeps running until slice 013; two keep-alives in parallel are harmless.
- **If the project is paused:** Supabase Dashboard > the project > **Restore project**, wait a few minutes. `/api/health` returns 200 again with no redeploy (the app uses `NullPool`). While paused, `/api/health` returns 503.

## 8. Backup and restore (manual)
Use a **`pg_dump` 17** client (`postgresql-client-17`) through the **session pooler**:
```bash
pg_dump --format=custom --no-owner --no-privileges "$MIGRATION_DATABASE_URL" -f cpq-$(date +%F).dump
pg_restore --no-owner --no-privileges --dbname "$MIGRATION_DATABASE_URL" cpq-<date>.dump
```
(**Not yet run**; unverified.) Export `MIGRATION_DATABASE_URL` from Secret Manager yourself; do not paste it into chat or files.

## 9. "Verify during build": status
Slice 011 items below were verified on the GitLab pipeline (retired in 013). Slice 012 items are in `docs/slices/012-move-repo-and-ci-to-github.md`, section "Build notes".

| Item | Status |
|---|---|
| `sts` and `cloudresourcemanager` APIs | **Verified**: enabled, needed for WIF |
| WIF pool/provider/binding commands, attribute names | **Verified**: all commands ran; provider `ACTIVE`; `create-cred-config` runs and produces a config for the provider |
| `aud` matches the provider's allowed audience | **Verified** by the first `main` pipeline (#3124204929, `ef8e3d2`, all green, 2026-11-27): the token exchange works with the default audience `https://iam.googleapis.com/<provider>` |
| `deploy:staging` smoke check (health reports the commit SHA) | **Verified** by the first `main` pipeline (#3124204929, `ef8e3d2`, all green, 2026-11-27): health reports `ef8e3d2d`; `CI_COMMIT_SHORT_SHA` is 8 characters on GitLab |
| apt `skopeo` in `google/cloud-sdk:594.0.0-slim` reads Docker 27 `docker save` archives | **Verified** by the first `main` pipeline (#3124204929, `ef8e3d2`, all green, 2026-11-27) |
| Deployer roles (`run.admin`, `serviceAccountUser` x2, `artifactregistry.writer`) | **Verified** by the first `main` pipeline (#3124204929, `ef8e3d2`, all green, 2026-11-27) |
| Runtime and migrator secret-level access | **Verified**: jobs and service ran with only those bindings |
| Cloud Run service, jobs, `0001 -> 0002`, seed, https redirect, JSON 404, no-cache | **Verified** on the live deploy |
| Anon 401 / `42501` with Data API on | **Verified** (GET on the 3 tables; POST on products and categories) |
| Data API off response (A11) and menu path | **Verified** 2026-11-27: the human disabled the Data API; the anon `curl` returns `HTTP 503` with code `PGRST002` ("Could not query the database for the schema cache"), no row data and no `42501` |
| Docker-in-Docker on gitlab.com shared runners | **Verified** by the first `main` pipeline (#3124204929, `ef8e3d2`, all green, 2026-11-27). The Cloud Build fallback was removed (see 1.7) |
| `push:image` via `skopeo` + Artifact Registry access token | **Verified** by the first `main` pipeline (#3124204929, `ef8e3d2`, all green, 2026-11-27) |
| Free-tier pause rules, paused response, restore window | **Open** (first pause cycle) |
| `pg_dump` 17 / `pg_restore` | **Open** |
| Special-character password against the live pooler | **Open** (the staging password is alphanumeric) |
