---
id: 011
type: story
epic: Online deployment
title: Deploy the catalog to staging via GitLab CI
status: committed
approved_on: 2026-11-27
jira: PLAY-64
jira_epic: PLAY-60
depends_on: [009, 010]
---

> Historical: CI/CD moved to GitHub Actions in slice 012 (`docs/slices/012-move-repo-and-ci-to-github.md`). GitLab links below are kept as the record.

## User story
As a **catalog manager (and QA / the team)**, I want every green merge to `main` to deploy the CPQ catalog automatically to a staging URL backed by Supabase Postgres, so that I can review and test the app online without running it on my machine, and recover staging data with one click when it gets messed up.

This slice adds no business feature. It takes the single container from slice 010 and ships it:
- **CI/CD:** `.gitlab-ci.yml` (test with a `postgres:17` service → build → push → migrate → deploy), a manual `staging:reseed` job, a scheduled keep-alive
- **Infra wiring:** Workload Identity Federation (no JSON keys), Secret Manager, Cloud Run service `cpq-staging` and jobs `cpq-migrate-staging` / `cpq-seed-staging` in **GCP `us-east4`**, Supabase in **AWS `us-east-2` (Ohio)**
- **DB:** migrations applied to Supabase by the migrate job; the Data API disabled; RLS on every `public` table
- **API / UI:** the existing app at the staging URL; Swagger UI `/docs` stays public
- **Docs:** `docs/deploy/staging.md`, the README staging URL

Values come from spike 009 (`docs/spikes/009-cloud-run-supabase.md`, measured 2026-11-25). Anything 009 labels UNVERIFIED is marked **verify during build** here and must be confirmed (or corrected in this file) on the first real run.

## Preconditions (human, before `/build 011`)
1. **GitLab project:** the local repo (no git remote yet) is pushed to **https://gitlab.com/masterbarragan/cpq-system** (gitlab.com, namespace `masterbarragan`, project `cpq-system`), with `main` as a protected branch.
2. **Slice 010 is committed** (the image, Postgres support, RLS migration and tests exist).
3. **Spike 009 section 8 setup is done**, with `<region>` = `us-east4`:
   - 8.1 Supabase project in **East US (Ohio) = AWS us-east-2**, Free plan, generated **alphanumeric** DB password. The project from the spike can be reused (it is in us-east-2; it is at revision `0001`, so the first migrate applies `0002`). **Do not disable the Data API yet**: that happens after the first deploy (AC9).
   - 8.2 GCP project with billing and the APIs enabled (`sts` and `cloudresourcemanager` are **verify during build**)
   - 8.3 Artifact Registry repo `cpq` in `us-east4`
   - 8.4 service accounts `cpq-ci-deployer`, `cpq-runtime`, `cpq-migrator`, secrets `cpq-staging-database-url` and `cpq-staging-migration-database-url`, bindings (AC3, AC4)
   - 8.5 WIF pool `cpq-gitlab` + provider `gitlab` with the attribute condition below (**verify during build**)
   - 8.6 GitLab CI/CD variables (AC1)
4. **GitLab runners can run Docker-in-Docker** for the image build (gitlab.com shared runners: **verify during build**). If not, the fallback is Cloud Build (`gcloud builds submit`), which needs the `cloudbuild` API and the extra IAM grants listed in 009 section "Prototype and cleanup"; record the switch in this file.

## Acceptance criteria

### Pipeline
- **AC1 (pipeline on `main`):** Given a push to `main` of https://gitlab.com/masterbarragan/cpq-system, Then the pipeline runs these stages in order and every job is green:
  1. `test`:
     - `test:backend`: `uv run ruff check .`, `uv run ruff format --check .`, `uv run pytest` with a **`postgres:17`** service container, `CPQ_TEST_POSTGRES_URL` pointing at it, and **`CPQ_REQUIRE_PG_TESTS=1`**
     - `test:frontend`: `npm ci`, `npm run test` (incl. `vitest-axe`), `npm run lint`, `npm run typecheck`
  2. `build`: `docker build --build-arg CPQ_VERSION=$CI_COMMIT_SHORT_SHA` (the 010 Dockerfile)
  3. `push`: the image from `build` (not a rebuild) to `us-east4-docker.pkg.dev/$GCP_PROJECT_ID/cpq/cpq:$CI_COMMIT_SHORT_SHA`
  4. `migrate`: `gcloud run jobs deploy cpq-migrate-staging` on the new image (command `alembic upgrade head`), then `gcloud run jobs execute cpq-migrate-staging --region us-east4 --wait`
  5. `deploy`: `gcloud run deploy cpq-staging` on the new image

  After that, `GET <staging>/api/health` returns `"version"` = that commit's short SHA.
  - **`CPQ_REQUIRE_PG_TESTS=1`** (new in this slice, in `backend/tests/conftest.py`): when it is set and `CPQ_TEST_POSTGRES_URL` is not, every `postgres`-marked test **fails** with `CPQ_REQUIRE_PG_TESTS=1 but CPQ_TEST_POSTGRES_URL is not set` instead of being skipped. So the CI log must show the Postgres tests **passed**, never skipped.
  - CI variables (Settings › CI/CD › Variables, Protected, none secret): `GCP_PROJECT_ID`, `GCP_REGION` = `us-east4`, `GCP_WIF_PROVIDER` = `projects/<project-number>/locations/global/workloadIdentityPools/cpq-gitlab/providers/gitlab`, `GCP_CI_SA` = `cpq-ci-deployer@<project-id>.iam.gserviceaccount.com`, `AR_REPO` = `cpq`, `STAGING_URL`.
  - _Coverage: API A1 · SQL S1 · UI U1 · Pipeline P1, P2, P3_
