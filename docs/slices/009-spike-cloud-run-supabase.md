---
id: 009
type: spike
epic: Online deployment
title: "Spike: Can Cloud Run reach Supabase Postgres through both poolers with psycopg 3 + NullPool, with the Data API closed to anonymous access?"
status: committed
approved_on: 2026-11-25
timebox: 1 day (8h)
jira: PLAY-61
jira_epic: PLAY-60
---

## Background: what's already decided (not re-evaluated here)

The human has fixed the deployment architecture for the "Online deployment" epic:

- **Runtime:** GCP Cloud Run, **one container**. A multi-stage Dockerfile builds the React app (`npm run build`). FastAPI serves `/api` and the built `dist/` as static files, with an SPA fallback to `index.html`.
- **DB:** Supabase Postgres.
  - The app uses the **transaction pooler (port 6543)** with psycopg 3, SQLAlchemy `NullPool` and `prepare_threshold=None`.
  - Alembic uses the **session pooler (port 5432)**.
  - URLs come from `DATABASE_URL` / `MIGRATION_DATABASE_URL` in GCP Secret Manager. When `DATABASE_URL` is unset, local dev stays on SQLite `backend/cpq.db`.
- **CI:** GitLab. The stages are test → build image → push to Artifact Registry → Cloud Run Job `alembic upgrade head` → deploy the Cloud Run service. Auth uses Workload Identity Federation (no JSON keys). A `staging` service auto-deploys from `main`.
- **No auth.** The service is public (`--allow-unauthenticated`).
- **Safeguards:**
  - the Supabase Data API is disabled, or RLS is on for every public table
  - `max-instances = 2`
  - a documented reseed (manual CI job, `seed --reset`) and `pg_dump` path
- Money stays `Numeric(18, 4)`. Migrations stay portable.

This spike **verifies** that design on real infrastructure and writes down the exact setup. It doesn't choose another platform, driver or database.

## Question to answer

1. **Connectivity:** From a Cloud Run service and a Cloud Run Job, can we connect to Supabase through:
   - (a) the **transaction pooler :6543**, using `postgresql+psycopg://` + `NullPool` + `connect_args={"prepare_threshold": None}`, and run the app's real queries repeatedly with no `prepared statement ... already exists / does not exist` errors?
   - (b) the **session pooler :5432**, running `alembic upgrade head` for the existing `0001_catalog_initial`, including the functional unique index `ux_categories_name_ci` on `lower(name)`?
2. **Connection strings:** What are the exact, verified URL formats for both poolers?
   - the user name format (`postgres.<project-ref>`)
   - the host
   - whether `sslmode=require` is needed
   - URL-encoding of special characters in the password, and the `%` → `%%` escaping that `alembic/env.py` already does
   - which scheme the app must normalise (`postgres://` / `postgresql://` → `postgresql+psycopg://`)
3. **Data API / anon access:** After our migrations run, are `categories`, `products` and `alembic_version` reachable through Supabase's REST endpoint (`https://<ref>.supabase.co/rest/v1/...`) with the **anon** key?
   - Compare three options: (i) Data API disabled, (ii) RLS enabled with no policies, (iii) both.
   - Record the exact HTTP status and body that QA will see for a read and an insert attempt in each case.
   - Confirm the app's DB role still reads and writes normally with RLS on. It's the table owner, so we expect it to bypass RLS. Verify this.
4. **Region:** Supabase runs on AWS and Cloud Run on GCP. Which pair of regions is in the same metro? Measure the round-trip latency of `SELECT 1` through each pooler from Cloud Run.
5. **Free-tier pause:**
   - Does the free Supabase project pause after a period of inactivity? Record the current rule and the source.
   - Does traffic through the pooler count as activity?
   - What does the app return while the project is paused?
   - How is the project restored?
   - Which mitigation do we use: a scheduled keep-alive (GitLab scheduled pipeline vs Cloud Scheduler hitting `/api/health`), a documented manual restore, or a paid tier?
6. **Postgres version:** Which major Postgres version does the Supabase project run? The CI Postgres service container must match it so the drift test is meaningful.
7. **Setup steps:** What exact GCP + Supabase + GitLab console/CLI steps must the human do before slice 010 can deploy?

## Why it blocks the slices

- **010 (Deploy the catalog to staging)** depends on this spike for:
  - the connection-string formats in its contract and runbook
  - the RLS vs Data API choice, which decides whether 010 ships a Postgres-only RLS migration and the CI guard test
  - the region
  - the CI Postgres image version
  - the keep-alive mitigation
  - the GitLab CI variables / WIF resource names that its `.gitlab-ci.yml` refers to

  Without these, the 010 ACs for the Data API check, the pooler config and the pipeline can't be written with concrete expected values.

## Options to evaluate

