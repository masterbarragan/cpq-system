> Historical: CI/CD moved to GitHub Actions in slice 012 (`docs/slices/012-move-repo-and-ci-to-github.md`). GitLab links below are kept as the record.

# UAT: Slice 011, deploy the catalog to staging via GitLab CI

**Jira:** [PLAY-64](https://masterbarragan.atlassian.net/browse/PLAY-64) · **Spec:** [docs/slices/011-deploy-catalog-to-staging.md](../slices/011-deploy-catalog-to-staging.md) · **Runbook:** [docs/deploy/staging.md](../deploy/staging.md)

**Staging (`$S`):** https://cpq-staging-160000359021.us-east4.run.app · **Swagger:** https://cpq-staging-160000359021.us-east4.run.app/docs. This URL is **team-only**: there's no login, so don't share it.

```powershell
$S = 'https://cpq-staging-160000359021.us-east4.run.app'
```

## The order matters for this slice

The GitLab pipeline only runs from a commit on `main`, and nothing may be committed before your `/approve`. So the UAT happens in two phases.

**Phase 1, now (before `/approve`):** staging was deployed by hand from this machine, with the same image, jobs and service settings the pipeline uses. The image tag `95df7e9-local` shows up as `version`.
- **Run now:** A1, A3–A10, A12–A13, all of S1–S10, U1–U6, and P3, P8, P9, P11 (service and jobs), P12, P15, P18.
- **AC9 (Data API):**
  - Run A10 with the Data API still **on**, and paste the output into PLAY-64.
  - Then turn off the Data API in Supabase (Project Settings › Data API).
  - Then run A11 and A12, and P14.
- **A1:** expects `version` = `95df7e9-local` for now, not a pipeline SHA.

**GitLab setup (before Phase 2):** do this in GitLab › Settings › CI/CD.
- Create the 6 variables from `docs/deploy/staging.md`: `GCP_PROJECT_ID`, `GCP_REGION`, `GCP_WIF_PROVIDER`, `GCP_CI_SA`, `AR_REPO`, `STAGING_URL`.
- Confirm `main` is protected.
- Create the "staging keep-alive" schedule, `0 6 */5 * *` (timezone `America/Bogota`).

**Phase 2, after `/approve 011` and the push:** the first real pipeline.
- **Run then:** P1, P2, P4–P7, P10, P13, P16 and P17, plus A1 and A2 with the commit's SHA.
- If the pipeline fails (sign-in through Workload Identity Federation, Docker-in-Docker or the `skopeo` push), I fix it with `/revise 011`.

**Reseed before QA:** in Phase 1, Claude runs `cpq-seed-staging` from here. In Phase 2, you use the `staging:reseed` job in GitLab.

Mark each row ✅ or ❌, and add a note for anything that looks off. Use "P2" in the Notes column for steps that wait until Phase 2.

### API
| # | AC | Request (method, URL, body) | Expected status | Expected response (key fields) | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| A1 | AC1, AC7, AC11 | `GET $S/api/health` | 200 | `{"status":"ok","db":"postgresql","version":"<short SHA of the latest green main pipeline>"}` |  |  |
| A2 | AC2 | `GET $S/api/health` after P4 (failing branch pipeline) | 200 | `version` unchanged from A1 |  |  |
| A3 | AC4 | `GET $S/api/health` and `GET $S/api/health-x` | 200 / 404 | neither body contains `pooler.supabase.com`, `postgres.`, `6543`, `5432` or any part of the project ref |  |  |
| A4 | AC5, AC7 | `GET $S/api/products/` (no redirect follow) | 307 | `Location` starts with `https://` and ends with `/api/products` |  |  |
| A5 | AC5 | `GET $S/docs` and `GET $S/openapi.json` (no auth header) | 200 / 200 | Swagger UI HTML; JSON with `"title":"CPQ API"` |  |  |
| A6 | AC6, AC7, AC8, AC10 | `GET $S/api/products` | 200 | `total` = 10; `items[0].sku` = `CAB-CAT6A-50`; `items[3].sku` = `SRV-EDGE-02`, `is_active:false`, `deactivated_at` not null; `items[9].sku` = `UPS-3KVA-RM` |  |  |
| A7 | AC7 | `GET $S/api/does-not-exist` with `-H "Accept: text/html"`; `GET $S/api` | 404 / 404 | `Content-Type: application/json`; `{"detail":"Not Found"}`; no `<div id="root">` |  |  |
| A8 | AC7 | `GET $S/price-books`; `GET $S/pricing`; `GET $S/` | 200 each | `text/html`; contains `<div id="root"></div>` and `cpq.theme`; `Cache-Control: no-cache` |  |  |
| A9 | AC7 | `GET $S/assets/<an index-*.js path from A8's body>`; `GET $S/assets/missing-abc123.js` | 200 / 404 | JS with `Cache-Control: public, max-age=31536000, immutable` / not `index.html` |  |  |
| A10 | AC9 | **Build-time evidence only** (human, before disabling the Data API): `curl -s -w "\nHTTP %{http_code}\n" "https://<ref>.supabase.co/rest/v1/products?select=*&limit=3" -H "apikey: <ANON_KEY>"`, same for `categories` and `alembic_version` | 401 | `{"code":"42501",…,"message":"permission denied for table products"}` (resp. `categories`, `alembic_version`). QA checks the pasted output exists on the Jira ticket |  |  |
| A11 | AC9 | Data API disabled (normal state): the A10 `curl` for `products`, `categories`, `alembic_version` | non-2xx: `HTTP 503`, body `{"code":"PGRST002","details":null,"hint":null,"message":"Could not query the database for the schema cache. Retrying."}` (measured 2026-11-27) | no row data, no `42501` in the body (PostgREST is off) |  |  |
| A12 | AC9 | `curl -s -w "\nHTTP %{http_code}\n" -X POST "https://<ref>.supabase.co/rest/v1/products" -H "apikey: <ANON_KEY>" -H "Content-Type: application/json" -H "Prefer: return=representation" -d '{"sku":"HACK-1","name":"x","category_id":1,"created_at":"2026-01-01T00:00:00","updated_at":"2026-01-01T00:00:00"}'` | non-2xx, never `201` (before disabling: `401` / `42501`) | no row created (check S7) |  |  |
| A13 | AC10 | `GET $S/api/products` after P15 (data changed, then `staging:reseed`) | 200 | `items[0].name` = `Cat6A Patch Cable, 50-pack`; `total` = 10 |  |  |

### Backend / SQL
Supabase SQL Editor on the staging project, after Setup unless stated.

| # | AC | After step | Query (exact SELECT) | Expected rows / values | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| S1 | AC1, AC6 | Setup | `SELECT version_num FROM alembic_version;` | exactly 1 row: `0002` (= `alembic heads` at the deployed commit) |  |  |
| S2 | AC2 | P4 | `SELECT version_num FROM alembic_version;` | unchanged from S1 |  |  |
| S3 | AC6 | Setup | `SELECT c.relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname;` | `alembic_version | true`, `categories | true`, `products | true`; no `false` row |  |  |
| S4 | AC6 | Setup | `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'categories' ORDER BY indexname;` | `categories_pkey | CREATE UNIQUE INDEX categories_pkey ON public.categories USING btree (id)`, `ux_categories_name_ci | CREATE UNIQUE INDEX ux_categories_name_ci ON public.categories USING btree (lower((name)::text))` |  |  |
| S5 | AC6 | Setup | `SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND data_type IN ('numeric','real','double precision');` | 0 rows |  |  |
| S6 | AC7, AC8, AC10 | Setup | `SELECT (SELECT COUNT(*) FROM categories), (SELECT COUNT(*) FROM products), (SELECT COUNT(DISTINCT sku) FROM products), (SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL);` | `7 | 10 | 10 | 0` |  |  |
| S7 | AC9 | A12 | `SELECT COUNT(*) FROM products WHERE sku ILIKE '%HACK%';` and `SELECT COUNT(*) FROM categories WHERE name ILIKE '%HACK%';` | `0` and `0` |  |  |
| S8 | AC9 | Setup | `SELECT rolname, rolbypassrls FROM pg_roles WHERE rolname = current_user;` and `SELECT tableowner FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;` | the owner role with `rolbypassrls = true`; all three tables owned by it |  |  |
| S9 | AC10 | Setup | `SELECT 'products', last_value, is_called FROM products_id_seq UNION ALL SELECT 'categories', last_value, is_called FROM categories_id_seq;` | `products | 10 | true`, `categories | 7 | true` |  |  |
| S10 | AC10 | P15 (run `staging:reseed` twice) | `SELECT sku, is_active FROM products WHERE is_active = false ORDER BY sku;` then repeat S6 and S9 | `SRV-EDGE-02 | false`, `UPS-3KVA-RM | false`; S6 and S9 unchanged |  |  |

### UI
| # | AC | Steps (click-by-click, exact URL) | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|
| U1 | AC1, AC6, AC8, AC9 | Open `$S/` (also after the Data API is disabled) | URL becomes `/catalog`; H1 "Catalog"; "10 products"; row 1 `CAB-CAT6A-50`, row 10 `UPS-3KVA-RM`; `SRV-EDGE-02` and `UPS-3KVA-RM` "Inactive", the other 8 "Active" |  |  |
| U2 | AC7, AC8 | Type `$S/price-books` in a new tab, Enter, then F5; repeat for `/pricing` and `/catalog` | app loads each time; H1 "Price books" / "Pricing" / "Catalog"; current step pill has `aria-current="step"`; no 404 page |  |  |
| U3 | AC8 | DevTools: clear site data; Rendering › `prefers-color-scheme: light`; Network › "Slow 4G"; Performance › record and reload `$S/catalog` | first painted frame light; chip "Light"; fonts `manrope-*.woff2` / `dm-mono-*.woff2` from `$S/assets/`; no `fonts.googleapis.com` / `fonts.gstatic.com`; console: no 404, CSP or mixed-content error. Reset emulation afterwards |  |  |
| U4 | AC5 | Open `$S/docs` in a private window (not signed in to Google) › `GET /api/products` › Try it out › Execute | page loads without any login; response 200, `total: 10` |  |  |
| U5 | AC8 | axe DevTools on `$S/catalog` (dark/compact) | 0 violations |  |  |
| U6 | AC10 | After P15, reload `$S/catalog` | row 1 name "Cat6A Patch Cable, 50-pack" again; "10 products" |  |  |

### Pipeline / infra (GitLab + GCP + Supabase consoles)
For the CI and infrastructure ACs, which have no app screen.

| # | AC | Steps | Expected | ✅/❌ | Notes |
|---|---|---|---|---|---|
| P1 | AC1 | GitLab › Build › Pipelines › latest `main` pipeline | stages `test` → `build` → `push` → `migrate` → `deploy` all green; `staging:reseed` shown as manual |  |  |
| P2 | AC1 | Open `test:backend` log | `postgres:17` service started; ruff check + format pass; pytest summary shows the `postgres`-marked tests **passed**, 0 skipped; `test:frontend` log shows Vitest, lint, typecheck pass |  |  |
| P3 | AC1 | Locally, from `backend/`: `$env:CPQ_REQUIRE_PG_TESTS="1" ; uv run pytest -m postgres ; Remove-Item Env:CPQ_REQUIRE_PG_TESTS` (no `CPQ_TEST_POSTGRES_URL`) | tests **fail** (not skipped) with `CPQ_REQUIRE_PG_TESTS=1 but CPQ_TEST_POSTGRES_URL is not set` |  |  |
| P4 | AC2 | Push branch `qa/failing-test` with one deliberately failing pytest assertion (don't merge) | `test:backend` failed; `build:image` skipped; no `push`/`migrate`/`deploy`/`staging:reseed` jobs exist; A2 and S2 unchanged. Delete the branch afterwards | ✅ | Pipeline #3124313095: test:backend failed, build:image skipped, no push/migrate/deploy jobs; staging version stayed 6811a872, alembic_version 0002 (2026-11-27) |
| P5 | AC2 | Open a merge request from a passing branch | pipeline has only `test:*` and `build:image` | ✅ | MR !1, pipeline #3124313403: only test:backend, test:frontend, build:image, all green; MR closed, branch deleted (2026-11-27) |
| P6 | AC2 | Open `.gitlab-ci.yml` and the P1 pipeline graph (Needs view) | `deploy:staging` needs `migrate:staging`, `migrate:staging` needs `push:image`, `push:image` needs `build:image`, `build:image` needs both test jobs; `migrate:staging`, `deploy:staging`, `staging:reseed` have `resource_group: staging`; migrate job has `--max-retries 0`; every job except `keepalive` is `never` on `schedule` |  |  |
| P7 | AC3 | `push:image` log | auth via `gcloud auth login --cred-file` from the GitLab ID token; no `GOOGLE_APPLICATION_CREDENTIALS` JSON key; push to `us-east4-docker.pkg.dev/<project-id>/cpq/cpq:<sha>` succeeded |  |  |
| P8 | AC3 | GCP › IAM › Workload Identity Federation › `cpq-gitlab` › provider `gitlab` | issuer `https://gitlab.com`; condition `assertion.project_path == "masterbarragan/cpq-system" && assertion.ref == "main" && assertion.ref_type == "branch"`; `cpq-ci-deployer` has `Workload Identity User` for `…/attribute.project_path/masterbarragan/cpq-system` |  |  |
| P9 | AC3, AC4 | GCP › IAM: project policy; Service accounts › `cpq-runtime` and `cpq-migrator` › Permissions; Secret Manager › each secret › Permissions; Artifact Registry › `cpq` › Permissions | `cpq-ci-deployer`: `Service Account User` on both `cpq-runtime` and `cpq-migrator`, `Artifact Registry Writer` on `cpq`, project `Cloud Run Admin`. `cpq-runtime`: `Secret Manager Secret Accessor` on `cpq-staging-database-url` only, no project role. `cpq-migrator`: accessor on both secrets, no project role. No SA has a user-managed key |  |  |
| P10 | AC4 | GitLab › Settings › CI/CD › Variables; search the repo for `private_key`, `pooler.supabase.com`, `postgresql://postgres.` | only the 6 AC1 variables, none with a DB URL or key; no hits in the repo except placeholders in docs |  |  |
| P11 | AC4 | Cloud Run › `cpq-staging` › latest revision › Variables & Secrets; same for jobs `cpq-migrate-staging`, `cpq-seed-staging`; `docker pull` the deployed image and `docker image inspect` + `docker history --no-trunc` | service: `DATABASE_URL` as a Secret Manager reference, `CPQ_REQUIRE_DATABASE_URL=1`, no `MIGRATION_DATABASE_URL`. Migrate job: only `MIGRATION_DATABASE_URL` (secret ref). Seed job: only `DATABASE_URL` (secret ref). Image env/history: no DB URL. Pipeline logs (P1 jobs): no DB URL or password |  |  |
| P12 | AC5 | Cloud Run › `cpq-staging` › Security; Revisions › Container / Autoscaling | region `us-east4`; `allUsers` has `Cloud Run Invoker`; max instances `2`; service account `cpq-runtime@…`; jobs and AR repo also in `us-east4` |  |  |
| P13 | AC6 | `migrate:staging` log and Cloud Run › Jobs › `cpq-migrate-staging` › latest execution logs | `Running upgrade 0001 -> 0002` (first run) or no-op; exit 0; no seed step anywhere in the job |  |  |
| P14 | AC9 | Supabase Dashboard › Project Settings › Data API | "Enable Data API" is off. Screenshot on the Jira ticket |  |  |
| P15 | AC10 | In SQL Editor run `UPDATE products SET name = 'X' WHERE id = 1;`, then run `staging:reseed` twice (P1 pipeline › play) | both runs green; job log ends `Seeded (reset=True, empty=False).`; A13, S10, U6 pass |  |  |
| P16 | AC11 | GitLab › Build › Pipeline schedules | schedule "staging keep-alive", cron `0 6 */5 * *` (timezone `America/Bogota`), target `main`, active; `STAGING_URL` variable set |  |  |
| P17 | AC11 | Click "Run" (play) on the schedule | the new pipeline has **only** `keepalive`; green; log shows the A1 JSON |  |  |
| P18 | AC12 | Open `docs/deploy/staging.md` and `README.md` | staging.md has every AC12 item (setup with `us-east4`/`us-east-2` and `masterbarragan/cpq-system`, Data API step, first-time reseed, reseed, `pg_dump`/`pg_restore` with client 17, paused-project restore, keep-alive, team-only warning). README "Staging" section shows `$S` and the team-only note |  |  |


## Things worth poking at

- **Image push in CI (`push:image`):** it copies the image built by `build:image` to Artifact Registry with `skopeo`, without rebuilding it. This is the first thing that could fail in the real pipeline. The fallback is to push with Docker-in-Docker.
- **`CPQ_REQUIRE_PG_TESTS=1` without a database (P3):** pytest reports **ERROR**, not FAILED, because the failure happens while preparing the test. The exit code isn't 0, and the message is the exact one from the spec.
- **Anonymous POST on `categories`:** the spike's `curl` sent `updated_at`, which `categories` doesn't have. The corrected body is `{"name":"HACK-ANON","created_at":"2026-01-01T00:00:00"}`.
- **Cloud Build:** Docker wasn't running, so the local deploy built the image with Cloud Build. That needed 3 permissions on the default compute account. The pipeline doesn't use them, and `docs/deploy/staging.md` §1.7 says how to remove them.
- **`staging:reseed`:** it has `allow_failure: true`, so leaving it unrun doesn't block the pipeline.