- **AC2 (gating, rules, concurrency):**
  - Given any `test` job fails, Then `build`, `push`, `migrate` and `deploy` don't run, and staging's `/api/health` `version` is unchanged.
  - Given `migrate` fails, Then `deploy` doesn't run (`deploy` `needs: [migrate]`; the job has `--max-retries 0`).
  - Branches other than `main` and merge requests run `test` + `build` only, never `push` / `migrate` / `deploy` / `staging:reseed`.
  - Scheduled pipelines run **only** `keepalive` (every other job has `rules: - if: $CI_PIPELINE_SOURCE == "schedule"` → `when: never`).
  - `migrate`, `deploy` and `staging:reseed` use `resource_group: staging`, so two pipelines never touch staging at the same time.
  - _Coverage: API A2 (version unchanged) · SQL S2 (`alembic_version` unchanged) · UI: n/a (no screen changes when nothing deploys) · Pipeline P4, P5, P6_

### GCP wiring
- **AC3 (keyless auth, least privilege):**
  - CI authenticates to GCP only through **Workload Identity Federation** with GitLab `id_tokens` (`GCP_ID_TOKEN`, `aud` = `https://iam.googleapis.com/projects/<project-number>/locations/global/workloadIdentityPools/cpq-gitlab/providers/gitlab`), `gcloud iam workload-identity-pools create-cred-config` and `gcloud auth login --cred-file`. There is no service-account JSON key in GitLab variables, the repo or the image.
  - Provider attribute condition: `assertion.project_path == "masterbarragan/cpq-system" && assertion.ref == "main" && assertion.ref_type == "branch"`. The `roles/iam.workloadIdentityUser` binding on `cpq-ci-deployer` is for `principalSet://iam.googleapis.com/projects/<project-number>/locations/global/workloadIdentityPools/cpq-gitlab/attribute.project_path/masterbarragan/cpq-system`. **Verify during build:** the WIF commands, the `aud` value and the attribute names were not run in spike 009; the first `main` pipeline is their test.
  - Roles:
    - `cpq-ci-deployer`: `roles/iam.serviceAccountUser` on **both** `cpq-runtime` **and** `cpq-migrator` (it deploys jobs that run as `cpq-migrator`), plus `roles/artifactregistry.writer` on repo `cpq` and project `roles/run.admin` (needed to set `allUsers` as invoker). **Verify during build:** this deployer role set was not exercised in 009 (the spike ran as project owner).
    - `cpq-runtime`: only `roles/secretmanager.secretAccessor` on `cpq-staging-database-url`, bound **at secret level**; no project-level role (verified in 009).
    - `cpq-migrator`: `secretAccessor` on **both** secrets, at secret level (migration secret verified in 009; the reseed job uses `cpq-staging-database-url`).
  - A pipeline for a non-`main` ref cannot obtain GCP credentials (the attribute condition rejects it).
  - _Coverage: API: n/a (no app endpoint involved) · SQL: n/a · UI: n/a · Pipeline P7, P8, P9_
- **AC4 (secrets):**
  - `DATABASE_URL` and `MIGRATION_DATABASE_URL` exist only in Secret Manager (`cpq-staging-database-url`, `cpq-staging-migration-database-url`) and are mounted as secret env references:
    - service `cpq-staging`: `DATABASE_URL` only
    - job `cpq-migrate-staging`: `MIGRATION_DATABASE_URL` only
    - job `cpq-seed-staging`: `DATABASE_URL` only
  - Secret values (from 009 section 1; the Supabase copy button omits `?sslmode=require`, add it by hand):
    - `DATABASE_URL` = `postgresql://postgres.<project-ref>:<password-urlencoded>@aws-0-us-east-2.pooler.supabase.com:6543/postgres?sslmode=require` (transaction pooler)
    - `MIGRATION_DATABASE_URL` = same host, user and DB, port **5432** (session pooler)
  - With the recommended alphanumeric password no encoding is needed. A special-character password against the live pooler is **verify during build** (only the offline round-trip was measured in 009; 010 covers it on local Postgres).
  - `CPQ_REQUIRE_DATABASE_URL=1` is set on the service and both jobs.
  - No DB URL, password or project ref appears in the image (env, history), in pipeline logs, in the repo, or in any `/api/health` body.
  - _Coverage: API A3 (health body has no secret) · SQL: n/a (no DB state involved) · UI: n/a · Pipeline P9, P10, P11_