| Topic | Options | Notes |
|---|---|---|
| App connection | Transaction pooler :6543 with psycopg 3, `NullPool`, `prepare_threshold=None` (decided) | Verify only. Also check `max-instances=2` × concurrent requests against the pooler's client limit on the free tier. |
| Migration connection | Session pooler :5432 (decided) | Verify that `alembic upgrade head` and `downgrade base` work. Explain why the transaction pooler is unsafe for DDL and migrations. |
| Direct connection (`db.<ref>.supabase.co:5432`) | Rejected unless the spike proves otherwise | It is usually IPv6-only. Record whether Cloud Run egress can reach it. This is for the record only, not a reopening of the decision. |
| Anon / Data API lock-down | (i) disable the Data API in the Supabase dashboard; (ii) `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` on every public table, in a Postgres-only Alembic migration, plus a CI guard; (iii) both | Default proposal for 010: **(iii) both**, because the Data API can be re-enabled with one click. Recommend and justify. |
| Pause mitigation | GitLab scheduled pipeline `curl /api/health` · Cloud Scheduler HTTP job · manual restore runbook · paid tier | Keep the cost at about zero. Record whether `/api/health` doing `SELECT 1` is enough to count as activity. |
| Region pair | e.g. GCP `us-east4` ↔ AWS `us-east-1`, GCP `europe-west3` ↔ AWS `eu-central-1` | Pick one pair. The human decides (open question in 010). |
| CI → GCP auth | WIF pool + OIDC provider for GitLab, with an attribute condition on the project path and `main` | Decided. Verify the exact `gcloud` commands and the GitLab `id_tokens` audience. |

**Throwaway prototype:** `spikes/009-deploy/`.
- It holds a minimal FastAPI app with `/health` (`SELECT 1`) and `/probe` (runs `SELECT ... FROM products` 50× in a loop), plus a Dockerfile and a script that runs `alembic upgrade head` against the session pooler.
- It is never imported by `backend/` or `frontend/`.
- No real secrets are committed. Every doc uses placeholders such as `<project-ref>` and `<password>`.

## Expected output

`docs/spikes/009-cloud-run-supabase.md` with:

1. **Verified connection strings** (placeholders only):
   - `DATABASE_URL`: transaction pooler :6543, the format the app receives and the normalised SQLAlchemy URL
   - `MIGRATION_DATABASE_URL`: session pooler :5432
   - the SSL parameters and password-encoding rules
2. **Driver config proof:** the probe ran N× with no prepared-statement errors. Record the latency of `SELECT 1` and of `/probe` through each pooler. Record whether `prepare_threshold=None` alone is enough.
3. **Migration proof:**
   - the `alembic upgrade head` output on the session pooler
   - `pg_indexes` shows `ux_categories_name_ci` as `CREATE UNIQUE INDEX ... (lower((name)::text))`
   - a duplicate `'hardware'` vs `'Hardware'` is rejected
   - the result of running `alembic autogenerate`/`compare_metadata` against Postgres, and whether `IGNORED_INDEXES` is still needed there
4. **Anon access matrix:** options (i)/(ii)/(iii) × (read `products`, insert into `products`, read `alembic_version`), giving the exact HTTP status and body for each. Include the recommendation and the exact `curl` QA should run in 010.
5. **Region recommendation** with measured latency.
6. **Free-tier pause:** the rule and its source, what the app returns while paused, the restore steps, and the recommended mitigation with its exact setup.
7. **Postgres major version** for the CI service image (e.g. `postgres:17`).
8. **Human setup checklist**, as exact console steps or `gcloud` commands, in order:
   - GCP project + billing, and the APIs to enable (Run, Artifact Registry, Secret Manager, IAM Credentials, STS)
   - an Artifact Registry Docker repo (`cpq`, in the chosen region)
   - service accounts:
     - `cpq-ci-deployer`: `roles/artifactregistry.writer`, `roles/run.admin` (needed to set `allUsers` invoker), `roles/iam.serviceAccountUser` on the runtime SA
     - `cpq-runtime`: `roles/secretmanager.secretAccessor` on `cpq-staging-database-url`
     - `cpq-migrator`: accessor on `cpq-staging-migration-database-url` and on `cpq-staging-database-url` (for the reseed job)
     - Adjust any role that the spike proves wrong.
   - a WIF pool + GitLab OIDC provider + attribute condition, and the `roles/iam.workloadIdentityUser` binding
   - Secret Manager secrets and their versions
   - the Supabase project in the chosen region, the Data API setting, the database password, and where to copy the pooler strings from
   - the GitLab CI/CD variables 010's pipeline needs, with names and example values: `GCP_PROJECT_ID`, `GCP_REGION`, `GCP_WIF_PROVIDER`, `GCP_CI_SA`, `AR_REPO`
9. **Impact on 010:** list every 010 AC, contract line or open question that must change, so the analyst can update 010 before Gate 1.

Status flow (spike): `draft` → `spec-approved` → `in-progress` → `awaiting-review` → `uat-approved` → `committed`. There is no QA step.

## Validation checklist for the human (review gate)

- [ ] The findings doc has both connection strings with placeholders and no real secret anywhere in the repo (spot-check `git diff`).
- [ ] There is proof that the probe ran through :6543 with no prepared-statement errors, and that Alembic ran through :5432.
- [ ] The anon access matrix shows the exact responses, and the recommendation is clear.
- [ ] The region, pause mitigation and Postgres version are each stated as one concrete choice.
- [ ] You can follow the setup checklist step by step without guessing.
- [ ] Section 9 lists the changes to 010.

## Out of scope

- The real Dockerfile, `.gitlab-ci.yml`, `db.py` / `env.py` changes, static serving and tests. Those belong to 010.
- Prod environment, custom domain, CDN, auth/login, autoscaling tuning beyond the decided `max-instances = 2`.
- Choosing another host, database, driver or CI system.
- Backups beyond documenting `pg_dump` and restore. No PITR, no scheduled backups.