- **AC5 (service settings):** Cloud Run service `cpq-staging` in **`us-east4`**:
  - public: `allUsers` has `roles/run.invoker` (`--allow-unauthenticated`); no login (human decision); `/docs` and `/openapi.json` stay public
  - `max-instances = 2` (safe against the pooler cap of about 200 clients: 216 of 250 simultaneous connections got through in 009, the rest failed with `EMAXCONN`; 2 instances hold at most about 80-160)
  - runs as `cpq-runtime@<project-id>.iam.gserviceaccount.com`; the container listens on `$PORT` and runs uvicorn with proxy headers (010 AC11), so redirects use `https://`
  - Artifact Registry repo, service and both jobs are all in `us-east4`
  - _Coverage: API A4, A5 · SQL: n/a · UI U4 · Pipeline P12_

### Staging online
- **AC6 (schema on Supabase):** Given a green `main` pipeline, Then on the staging Supabase DB:
  - `alembic_version.version_num` = the repo head (`0002` today)
  - every table in `public` (`alembic_version`, `categories`, `products`) has `relrowsecurity = true` (from 010's explicit migration; Supabase's `ensure_rls` trigger also does it on this project)
  - `ux_categories_name_ci` is `CREATE UNIQUE INDEX ux_categories_name_ci ON public.categories USING btree (lower((name)::text))`
  - no `real` / `double precision` column in `public`
  - **no automatic seeding:** `migrate` never runs the seed. Data only changes by the app, or by `staging:reseed` (AC10)
  - _Coverage: API A6 · SQL S1, S3, S4, S5 · UI U1 · Pipeline P13_
- **AC7 (API online):** On `<staging>`:
  - `GET /api/health` → `200 {"status":"ok","db":"postgresql","version":"<short SHA>"}`. A first request after scale-to-zero may take about 1.5 s (1.45 s measured in 009); no tighter latency limit. While the Supabase project is paused it returns `503 {"status":"error",...}` (**verify during build**: paused behaviour is UNVERIFIED).
  - `GET /api/products` → `200`, `total` = 10 after a reseed; unknown `/api` routes → `404 {"detail":"Not Found"}` JSON even with `Accept: text/html`; SPA paths → `index.html` with `Cache-Control: no-cache`; `/assets/*` → `Cache-Control: public, max-age=31536000, immutable` (010 AC8/AC9 contracts, now online)
  - `GET /api/products/` with no extra header → `307`, `Location` starts with `https://` (Cloud Run TLS proxy + uvicorn proxy headers)
  - _Coverage: API A1, A4, A5, A6, A7, A8, A9 · SQL S6 · UI U1, U2_
- **AC8 (UI online):** Given staging is reseeded:
  - `<staging>/` redirects to `/catalog`: H1 "Catalog", "10 products", rows `CAB-CAT6A-50` … `UPS-3KVA-RM`, `SRV-EDGE-02` and `UPS-3KVA-RM` "Inactive"
  - `/price-books`, `/pricing`, `/catalog` load on direct open and on F5 (step pill `aria-current="step"`), no 404, no blank screen
  - light preference + no stored `cpq.theme` + "Slow 4G": first frame light; Manrope and DM Mono from `<staging>/assets/*.woff2`; no third-party font host; console has no 404, CSP or mixed-content error
  - axe DevTools: 0 violations on `/catalog` (dark/compact)
  - _Coverage: API A6 (data behind the table) · SQL S6 · UI U1, U2, U3, U5_

### Safeguards and operations
- **AC9 (anon access blocked: Data API off + RLS):** decided option (iii), both layers.
  - **Build-time evidence (human, once, after the first green deploy and before disabling the Data API):** with the Data API still enabled, the 009 `curl` with the anon/publishable key (`apikey` header only) returns **HTTP 401** with body code **`42501`**, message `permission denied for table <t>`, for `GET` on `products`, `categories`, `alembic_version` and for `POST` on `products` and `categories` (measured in 009). The output is pasted into the Jira ticket.
  - **Then the human disables the Data API:** Supabase Dashboard › project › Project Settings › **Data API** (older UIs: Settings › API) › turn off "Enable Data API" › Save (**verify during build**: the menu path is UNVERIFIED).
  - **From then on (what QA checks):** the same `curl` returns a non-2xx status whose body contains **no row data and no `42501`** (no PostgREST behind it). The exact status and body are **verify during build**: they were not measurable in 009; paste them into this file's QA step A11 and the Jira ticket at build time.
  - No anon request ever writes a row (`HACK-1` count is 0).
  - The app is unaffected (it uses the pooler, not the Data API): `/api/health` → 200 and `/api/products` → `total: 10` after the Data API is off. The app role `postgres.<project-ref>` owns the tables and has `rolbypassrls = true` (verified in 009).
  - _Coverage: API A10, A11, A12 · SQL S7, S8 · UI U1 (app still works after the switch) · Pipeline P14 (dashboard toggle)_
- **AC10 (manual reseed, the recovery path):**
  - A GitLab job `staging:reseed`, `main` only, `when: manual`, `resource_group: staging`, deploys Cloud Run job `cpq-seed-staging` (runs as `cpq-migrator`, `DATABASE_URL` secret, `CPQ_REQUIRE_DATABASE_URL=1`) on the image of that pipeline (`needs: [migrate:staging]`; run it from the **latest** `main` pipeline only) with command `python -m app.seed --reset`, then runs `gcloud run jobs execute cpq-seed-staging --region us-east4 --wait`.
  - Afterwards: 7 categories, 10 products with 002's ids, SKUs and flags; `categories_id_seq` = `7|t`, `products_id_seq` = `10|t` (010 AC6); no orphans, no duplicates; running it twice gives the same state.
  - It is the **only** way staging data is seeded, besides the one **documented first-time run** (`docs/deploy/staging.md`: run `staging:reseed` once after the first green deploy).
  - _Coverage: API A6, A13 · SQL S6, S9, S10 · UI U6 · Pipeline P15_
- **AC11 (keep-alive against the free-tier pause):**
  - A GitLab pipeline schedule (Build › Pipeline schedules) "staging keep-alive", cron `0 6 */5 * *` (timezone `America/Bogota`), target branch `main`, active.
  - The job `keepalive` (image `curlimages/curl:8.11.1`, `rules: - if: $CI_PIPELINE_SOURCE == "schedule"`) runs `curl -fsS --retry 3 --retry-delay 20 "$STAGING_URL/api/health"`; `/api/health` runs `SELECT 1` through the pooler. `*/5` restarts each month, so the longest gap is about 5 days (26th → 1st of a 30-day month), below the 7-day pause rule.
  - **Verify during build / first pause cycle:** the free-tier rule (paused after about 7 days of inactivity), whether pooler traffic counts as activity, the paused-state response and the restore window (about 90 days) are UNVERIFIED in 009. `docs/deploy/staging.md` keeps the manual restore as the fallback.
  - _Coverage: API A1 (the endpoint the job calls) · SQL: n/a · UI: n/a · Pipeline P16, P17_
- **AC12 (docs + README):**
  - `docs/deploy/staging.md` contains:
    - the one-time setup checklist (spike 009 section 8, with `us-east4` / `us-east-2`, `masterbarragan/cpq-system`, the corrected SA roles, and the **verify during build** notes resolved or still flagged)
    - when to disable the Data API (after the first deploy) and the QA `curl`
    - the documented first-time `staging:reseed` run, and how to run `staging:reseed` later
    - backup: `pg_dump --format=custom --no-owner --no-privileges "$MIGRATION_DATABASE_URL" -f cpq-<date>.dump` and `pg_restore --no-owner --no-privileges --dbname "$MIGRATION_DATABASE_URL" cpq-<date>.dump`, with a **`pg_dump` 17** client (`postgresql-client-17`), through the session pooler (**verify during build**: not run in 009)
    - paused-project restore: Dashboard › project › Restore project, a few minutes, `/api/health` returns 200 again without a redeploy (`NullPool`); plus the keep-alive schedule
    - the warning that the staging URL is **team-only** (no auth, writable by anyone with the URL), and that `staging:reseed` is the recovery path
  - `README.md` has a "Staging" section with the staging URL and the same team-only note.
  - _Coverage: API: n/a · SQL: n/a · UI: n/a · Pipeline P18_

## Build notes: "verify during build" results (2026-11-27)
Verified on the real GCP project and Supabase (first deploy run from the owner's machine; see `docs/deploy/staging.md`):
- `sts` and `cloudresourcemanager` APIs were missing and are now enabled; they are needed.
- WIF commands, attribute names and the attribute condition all work as written; provider is `ACTIVE`, resource name `projects/160000359021/locations/global/workloadIdentityPools/cpq-gitlab/providers/gitlab`; default allowed audience is `https://iam.googleapis.com/<provider>`, which is what `id_tokens` `aud` uses. `create-cred-config` runs against it. A real token exchange still needs the first `main` pipeline.
- Deployer roles were granted exactly as AC3; exercising them needs the first pipeline.
- Migrate job ran `0001 -> 0002`; seed job ran `Seeded (reset=True, empty=False).`; service reachable; `/api/health` version, `total` 10, JSON 404, `no-cache`, `307` with `https://` Location all as specified.
- Anon `curl` (Data API on): 401 `42501` for GET on `products`, `categories`, `alembic_version`; 401 for POST on `products` and `categories`; no HACK rows.
- Correction: the spike's POST body for `categories` must not include `updated_at` (the column does not exist; PostgREST answers 400 `PGRST204` before the permission check). Use `{"name":"HACK-ANON","created_at":"2026-01-01T00:00:00"}`.
- Cloud Build fallback was used for the first image (Docker not running locally); the extra grants are listed in `docs/deploy/staging.md` 1.7.
- Design choice: `push:image` copies the `docker save` artifact to Artifact Registry with `skopeo` (login via stdin; no second Docker daemon, no rebuild); `deploy:staging` ends with a health smoke check on the commit SHA. Unverified until the first pipeline.
- The `CPQ_REQUIRE_PG_TESTS` switch fails postgres-marked tests in the setup phase (pytest reports them as errors, exit code non-zero, with the exact message), and is covered by `backend/tests/test_require_pg_switch.py`.

- **First `main` pipeline (#3124204929, `ef8e3d2`, 2026-11-27): all green.** Verified: DinD on gitlab.com shared runners, the WIF token exchange and the deployer roles, the `skopeo` push, the Postgres tests run (not skipped) with `CPQ_REQUIRE_PG_TESTS=1`, and the deploy smoke check (`version` = `ef8e3d2d`, since GitLab's `CI_COMMIT_SHORT_SHA` is 8 characters). The Cloud Build fallback grants, bucket and API were removed afterwards (`docs/deploy/staging.md` 1.7), so QA step P9 should show only `cpq-ci-deployer` as Artifact Registry writer.

- **Data API off (A11), 2026-11-27:** with the Data API disabled, the anon `curl` returns `HTTP 503`, body `{"code":"PGRST002","details":null,"hint":null,"message":"Could not query the database for the schema cache. Retrying."}` (measured 2026-11-27). PostgREST still answers but no longer exposes the schema: no row data, no `42501`.
- **Keep-alive schedule, 2026-11-27:** created by the human as `0 6 */5 * *`, `America/Bogota`, on `main`. That keeps the longest gap at about 5 days instead of the planned 4, which is still under the 7-day pause rule; the human chose to keep it. A manual run (pipeline #3124294728, source `schedule`) had only the `keepalive` job and was green (P16, P17).

Still open: pause rules, `pg_dump`/`pg_restore`, special-character password.

## Pricing examples
Not applicable: no pricing behaviour.

## Data model changes
None in this slice. The RLS migration, seed fix and engine settings are slice 010. This slice applies them to Supabase through the migrate job.

The only code change outside CI files: `backend/tests/conftest.py` gains the `CPQ_REQUIRE_PG_TESTS` switch (AC1).

## API contract
No new endpoints. Contracts are 010's, served at the staging URL:
```json
GET /api/health   200 {"status": "ok", "db": "postgresql", "version": "a1b2c3d"}
GET /api/health   503 {"status": "error", "db": "postgresql", "version": "a1b2c3d"}
GET /api/nope     404 {"detail": "Not Found"}
```

**Cloud Run resources** (all `us-east4`):

| Resource | Image | Runs as | Env / secrets | Command |
|---|---|---|---|---|
| service `cpq-staging` | `…/cpq/cpq:<sha>` | `cpq-runtime` | `DATABASE_URL` ← `cpq-staging-database-url:latest`, `CPQ_REQUIRE_DATABASE_URL=1` | image `CMD` (uvicorn) |
| job `cpq-migrate-staging` | same | `cpq-migrator` | `MIGRATION_DATABASE_URL` ← `cpq-staging-migration-database-url:latest`, `CPQ_REQUIRE_DATABASE_URL=1`, `--max-retries 0` | `alembic upgrade head` |
| job `cpq-seed-staging` | same | `cpq-migrator` | `DATABASE_URL` ← `cpq-staging-database-url:latest`, `CPQ_REQUIRE_DATABASE_URL=1`, `--max-retries 0` | `python -m app.seed --reset` |

Service flags: `--allow-unauthenticated --max-instances 2 --service-account cpq-runtime@<project-id>.iam.gserviceaccount.com`.

**`.gitlab-ci.yml` jobs:**

| Job | Stage | Runs on | Needs | Notes |
|---|---|---|---|---|
| `test:backend` | test | branches, MRs, `main` | | `python:3.12` + `services: postgres:17`; `CPQ_TEST_POSTGRES_URL`, `CPQ_REQUIRE_PG_TESTS=1` |
| `test:frontend` | test | branches, MRs, `main` | | `node` image |
| `build:image` | build | branches, MRs, `main` | both test jobs | Docker-in-Docker; `CPQ_VERSION=$CI_COMMIT_SHORT_SHA` |
| `push:image` | push | `main` | `build:image` | WIF auth |
| `migrate:staging` | migrate | `main` | `push:image` | `resource_group: staging` |
| `deploy:staging` | deploy | `main` | `migrate:staging` | `resource_group: staging` |
| `staging:reseed` | deploy | `main`, `when: manual` | `migrate:staging` | `resource_group: staging` |
| `keepalive` | (any) | schedules only | | all other jobs `never` on schedules |

## UI
No new screens and no frontend changes. The existing screens are served at the staging URL (AC8).

## QA test steps

**Setup**
- `$S` = the staging URL from `README.md` › Staging (form `https://cpq-staging-….run.app`). Swagger: `$S/docs`. Staging is **team-only**: don't share it.
- **Reseed before QA:** GitLab https://gitlab.com/masterbarragan/cpq-system › Build › Pipelines › latest `main` pipeline › job `staging:reseed` › Run (play button). Wait until green.
- **SQL:** Supabase Dashboard › project › SQL Editor (runs as the owner). `<ref>` = project ref, `<ANON_KEY>` = Project Settings › API › anon / publishable key (QA only).
- **API calls:** `curl.exe -i` in PowerShell; the anon `curl` (A10-A12) in Git Bash, copied from 009 section 4.
- **Consoles:** GitLab project above; GCP Console for `<project-id>` (Cloud Run, Secret Manager, IAM, Artifact Registry) in region `us-east4`.

### API
| # | AC | Request (method, URL, body) | Expected status | Expected response (key fields) |
|---|---|---|---|---|
| A1 | AC1, AC7, AC11 | `GET $S/api/health` | 200 | `{"status":"ok","db":"postgresql","version":"<short SHA of the latest green main pipeline>"}` |
| A2 | AC2 | `GET $S/api/health` after P4 (failing branch pipeline) | 200 | `version` unchanged from A1 |
| A3 | AC4 | `GET $S/api/health` and `GET $S/api/health-x` | 200 / 404 | neither body contains `pooler.supabase.com`, `postgres.`, `6543`, `5432` or any part of the project ref |
| A4 | AC5, AC7 | `GET $S/api/products/` (no redirect follow) | 307 | `Location` starts with `https://` and ends with `/api/products` |
| A5 | AC5 | `GET $S/docs` and `GET $S/openapi.json` (no auth header) | 200 / 200 | Swagger UI HTML; JSON with `"title":"CPQ API"` |
| A6 | AC6, AC7, AC8, AC10 | `GET $S/api/products` | 200 | `total` = 10; `items[0].sku` = `CAB-CAT6A-50`; `items[3].sku` = `SRV-EDGE-02`, `is_active:false`, `deactivated_at` not null; `items[9].sku` = `UPS-3KVA-RM` |
| A7 | AC7 | `GET $S/api/does-not-exist` with `-H "Accept: text/html"`; `GET $S/api` | 404 / 404 | `Content-Type: application/json`; `{"detail":"Not Found"}`; no `<div id="root">` |
| A8 | AC7 | `GET $S/price-books`; `GET $S/pricing`; `GET $S/` | 200 each | `text/html`; contains `<div id="root"></div>` and `cpq.theme`; `Cache-Control: no-cache` |
| A9 | AC7 | `GET $S/assets/<an index-*.js path from A8's body>`; `GET $S/assets/missing-abc123.js` | 200 / 404 | JS with `Cache-Control: public, max-age=31536000, immutable` / not `index.html` |
| A10 | AC9 | **Build-time evidence only** (human, before disabling the Data API): `curl -s -w "\nHTTP %{http_code}\n" "https://<ref>.supabase.co/rest/v1/products?select=*&limit=3" -H "apikey: <ANON_KEY>"`, same for `categories` and `alembic_version` | 401 | `{"code":"42501",…,"message":"permission denied for table products"}` (resp. `categories`, `alembic_version`). QA checks the pasted output exists on the Jira ticket |
| A11 | AC9 | Data API disabled (normal state): the A10 `curl` for `products`, `categories`, `alembic_version` | non-2xx: `HTTP 503`, body `{"code":"PGRST002","details":null,"hint":null,"message":"Could not query the database for the schema cache. Retrying."}` (measured 2026-11-27) | no row data, no `42501` in the body (PostgREST is off) |
| A12 | AC9 | `curl -s -w "\nHTTP %{http_code}\n" -X POST "https://<ref>.supabase.co/rest/v1/products" -H "apikey: <ANON_KEY>" -H "Content-Type: application/json" -H "Prefer: return=representation" -d '{"sku":"HACK-1","name":"x","category_id":1,"created_at":"2026-01-01T00:00:00","updated_at":"2026-01-01T00:00:00"}'` | non-2xx, never `201` (before disabling: `401` / `42501`) | no row created (check S7) |
| A13 | AC10 | `GET $S/api/products` after P15 (data changed, then `staging:reseed`) | 200 | `items[0].name` = `Cat6A Patch Cable, 50-pack`; `total` = 10 |

### Backend / SQL
Supabase SQL Editor on the staging project, after Setup unless stated.

| # | AC | After step | Query (exact SELECT) | Expected rows / values |
|---|---|---|---|---|
| S1 | AC1, AC6 | Setup | `SELECT version_num FROM alembic_version;` | exactly 1 row: `0002` (= `alembic heads` at the deployed commit) |
| S2 | AC2 | P4 | `SELECT version_num FROM alembic_version;` | unchanged from S1 |
| S3 | AC6 | Setup | `SELECT c.relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname;` | `alembic_version | true`, `categories | true`, `products | true`; no `false` row |
| S4 | AC6 | Setup | `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'categories' ORDER BY indexname;` | `categories_pkey | CREATE UNIQUE INDEX categories_pkey ON public.categories USING btree (id)`, `ux_categories_name_ci | CREATE UNIQUE INDEX ux_categories_name_ci ON public.categories USING btree (lower((name)::text))` |
| S5 | AC6 | Setup | `SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND data_type IN ('numeric','real','double precision');` | 0 rows |
| S6 | AC7, AC8, AC10 | Setup | `SELECT (SELECT COUNT(*) FROM categories), (SELECT COUNT(*) FROM products), (SELECT COUNT(DISTINCT sku) FROM products), (SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL);` | `7 | 10 | 10 | 0` |
| S7 | AC9 | A12 | `SELECT COUNT(*) FROM products WHERE sku ILIKE '%HACK%';` and `SELECT COUNT(*) FROM categories WHERE name ILIKE '%HACK%';` | `0` and `0` |
| S8 | AC9 | Setup | `SELECT rolname, rolbypassrls FROM pg_roles WHERE rolname = current_user;` and `SELECT tableowner FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;` | the owner role with `rolbypassrls = true`; all three tables owned by it |
| S9 | AC10 | Setup | `SELECT 'products', last_value, is_called FROM products_id_seq UNION ALL SELECT 'categories', last_value, is_called FROM categories_id_seq;` | `products | 10 | true`, `categories | 7 | true` |
| S10 | AC10 | P15 (run `staging:reseed` twice) | `SELECT sku, is_active FROM products WHERE is_active = false ORDER BY sku;` then repeat S6 and S9 | `SRV-EDGE-02 | false`, `UPS-3KVA-RM | false`; S6 and S9 unchanged |

### UI
| # | AC | Steps (click-by-click, exact URL) | Expected on screen |
|---|---|---|---|
| U1 | AC1, AC6, AC8, AC9 | Open `$S/` (also after the Data API is disabled) | URL becomes `/catalog`; H1 "Catalog"; "10 products"; row 1 `CAB-CAT6A-50`, row 10 `UPS-3KVA-RM`; `SRV-EDGE-02` and `UPS-3KVA-RM` "Inactive", the other 8 "Active" |
| U2 | AC7, AC8 | Type `$S/price-books` in a new tab, Enter, then F5; repeat for `/pricing` and `/catalog` | app loads each time; H1 "Price books" / "Pricing" / "Catalog"; current step pill has `aria-current="step"`; no 404 page |
| U3 | AC8 | DevTools: clear site data; Rendering › `prefers-color-scheme: light`; Network › "Slow 4G"; Performance › record and reload `$S/catalog` | first painted frame light; chip "Light"; fonts `manrope-*.woff2` / `dm-mono-*.woff2` from `$S/assets/`; no `fonts.googleapis.com` / `fonts.gstatic.com`; console: no 404, CSP or mixed-content error. Reset emulation afterwards |
| U4 | AC5 | Open `$S/docs` in a private window (not signed in to Google) › `GET /api/products` › Try it out › Execute | page loads without any login; response 200, `total: 10` |
| U5 | AC8 | axe DevTools on `$S/catalog` (dark/compact) | 0 violations |
| U6 | AC10 | After P15, reload `$S/catalog` | row 1 name "Cat6A Patch Cable, 50-pack" again; "10 products" |

### Pipeline / infra (GitLab + GCP + Supabase consoles)
For the CI and infrastructure ACs, which have no app screen.

| # | AC | Steps | Expected |
|---|---|---|---|
| P1 | AC1 | GitLab › Build › Pipelines › latest `main` pipeline | stages `test` → `build` → `push` → `migrate` → `deploy` all green; `staging:reseed` shown as manual |
| P2 | AC1 | Open `test:backend` log | `postgres:17` service started; ruff check + format pass; pytest summary shows the `postgres`-marked tests **passed**, 0 skipped; `test:frontend` log shows Vitest, lint, typecheck pass |
| P3 | AC1 | Locally, from `backend/`: `$env:CPQ_REQUIRE_PG_TESTS="1" ; uv run pytest -m postgres ; Remove-Item Env:CPQ_REQUIRE_PG_TESTS` (no `CPQ_TEST_POSTGRES_URL`) | tests **fail** (not skipped) with `CPQ_REQUIRE_PG_TESTS=1 but CPQ_TEST_POSTGRES_URL is not set` |
| P4 | AC2 | Push branch `qa/failing-test` with one deliberately failing pytest assertion (don't merge) | `test:backend` failed; `build:image` skipped; no `push`/`migrate`/`deploy`/`staging:reseed` jobs exist; A2 and S2 unchanged. Delete the branch afterwards |
| P5 | AC2 | Open a merge request from a passing branch | pipeline has only `test:*` and `build:image` |
| P6 | AC2 | Open `.gitlab-ci.yml` and the P1 pipeline graph (Needs view) | `deploy:staging` needs `migrate:staging`, `migrate:staging` needs `push:image`, `push:image` needs `build:image`, `build:image` needs both test jobs; `migrate:staging`, `deploy:staging`, `staging:reseed` have `resource_group: staging`; migrate job has `--max-retries 0`; every job except `keepalive` is `never` on `schedule` |
| P7 | AC3 | `push:image` log | auth via `gcloud auth login --cred-file` from the GitLab ID token; no `GOOGLE_APPLICATION_CREDENTIALS` JSON key; push to `us-east4-docker.pkg.dev/<project-id>/cpq/cpq:<sha>` succeeded |
| P8 | AC3 | GCP › IAM › Workload Identity Federation › `cpq-gitlab` › provider `gitlab` | issuer `https://gitlab.com`; condition `assertion.project_path == "masterbarragan/cpq-system" && assertion.ref == "main" && assertion.ref_type == "branch"`; `cpq-ci-deployer` has `Workload Identity User` for `…/attribute.project_path/masterbarragan/cpq-system` |
| P9 | AC3, AC4 | GCP › IAM: project policy; Service accounts › `cpq-runtime` and `cpq-migrator` › Permissions; Secret Manager › each secret › Permissions; Artifact Registry › `cpq` › Permissions | `cpq-ci-deployer`: `Service Account User` on both `cpq-runtime` and `cpq-migrator`, `Artifact Registry Writer` on `cpq`, project `Cloud Run Admin`. `cpq-runtime`: `Secret Manager Secret Accessor` on `cpq-staging-database-url` only, no project role. `cpq-migrator`: accessor on both secrets, no project role. No SA has a user-managed key. Until the first pipeline proves DinD, expect extra members from the Cloud Build fallback (default compute SA: `artifactregistry.writer` on `cpq`, `logging.logWriter`, bucket `objectViewer`; see staging.md 1.7) |
| P10 | AC4 | GitLab › Settings › CI/CD › Variables; search the repo for `private_key`, `pooler.supabase.com`, `postgresql://postgres.` | only the 6 AC1 variables, none with a DB URL or key; no hits in the repo except placeholders in docs |
| P11 | AC4 | Cloud Run › `cpq-staging` › latest revision › Variables & Secrets; same for jobs `cpq-migrate-staging`, `cpq-seed-staging`; `docker pull` the deployed image and `docker image inspect` + `docker history --no-trunc` | service: `DATABASE_URL` as a Secret Manager reference, `CPQ_REQUIRE_DATABASE_URL=1`, no `MIGRATION_DATABASE_URL`. Migrate job: only `MIGRATION_DATABASE_URL` (secret ref). Seed job: only `DATABASE_URL` (secret ref). Image env/history: no DB URL. Pipeline logs (P1 jobs): no DB URL or password |
| P12 | AC5 | Cloud Run › `cpq-staging` › Security; Revisions › Container / Autoscaling | region `us-east4`; `allUsers` has `Cloud Run Invoker`; max instances `2`; service account `cpq-runtime@…`; jobs and AR repo also in `us-east4` |
| P13 | AC6 | `migrate:staging` log and Cloud Run › Jobs › `cpq-migrate-staging` › latest execution logs | `Running upgrade 0001 -> 0002` (first run) or no-op; exit 0; no seed step anywhere in the job |
| P14 | AC9 | Supabase Dashboard › Project Settings › Data API | "Enable Data API" is off. Screenshot on the Jira ticket |
| P15 | AC10 | In SQL Editor run `UPDATE products SET name = 'X' WHERE id = 1;`, then run `staging:reseed` twice (P1 pipeline › play) | both runs green; job log ends `Seeded (reset=True, empty=False).`; A13, S10, U6 pass |
| P16 | AC11 | GitLab › Build › Pipeline schedules | schedule "staging keep-alive", cron `0 6 */5 * *` (timezone `America/Bogota`), target `main`, active; `STAGING_URL` variable set |
| P17 | AC11 | Click "Run" (play) on the schedule | the new pipeline has **only** `keepalive`; green; log shows the A1 JSON |
| P18 | AC12 | Open `docs/deploy/staging.md` and `README.md` | staging.md has every AC12 item (setup with `us-east4`/`us-east-2` and `masterbarragan/cpq-system`, Data API step, first-time reseed, reseed, `pg_dump`/`pg_restore` with client 17, paused-project restore, keep-alive, team-only warning). README "Staging" section shows `$S` and the team-only note |

## Automated tests (shipped in this slice)
- **pytest:** `CPQ_REQUIRE_PG_TESTS` switch (unset → `postgres` tests skip; set without URL → they fail with the exact message).
- **CI:** the whole 010 suite runs in `test:backend` against `postgres:17` with the switch on; Vitest (incl. `vitest-axe`), lint and typecheck in `test:frontend`.

## Definition of Done
- [ ] `.gitlab-ci.yml`, conftest switch, `docs/deploy/staging.md` and README staging section implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green locally and in the GitLab pipeline (Postgres tests passed, not skipped). There is no Playwright here; E2E is standalone QA.
- [ ] First green `main` pipeline deployed `cpq-staging`; A1 shows its SHA
- [ ] Every **verify during build** item confirmed or corrected in this file (WIF, deployer roles, Data API disabled response in A11, pause rules noted as still unverified until the first pause, special-char password, Docker-in-Docker, `pg_dump`/`pg_restore`)
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Production environment and promotion from staging; custom domain; CDN; TLS beyond Cloud Run's default; autoscaling or cold-start tuning (min-instances, CPU) beyond `max-instances = 2`.
- Login, auth, rate limiting, WAF, CSP or other security headers. The service is public by human decision and the URL stays within the team.
- Scheduled or automated backups, PITR, restore drills (only the documented `pg_dump` / `pg_restore`).
- Monitoring, alerting, uptime checks, log-based metrics (other than the keep-alive).
- Automatic seeding after `migrate` (manual `staging:reseed` only).
- Preview environments per merge request; rollback automation (Cloud Run revisions can be rolled back by hand).
- Cloud Scheduler as keep-alive (rejected in 009).
- Any change to the app code, schema or UI (slice 010).

## Open questions
1. **`--concurrency 40`** on `cpq-staging` (009: optional, keeps worst-case pooler connections lower)? Default: not set (Cloud Run default 80; 2 instances still stay under the ~200-client cap).
2. **Pooler smoke test:** add a QA step "100 concurrent `GET /api/health` → no `EMAXCONN`"? Default: no.
3. **Unprotected anon baseline** (`200` rows / `201` insert with RLS off and anon grants) for the record: 009 couldn't run it on the live project. Run it on a throwaway Supabase project? Default: no.
