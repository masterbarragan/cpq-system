---
id: 009
type: spike
title: "Spike: Cloud Run -> Supabase Postgres through both poolers (psycopg 3 + NullPool), Data API closed to anon"
status: awaiting-review
spec: docs/slices/009-spike-cloud-run-supabase.md
prototype: spikes/009-deploy/
date: 2026-11-25
---

# Spike 009: Cloud Run + Supabase findings

Everything marked **measured** was run on real infrastructure on 2026-11-25. Everything marked **UNVERIFIED** comes from general knowledge, or needs the human or a step that was out of scope for the spike. All secrets are replaced by placeholders (`<project-ref>`, `<password>`, `<project-number>`).

## Summary

| Question | Answer |
|---|---|
| Transaction pooler :6543 + psycopg 3 + `NullPool` + `prepare_threshold=None` from Cloud Run | **Works.** 0 errors in 3x50 + 200 probe queries on Cloud Run and in 480 concurrent iterations from a laptop. |
| Is `prepare_threshold=None` needed? | **Yes.** Without it, 64 of 480 iterations failed with `DuplicatePreparedStatement`. With it, 0 of 480. |
| Alembic through session pooler :5432 | **Works**, both from a laptop and from a Cloud Run Job, including the functional index. `downgrade base` and `upgrade head` also work. |
| Anon access to `products`/`categories`/`alembic_version` | **Blocked: HTTP 401 `42501 permission denied for table ...`**, before and after we ran `ENABLE ROW LEVEL SECURITY`. This Supabase project is hardened by default (see section 4). The "Data API disabled" response is **to be confirmed by the human**. |
| Region | **GCP `us-east4`** with Supabase AWS `us-east-2` (Ohio). Measured 3-7 ms faster per query than `us-east5` (Columbus). The human decides. |
| Postgres | **17.12** (`postgres:17` in CI). |
| Pause mitigation | **GitLab scheduled pipeline** that curls `/api/health` every 3 days, plus a documented manual restore. Free-tier rules are UNVERIFIED. |
| Surprise 1 | **Seed leaves the id sequences behind** (`last_value = 1` with max id 7 / 10). The next app insert fails with a duplicate key. 010 AC5 is correct and needed. |
| Surprise 2 | The Supabase project has an `ensure_rls` event trigger that enables RLS on every new `public` table. A vanilla CI Postgres has no such trigger, so 010 must still enable RLS explicitly, or the CI guard is meaningless. |
| Surprise 3 | With `NullPool` every request pays about 110-140 ms to open a connection. Fine for staging. |

## 1. Verified connection strings

Both strings come from Supabase Dashboard > the project > **Connect** > "Transaction pooler" / "Session pooler". They share host, user and database. Only the port differs.

```text
# DATABASE_URL: what the app receives (transaction pooler, port 6543)
postgresql://postgres.<project-ref>:<password-urlencoded>@aws-0-<aws-region>.pooler.supabase.com:6543/postgres?sslmode=require

# MIGRATION_DATABASE_URL: Alembic, seed/reseed job, pg_dump (session pooler, port 5432)
postgresql://postgres.<project-ref>:<password-urlencoded>@aws-0-<aws-region>.pooler.supabase.com:5432/postgres?sslmode=require

# What the app actually passes to SQLAlchemy after normalising
postgresql+psycopg://postgres.<project-ref>:<password-urlencoded>@aws-0-<aws-region>.pooler.supabase.com:6543/postgres?sslmode=require
```

The spike project is in AWS `us-east-2`, so `<aws-region>` was `us-east-2` there. The Supabase copy button gives the string without `?sslmode=require`. Add it by hand.

- **User:** `postgres.<project-ref>` (plain `postgres` is rejected by the pooler: unverified, but the dashboard string always uses the dotted form, and that is the one tested).
- **Database:** `postgres`.
- **SSL (measured with `pgconn.ssl_in_use`):**

  | URL suffix | Result |
  |---|---|
  | none | connects, SSL in use (psycopg default `sslmode=prefer`) |
  | `?sslmode=require` | connects, SSL in use |
  | `?sslmode=disable` | **also connects**, SSL not in use |

  The pooler does not force TLS. `?sslmode=require` is therefore not needed to connect, but it is needed to guarantee encryption. Put it in the secret value.
- **Password encoding:**
  - Percent-encode everything that is not a letter or digit: `urllib.parse.quote(password, safe="")`. Example: `p@ss/w:rd%#?` becomes `p%40ss%2Fw%3Ard%25%23%3F`. SQLAlchemy decodes it back to the exact password (measured).
  - Alembic's config parser treats `%` as interpolation. An encoded URL put straight into `config.set_main_option` raises `ValueError: invalid interpolation syntax` (measured). The `.replace("%", "%%")` that `alembic/env.py` already does is **required and correct** (the escaped form round-trips, measured). `db.py` / `create_engine` need no escaping.
  - The spike's password was alphanumeric, so no special-character password was tested against the live pooler. Only the offline round-trip above was measured.
  - Advice for the human: generate an alphanumeric password in Supabase. It makes every tool easier.
- **Scheme normalisation (measured, SQLAlchemy 2.1.9):**
  - `postgres://...` makes `create_engine` fail with `NoSuchModuleError: Can't load plugin: sqlalchemy.dialects:postgres`.
  - `postgresql://...` resolves to the psycopg 3 driver in this SQLAlchemy version (`dialect.driver == 'psycopg'`). On older versions it would resolve to psycopg2.
  - So the normaliser is mandatory for `postgres://` and a good safeguard for the rest. It is in `spikes/009-deploy/spike_app/dbutil.py`:

  ```python
  def normalise_url(url: str) -> str:
      for prefix in ("postgres://", "postgresql://"):
          if url.startswith(prefix):
              return "postgresql+psycopg://" + url[len(prefix):]
      return url
  ```
- **Engine config:** `create_engine(url, poolclass=NullPool, connect_args={"prepare_threshold": None})`.
- **Why session pooler for Alembic:** the transaction pooler hands out a backend per transaction. Session-level state (advisory locks, `SET`, prepared statements, multi-statement DDL scripts that rely on a stable session) is not guaranteed there. Alembic holds one connection for the whole run. That is only guaranteed by a session-mode connection. We did not try DDL through :6543, so the statement is a design rationale, not a measured failure.
- **Direct connection `db.<project-ref>.supabase.co:5432` (for the record, measured from a Cloud Run Job in `us-east4` and `us-east5`):** the host has **only an IPv6 record** (no A record). A raw TCP connect over IPv6 from Cloud Run **succeeded**. So Cloud Run can reach it. Login was not attempted. The decision to use the poolers stays: IPv4 everywhere, and the pooler protects Postgres from connection storms.

## 2. Driver config proof

Image built with `gcloud builds submit`, deployed as a public service (`--max-instances 1`), probes called with `curl`. The service had `DATABASE_URL` from Secret Manager (transaction pooler). Output below is verbatim except secrets (none appear in it).

**/probe through :6543 on Cloud Run (`us-east5`):**
```text
GET /probe              {"n":50,"reuse_connection":false,"ok":50,"errors":0,"p50_ms":44.5,"p95_ms":47.47}
GET /probe (again)      {"n":50,...,"ok":50,"errors":0,"p50_ms":44.27,"p95_ms":47.78}
GET /probe (again)      {"n":50,...,"ok":50,"errors":0,"p50_ms":44.56,"p95_ms":47.58}
GET /probe?reuse=true&n=200  {"n":200,"ok":200,"errors":0,"p50_ms":24.26,"p95_ms":24.81}
```
`reuse=false` opens a fresh connection per query (what `NullPool` does per request). `reuse=true` runs 200 queries on one connection.

**Prepared-statement failure without the setting (measured from a laptop through :6543; 8 threads x 60 iterations, 2 statements + `COMMIT` per iteration):**
```text
prepare_threshold=None:False  iterations_ok=416/480 errors=64
    ProgrammingError: (psycopg.errors.DuplicatePreparedStatement) prepared statement "_pg3_0" already exists
prepare_threshold=None:True   iterations_ok=480/480 errors=0
```
A single-threaded loop of 12 queries did **not** fail even without the setting, so a quick manual test can give a false "OK". The failure needs several clients sharing pooler backends.

**Is `prepare_threshold=None` alone enough? Yes.** Zero errors with it in every run, with `NullPool` in all runs. We did not run a variant with a normal pool and `prepare_threshold=None`, so the claim that `NullPool` is separately needed is UNVERIFIED. Keep both, as decided.

**Latency of `SELECT 1` (measured on Cloud Run, same container image, Supabase in AWS us-east-2):**

| GCP region | Pooler | Connect (new conn) p50 / p95 | `SELECT 1` on new conn p50 | `SELECT 1` on reused conn p50 / p95 | `/probe` 50 x SELECT products on reused conn p50 |
|---|---|---|---|---|---|
| us-east5 (Columbus) | transaction :6543 | about 115-140 ms (`/health` `connect_ms`) | 44-47 ms | 24.2 / 24.9 ms | 24.3 ms |
| us-east5 | session :5432 | 132 / 150 ms | 44.6 ms | 23.7 / 24.9 ms | not run |
| us-east4 (N. Virginia) | transaction :6543 | 105-142 ms | 34-47 ms | 21.5 / 22.1 ms | 21.5 ms |
| us-east4 | session :5432 | 123 / 146 ms | 41.1 ms | 16.4 / 16.7 ms | not run |

- Cold start of the service plus first connect: the first `/health` call took 1.45 s in total, with `connect_ms` = 954. Warm calls took 0.5 s end to end from the laptop.
- From the laptop (Windows, outside the cloud, unrelated to Cloud Run): `SELECT 1` with a new connection p50 was 192 ms (:6543) and 195 ms (:5432). Ignore for the region choice.
- **Per-request cost with `NullPool`:** each request pays the connect (about 110-140 ms) plus about 20-45 ms per query. A page that runs 2 queries costs about 150-200 ms of DB time. Acceptable for staging. If it becomes a problem, a small pool is not an option on the transaction pooler without care, so do nothing for now.

**Pooler client limit vs `max-instances = 2` (measured, `/concurrency`: N simultaneous connections, each holding 2 s with `pg_sleep`, single instance):**

| Simultaneous connections | OK | Failed |
|---|---|---|
| 40 | 40 | 0 |
| 100 | 100 | 0 |
| 250 | 216 | 34, all `FATAL: ... (EMAXCONN ...)` |

The transaction pooler caps at roughly **200 client connections** on this project (216 got through because some finished during the ramp). Queries beyond the backend pool size (about 15 on small plans: UNVERIFIED) are queued, not failed, as the 100-connection run shows. With `NullPool`, one connection is open per in-flight request. Cloud Run's default concurrency is 80 per instance and FastAPI's sync thread pool defaults to 40 threads, so 2 instances hold at most about 80-160 connections: **under the limit**. A deploy briefly runs two revisions, but `max-instances` still caps the total. Recommendation: keep `max-instances = 2`, and optionally set `--concurrency 40`. The limit on other plans is UNVERIFIED.

## 3. Migration proof

Run with the REAL repo migrations (`backend/alembic`, revision `0001`), without editing `env.py`. The script `spikes/009-deploy/run_migration.py` normalises `MIGRATION_DATABASE_URL`, sets `CPQ_DATABASE_URL` (which `env.py` reads), and calls Alembic. The same script is the entry point of the Cloud Run Job.

**`alembic upgrade head` on the session pooler (laptop):**
```text
INFO  [alembic.runtime.migration] Context impl PostgresqlImpl.
INFO  [alembic.runtime.migration] Will assume transactional DDL.
INFO  [alembic.runtime.migration] Running upgrade  -> 0001, catalog_initial
```

**Same, as a Cloud Run Job (`us-east5`, runs as a dedicated SA with accessor on only the migration secret), log lines, after a `downgrade base` from the laptop:**
```text
INFO  [alembic.runtime.migration] Context impl PostgresqlImpl.
INFO  [alembic.runtime.migration] Will assume transactional DDL.
INFO  [alembic.runtime.migration] Running upgrade  -> 0001, catalog_initial
migration action done: upgrade head
Container called exit(0).
```

**`pg_indexes` after `upgrade head`:**
```text
ux_categories_name_ci | CREATE UNIQUE INDEX ux_categories_name_ci ON public.categories USING btree (lower((name)::text))
categories_pkey       | CREATE UNIQUE INDEX categories_pkey ON public.categories USING btree (id)
products_pkey         | CREATE UNIQUE INDEX products_pkey ON public.products USING btree (id)
products_sku_key      | CREATE UNIQUE INDEX products_sku_key ON public.products USING btree (sku)
alembic_version_pkc   | CREATE UNIQUE INDEX alembic_version_pkc ON public.alembic_version USING btree (version_num)
```

**Duplicate check** (`INSERT 'hardware'`, then `INSERT 'Hardware'`):
```text
rejected: IntegrityError (psycopg.errors.UniqueViolation) duplicate key value violates unique constraint "ux_categories_name_ci"
cleanup rows: 1
```

**`downgrade base` then `upgrade head`:** both worked. After the downgrade only `alembic_version` was left in `public`. After the upgrade all objects above were back. A previous `ENABLE ROW LEVEL SECURITY` on `alembic_version` did not stop Alembic from updating it (the role is the table owner).

**`compare_metadata` against Postgres (`compare_type=True`, same options as `tests/test_migrations_drift.py`, no ignore list):** returned `[]`, no diffs.

**Is `IGNORED_INDEXES` still needed?**
- On Postgres: **no.** The functional index is reflected as `lower((name)::text)` and matches the model's `Index("ux_categories_name_ci", func.lower(Category.name), unique=True)`.
- On SQLite with the pinned versions (Alembic 1.20.1, SQLAlchemy 2.1.9): the unfiltered comparison also returned `[]`. It only emits warnings (`Skipped unsupported reflection of expression-based index` and `autogenerate skipping metadata-specified expression-based index`). So the set is currently a no-op on both.
- Recommendation: keep `IGNORED_INDEXES` in the SQLite drift test as a harmless guard against older Alembic versions. The new Postgres drift test needs no ignore list.

**Other facts:**
- `SHOW server_version` returned **17.12** (`PostgreSQL 17.12 on aarch64-unknown-linux-gnu`). See section 7.
- Seed ran against the transaction pooler (`python -m app.seed --reset`, unmodified `db.py`, using `CPQ_DATABASE_URL`): `Seeded (reset=True, empty=False).` Result: 7 categories, 10 products, ids 1-7 and 1-10 as in the spec. It did not hit the prepared-statement error because it runs few repeated statements on one transaction. That is luck, not a guarantee. 010 must apply the engine settings to the seed too (it uses the app's `SessionLocal`, so it will).
- **Sequence bug confirmed.** After the seed (and again after a fresh table create plus seed):
  ```text
  categories_id_seq  last_value=1  is_called=False   max(id)=7    count=7
  products_id_seq    last_value=1  is_called=False   max(id)=10   count=10
  next insert -> IntegrityError (psycopg.errors.UniqueViolation) duplicate key value violates unique constraint "categories_pkey"
  ```
  Fix verified: `SELECT setval(pg_get_serial_sequence('categories','id'), (SELECT max(id) FROM categories))` (and the same for `products`) moved the sequences to 7 and 10, and the next insert succeeded. `seed.py` must do this on Postgres only. Not changed in `backend/` (out of scope for the spike).

## 4. Anon access matrix

Tested with `curl` and the project's **publishable (anon) key** in the `apikey` header only. Base URL `https://<project-ref>.supabase.co/rest/v1/`.

### What was found

The Supabase project already protects tables created by Alembic, for two independent reasons (measured with `pg_event_trigger`, `pg_default_acl`, `information_schema.role_table_grants`, `pg_class.relrowsecurity`):
1. **An `ensure_rls` event trigger** (`ddl_command_end`) turned RLS on for `products`, `categories` and `alembic_version` the moment Alembic created them. `relrowsecurity = true` on all three **before we ran any `ALTER TABLE`**, and again after a `downgrade base` + `upgrade head`.
2. **Default privileges for new tables created by `postgres` in `public` give `anon`, `authenticated` and `service_role` only `DXtm` (TRUNCATE, REFERENCES, TRIGGER, MAINTAIN), with no `SELECT`/`INSERT`/`UPDATE`/`DELETE`.** So anon cannot read or write at all, with or without RLS. PostgREST reports this as a permission error, before RLS is even evaluated.

No policies exist on any table. `postgres.<project-ref>` has `rolbypassrls = true`.

### Results (measured)

State used for all rows below: **RLS ON, no policies, anon has no SELECT/INSERT grant, Data API enabled.** This is "as found". It was identical before and after we ran `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` ourselves.

| Request | HTTP | Body |
|---|---|---|
| `GET /rest/v1/products?select=*&limit=3` | **401** | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT SELECT ON public.products TO anon;","message":"permission denied for table products"}` |
| `GET /rest/v1/categories?select=*&limit=3` | **401** | same, with `categories` |
| `GET /rest/v1/alembic_version?select=*&limit=3` | **401** | same, with `alembic_version` |
| `POST /rest/v1/products` `{"sku":"HACK-ANON","name":"hack","category_id":1,...}` | **401** | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT SELECT, INSERT ON public.products TO anon;","message":"permission denied for table products"}` |
| `POST /rest/v1/categories` `{"name":"HACK-ANON",...}` | **401** | same, with `categories` |

After the POSTs: `SELECT count(*) FROM products WHERE sku ILIKE '%HACK%'` returned 0 and no `HACK` category exists. No HACK rows remain.

### The three options

| Option | Anon read `products` | Anon insert `products` | Anon read `alembic_version` | Status |
|---|---|---|---|---|
| (i) Data API disabled, nothing else | **To be confirmed by the human** (expected: no PostgREST endpoint, so an error status; exact code and body not known) | same | same | not testable by an agent |
| (ii) RLS enabled, no policies | 401 `42501` (measured, see above) | 401 `42501` (measured) | 401 `42501` (measured) | measured, but see the caveat below |
| (iii) Both | Expected the same as (i) | Expected the same as (i) | Expected the same as (i) | to be confirmed by the human |

**Caveat: the legacy-style comparison was not run.** To get the classic outcome of (ii) (`200 []` for reads and `401 ... new row violates row-level security policy` for inserts), anon needs `SELECT`/`INSERT` grants. And to show an unprotected baseline (no RLS, `200` with rows, `201` on insert), RLS must be off. I tried to run that simulation (temporarily `DISABLE ROW LEVEL SECURITY` + `GRANT ... TO anon`). The permission system denied it, correctly, because it deliberately opens an unprotected state on a live project. I did not work around it. If the human wants that comparison, it needs an explicit go-ahead, or a throwaway Supabase project. Without it, the unprotected response is UNVERIFIED (expected: `200` with the rows, and `201` for the POST).

### App role with RLS on (measured)

Connected through the transaction pooler as `postgres.<project-ref>` with RLS on:
```text
read products: 10
INSERT INTO categories(id, name, ...) VALUES (900, ...)  ok
UPDATE categories ... WHERE id=900                        ok
rows visible after write: 1
DELETE ... WHERE id=900                                   1 row deleted
```
The seed (`--reset`, deletes and inserts), the Alembic upgrade/downgrade (including writes to `alembic_version`) and the Cloud Run `/probe` all ran with RLS on. `postgres` has `rolbypassrls = true` and owns the tables. **The app role is unaffected by RLS.**

### Recommendation

**Option (iii), as 010 proposes, with one change to the details: do not rely on Supabase's defaults.**
1. A Postgres-only Alembic migration (a no-op on SQLite) that runs `ALTER TABLE <t> ENABLE ROW LEVEL SECURITY` for every table in `public`, including `alembic_version`. Reason: the `ensure_rls` trigger and the restricted default privileges are project settings. They exist on this project, but a differently-configured project, a re-created project or a CI container won't have them. The `ENABLE` is idempotent and was proven harmless to the owner.
2. UNVERIFIED hardening suggestion: in the same migration, `REVOKE ALL ON TABLE <t> FROM anon, authenticated`, guarded with `IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')`, because `anon` does not exist in a vanilla CI Postgres. Not run in the spike.
3. A CI test on the Postgres service container: every table in `public` has `relrowsecurity = true`. It is meaningful only on vanilla Postgres (where no event trigger helps), and it catches future tables that forget to enable RLS.
4. Disable the Data API in the Supabase dashboard as the second layer (human step, below).

### Human step: disable the Data API (to be confirmed by the human)

UI paths change. The first path is UNVERIFIED: Supabase Dashboard > the project > **Project Settings** > **Data API** (older UIs: Settings > API) > turn off "Enable Data API" > Save.

Then run this and paste the output into the Jira ticket. We expect an error status and not `401 42501` (exact code and body to be confirmed by the human):
```bash
curl -s -i "https://<project-ref>.supabase.co/rest/v1/products?select=*&limit=3" -H "apikey: <ANON_KEY>"
```
Also confirm, after disabling, that the app still works (the pooler is not part of the Data API) with `curl https://<service-url>/api/health`.

### `curl` for QA in 010

```bash
# Read (expected today: HTTP 401, body code 42501 "permission denied for table products")
curl -s -w "\nHTTP %{http_code}\n" "https://<project-ref>.supabase.co/rest/v1/products?select=*&limit=3" -H "apikey: <ANON_KEY>"

# Insert (expected: HTTP 401, code 42501; never 201)
curl -s -w "\nHTTP %{http_code}\n" -X POST "https://<project-ref>.supabase.co/rest/v1/products" \
  -H "apikey: <ANON_KEY>" -H "Content-Type: application/json" -H "Prefer: return=representation" \
  -d '{"sku":"HACK-1","name":"x","category_id":1,"created_at":"2026-01-01T00:00:00","updated_at":"2026-01-01T00:00:00"}'
```
Run it for `products`, `categories` and `alembic_version`. QA step S9 (no HACK row) stays the same. We tested with `apikey` only, with the new-style publishable key (`sb_publishable_...`). For the legacy JWT-style anon key, both `apikey` and `Authorization: Bearer <key>` are the usual form (UNVERIFIED here). With a publishable key, a `Bearer` header with the same value may be rejected (UNVERIFIED), so 010's A16/A17 should send `apikey` only.

## 5. Region recommendation

Supabase project: AWS **us-east-2 (Ohio)**. Measured from Cloud Run (section 2):

| Pair | Reused-connection `SELECT 1` p50, transaction / session | New-connection total |
|---|---|---|
| GCP us-east5 (Columbus) <-> AWS us-east-2 | 24.2 ms / 23.7 ms | about 115-140 ms |
| GCP us-east4 (N. Virginia) <-> AWS us-east-2 | 21.5 ms / 16.4 ms | about 105-142 ms |

**Recommendation: GCP `us-east4` with Supabase `us-east-2`.** On a map, `us-east5` (Columbus, Ohio) is the same metro, and `us-east4` is the nearer-in-theory neighbour of AWS `us-east-1`. But the measurement favours `us-east4` by 3-7 ms per query and the difference on new connections is within noise. Both are fine. The difference is small enough that either choice is acceptable, so the human decides. Use the same region for the Artifact Registry repo, the service, the jobs and Cloud Scheduler if used. If the human has not yet created the Supabase project, `us-east-1` (N. Virginia) with `us-east4` is the pair the 009 spec suggested. It was not measured.

## 6. Free-tier pause (UNVERIFIED: not tested, this is from general knowledge; check the current Supabase docs before relying on it)

- **Rule:** free-plan projects are paused automatically after about **7 days of inactivity**. Source: Supabase docs and pricing page ("Free projects are paused after 1 week of inactivity"). Not re-checked on 2026-11-25.
- **Does pooler traffic count as activity?** UNVERIFIED. The docs speak of "inactivity" without defining it. Reports suggest that real database or API requests count and a bare TCP check does not. A `SELECT 1` through the pooler is the most likely thing to count. Nobody should rely on it before testing it on a real pause cycle. The mitigation below sends a real DB query (`SELECT 1`) through the pooler. If it turns out that only Data API traffic counts, the keep-alive would need a second call, and an anon read is blocked (401), so it might not count either. The first real pause is the test.
- **What the app returns while paused:** UNVERIFIED. The pooler cannot reach the database, so psycopg raises `OperationalError` on connect (probably a "tenant or user not found" or connection-refused message). With 010 AC8, `/api/health` returns `503 {"status":"error",...}` and every data route returns a 5xx. The static UI still loads.
- **Restore:** Supabase Dashboard > the project > **Restore project** (UNVERIFIED label). It takes a few minutes. Restoring is possible for a limited time after the pause (about 90 days: UNVERIFIED). After that only a downloaded backup remains. After a restore, `/api/health` returns 200 again with no redeploy, because `NullPool` has no stale connections. The data is kept.
- **Recommended mitigation: a GitLab scheduled pipeline** that runs one tiny job, `keepalive`, `curl -fsS https://<staging-url>/api/health`, every 3 days. Reasons: no new GCP API, service account or Cloud Scheduler quota. It reuses the repo and CI already in 010. `/api/health` runs `SELECT 1`, which starts Cloud Run and talks to the DB. Plus a documented manual restore in `docs/deploy/staging.md`.

  Setup:
  1. GitLab > Build > Pipeline schedules > New schedule: description `staging keep-alive`, cron `0 6 */3 * *`, target branch `main`, active.
  2. In `.gitlab-ci.yml`, add the job below, and make the other jobs skip schedules (`rules: - if: $CI_PIPELINE_SOURCE != "schedule"`).
     ```yaml
     keepalive:
       image: curlimages/curl:8.11.1
       rules:
         - if: $CI_PIPELINE_SOURCE == "schedule"
       script:
         - curl -fsS --retry 3 --retry-delay 20 "$STAGING_URL/api/health"
     ```
  3. Add the CI variable `STAGING_URL` (not secret).
  - `*/3` in cron restarts at the start of each month, so the longest gap is about 4 days: well below 7. A paid plan is not needed.
  - Alternative (not recommended): Cloud Scheduler HTTP job, which needs one more API and a service account. It does not fit the "approved GCP resources" set.

## 7. Postgres major version

`SHOW server_version` returned **17.12**. Use `postgres:17` for the CI service container, for the local `docker run` in 010's QA steps, and a matching `pg_dump` 17 client (`postgresql-client-17`) for backups. Supabase upgrades minor versions on its own; the major is stable until the human upgrades the project.

## 8. Human setup checklist for slice 010

Order matters. Replace the placeholders. Where a command was run in the spike it says **(run in spike)**. Everything else is UNVERIFIED (it was out of the approved scope, in particular all WIF steps). Choose the region first (section 5): `<region>` below is `us-east4`.

### 8.1 Supabase (console, human)
1. Create the project at https://supabase.com/dashboard: region **East US (Ohio) = AWS us-east-2**, a generated alphanumeric database password (save it in a password manager). Plan: Free.
2. Project Settings > Data API (or API): **disable the Data API** (see section 4, "to be confirmed"). Do this after the first deploy, so you can compare responses before and after.
3. Open **Connect**: copy the **Transaction pooler** string (port 6543) and the **Session pooler** string (port 5432). Add `?sslmode=require` to both. Paste them only into Secret Manager (8.4), never into chat or files.
4. Note the anon/publishable key, only for QA's anon test (section 4).

### 8.2 GCP project, billing and APIs
```bash
gcloud auth login
gcloud config set project <project-id>
# Billing: console > Billing > link a billing account to <project-id>   (human, console)
gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  iam.googleapis.com cloudresourcemanager.googleapis.com --project <project-id>
```
`run`, `artifactregistry`, `secretmanager` and `iamcredentials` were enabled in the spike. `sts` and `cloudresourcemanager` are UNVERIFIED but needed for WIF and the IAM commands. `cloudbuild` is **not** needed if GitLab builds the image with Docker (it is only needed for `gcloud builds submit`, which was used in the spike).

### 8.3 Artifact Registry
```bash
gcloud artifacts repositories create cpq --repository-format=docker --location=<region> --project <project-id>   # (run in spike with name cpq-spike)
```

### 8.4 Service accounts and Secret Manager
```bash
P=<project-id>; R=<region>
gcloud iam service-accounts create cpq-ci-deployer --display-name="CPQ CI deployer" --project $P   # (run in spike for the other two)
gcloud iam service-accounts create cpq-runtime     --display-name="CPQ runtime"     --project $P
gcloud iam service-accounts create cpq-migrator    --display-name="CPQ migrator"    --project $P

# Secrets: pipe from a variable or a file, never put the literal on the command line
printf %s "$DATABASE_URL"           | gcloud secrets create cpq-staging-database-url           --data-file=- --replication-policy=automatic --project $P   # (run in spike)
printf %s "$MIGRATION_DATABASE_URL" | gcloud secrets create cpq-staging-migration-database-url --data-file=- --replication-policy=automatic --project $P

# Accessor bindings at SECRET level only (verified: the service and the job ran with no project-level roles)
gcloud secrets add-iam-policy-binding cpq-staging-database-url           --member=serviceAccount:cpq-runtime@$P.iam.gserviceaccount.com  --role=roles/secretmanager.secretAccessor --project $P   # (run in spike)
gcloud secrets add-iam-policy-binding cpq-staging-database-url           --member=serviceAccount:cpq-migrator@$P.iam.gserviceaccount.com --role=roles/secretmanager.secretAccessor --project $P   # reseed job
gcloud secrets add-iam-policy-binding cpq-staging-migration-database-url --member=serviceAccount:cpq-migrator@$P.iam.gserviceaccount.com --role=roles/secretmanager.secretAccessor --project $P   # (run in spike)

# CI deployer (UNVERIFIED: not run in the spike; the spike ran as project owner)
gcloud artifacts repositories add-iam-policy-binding cpq --location=$R --member=serviceAccount:cpq-ci-deployer@$P.iam.gserviceaccount.com --role=roles/artifactregistry.writer --project $P
gcloud projects add-iam-policy-binding $P --member=serviceAccount:cpq-ci-deployer@$P.iam.gserviceaccount.com --role=roles/run.admin --condition=None
gcloud iam service-accounts add-iam-policy-binding cpq-runtime@$P.iam.gserviceaccount.com  --member=serviceAccount:cpq-ci-deployer@$P.iam.gserviceaccount.com --role=roles/iam.serviceAccountUser --project $P
gcloud iam service-accounts add-iam-policy-binding cpq-migrator@$P.iam.gserviceaccount.com --member=serviceAccount:cpq-ci-deployer@$P.iam.gserviceaccount.com --role=roles/iam.serviceAccountUser --project $P
```
Corrections to the spec's role list, based on the spike:
- `cpq-ci-deployer` needs `iam.serviceAccountUser` on **both** `cpq-runtime` **and** `cpq-migrator`, because it deploys Cloud Run Jobs that run as `cpq-migrator`.
- `cpq-runtime` needs only `secretAccessor` on its one secret (verified). No project-level role.
- `cpq-migrator` needs `secretAccessor` on both secrets (verified for the migration secret; the reseed use of `database-url` is the same mechanism).
- `roles/run.admin` as a project role is broad; it is what allows setting `allUsers` as invoker. A narrower custom role is possible but was not tested.
- The Cloud Run service agent pulled the image from Artifact Registry in the same project with no extra grant (verified).
- Public access: `gcloud run deploy ... --allow-unauthenticated` worked with no org-policy block (verified, as the project owner). It sets `allUsers` as `roles/run.invoker`.

### 8.5 Workload Identity Federation for GitLab (UNVERIFIED, not run: outside the approved scope of the spike)
```bash
P=<project-id>; PN=<project-number>      # gcloud projects describe $P --format='value(projectNumber)'
GITLAB_PATH=<group>/<project>            # exact path of the GitLab project (gitlab.com assumed; self-managed: use its URL as issuer)

gcloud iam workload-identity-pools create cpq-gitlab --location=global --display-name="CPQ GitLab" --project $P

gcloud iam workload-identity-pools providers create-oidc gitlab \
  --location=global --workload-identity-pool=cpq-gitlab --project $P \
  --issuer-uri="https://gitlab.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.project_path=assertion.project_path,attribute.ref=assertion.ref,attribute.ref_type=assertion.ref_type" \
  --attribute-condition="assertion.project_path == '$GITLAB_PATH' && assertion.ref == 'main' && assertion.ref_type == 'branch'"
# No --allowed-audiences: the default audience is the provider's full resource URL, used below.

gcloud iam service-accounts add-iam-policy-binding cpq-ci-deployer@$P.iam.gserviceaccount.com \
  --role=roles/iam.workloadIdentityUser --project $P \
  --member="principalSet://iam.googleapis.com/projects/$PN/locations/global/workloadIdentityPools/cpq-gitlab/attribute.project_path/$GITLAB_PATH"
```
In `.gitlab-ci.yml` (010 builds it):
```yaml
id_tokens:
  GCP_ID_TOKEN:
    aud: https://iam.googleapis.com/projects/<project-number>/locations/global/workloadIdentityPools/cpq-gitlab/providers/gitlab
script:
  - echo "$GCP_ID_TOKEN" > "$CI_PROJECT_DIR/.gcp_token"
  - gcloud iam workload-identity-pools create-cred-config "$GCP_WIF_PROVIDER" --service-account="$GCP_CI_SA" --credential-source-file="$CI_PROJECT_DIR/.gcp_token" --output-file="$CI_PROJECT_DIR/.gcp_cred.json"
  - gcloud auth login --cred-file="$CI_PROJECT_DIR/.gcp_cred.json"
  - gcloud auth configure-docker "$GCP_REGION-docker.pkg.dev" --quiet
```
`GCP_WIF_PROVIDER` is `projects/<project-number>/locations/global/workloadIdentityPools/cpq-gitlab/providers/gitlab`. Confirm the `aud` and the attribute names against the Google and GitLab docs when 010 is built: they are UNVERIFIED.

### 8.6 GitLab CI/CD variables (Settings > CI/CD > Variables; none are secret values; no JSON key)

| Variable | Example value | Notes |
|---|---|---|
| `GCP_PROJECT_ID` | `<project-id>` | |
| `GCP_REGION` | `us-east4` | |
| `GCP_WIF_PROVIDER` | `projects/<project-number>/locations/global/workloadIdentityPools/cpq-gitlab/providers/gitlab` | |
| `GCP_CI_SA` | `cpq-ci-deployer@<project-id>.iam.gserviceaccount.com` | |
| `AR_REPO` | `cpq` | image path `$GCP_REGION-docker.pkg.dev/$GCP_PROJECT_ID/$AR_REPO/cpq:$CI_COMMIT_SHORT_SHA` |
| `STAGING_URL` | `https://cpq-staging-<hash>-<region-code>.run.app` | for the keep-alive job (section 6) |

Mark variables "Protected" and run the deploy jobs only on `main` (a protected branch).

### 8.7 Cloud Run job and service shape verified in the spike
```bash
# Job: runs the real Alembic migration. Entry point is any script that sets CPQ_DATABASE_URL (spike) or reads MIGRATION_DATABASE_URL (010's env.py).
gcloud run jobs deploy cpq-migrate-staging --image <image> --region <region> --service-account cpq-migrator@<project-id>.iam.gserviceaccount.com \
  --set-secrets MIGRATION_DATABASE_URL=cpq-staging-migration-database-url:latest --max-retries 0 --command python --args=...
gcloud run jobs execute cpq-migrate-staging --region <region> --wait

# Service
gcloud run deploy cpq-staging --image <image> --region <region> --service-account cpq-runtime@<project-id>.iam.gserviceaccount.com \
  --set-secrets DATABASE_URL=cpq-staging-database-url:latest --max-instances 2 --allow-unauthenticated
```
Verified in the spike with the names `cpq-spike-*`: `--set-secrets` as env vars, `--max-instances 1`, `--allow-unauthenticated`, the job exit code 0 and its log lines through `gcloud logging read`. The job wrote its output to Cloud Logging; view it with `gcloud logging read 'resource.type=cloud_run_job AND resource.labels.job_name=<job>' --freshness=15m`.

### 8.8 Backup path (documentation only)
```bash
pg_dump --format=custom --no-owner --no-privileges "$MIGRATION_DATABASE_URL" -f cpq-$(date +%F).dump   # client major version 17
pg_restore --no-owner --no-privileges --dbname "$MIGRATION_DATABASE_URL" cpq-<date>.dump
```
UNVERIFIED (not run in the spike).

## 9. Impact on 010 (`docs/slices/010-deploy-catalog-to-staging.md`)

Changes the analyst should make before Gate 1. This spike did not edit 010.

1. **Header note ("Spike 009 dependency") and every "(from 009)" tag:** replace the placeholders with the concrete values from sections 1, 4, 5, 6 and 7, and remove the note.
2. **AC1 (DB URL selection):**
   - State that `postgres://` fails in SQLAlchemy 2.1 (`NoSuchModuleError`) and that the normaliser is mandatory. `postgresql://` happens to map to psycopg 3 in the pinned version.
   - Add a unit test for the normaliser (`postgres://`, `postgresql://`, `postgresql+psycopg://`, SQLite untouched).
   - Add "`?sslmode=require` is part of the secret value"; the pooler accepts non-TLS connections.
   - Contract table row for `DATABASE_URL` / `MIGRATION_DATABASE_URL`: use the formats in section 1.
3. **AC2 (Alembic URL):** the `%` -> `%%` escape in `env.py` is verified as required (an unescaped URL raises `ValueError`). Keep the existing test. Say that `db.py` needs no escape. Note that a spike alphanumeric password was used, so add a unit test with a `%`, `@`, `/` password. Recommend an alphanumeric password in the human checklist.
4. **AC4 (portable migrations):** add the verified expectations: `ux_categories_name_ci` is `CREATE UNIQUE INDEX ... USING btree (lower((name)::text))`; `'hardware'` vs `'Hardware'` is rejected with `UniqueViolation`; `downgrade base` then `upgrade head` works; `compare_metadata` against Postgres returns `[]` with **no** `IGNORED_INDEXES` entry. The Postgres drift test must not reuse the ignore list.
5. **AC5 (seed and sequences):** the bug is real. `last_value = 1, is_called = false` with max id 7 / 10, and the next insert fails with `duplicate key value violates unique constraint "categories_pkey"`. `seed.py` must call `setval(pg_get_serial_sequence(...), max(id))` for `categories` and `products`, on Postgres only. Add a test: seed twice, then insert through the API/service and expect id 8 (category) / 11 (product). The `setval` fix was proven in the spike.
6. **AC7 and QA steps A16, A17, S9, S13:**
   - Change the expected response from "an error status, or `200 []` under RLS only" to the measured one: **HTTP 401, body code `42501`, message `permission denied for table <t>`** for both GET and POST, on all three tables. This is the as-found state with RLS on and no anon grants. The `200 []` case belongs to projects where `anon` has grants; remove it or keep it as "other state".
   - Send `apikey` only in A16/A17 (tested form), not `Authorization: Bearer`.
   - Keep option (iii). Add to the contract: the RLS migration is explicit (it does not rely on the Supabase `ensure_rls` trigger), and optionally `REVOKE ALL ... FROM anon, authenticated` guarded by role existence (UNVERIFIED suggestion).
   - The CI RLS guard runs on the vanilla `postgres:17` container, where no trigger helps, so it is a real test. Add a note that on staging `relrowsecurity` is true because of both the migration and the trigger.
   - S13 (Data API disabled) stays a human step: the exact response is **to be confirmed by the human**. Leave a placeholder for the paste-in.
   - Add to AC7: "the app role (`postgres.<ref>`, owner, `rolbypassrls = true`) reads and writes normally" (verified).
7. **AC8 (health):** mention the connect cost (about 110-140 ms with `NullPool`), and that the first request after scale-to-zero took 1.4 s end to end. Don't set a tight latency threshold on `/api/health`. While the Supabase project is paused it returns 503.
8. **AC17 (pipeline):**
   - Postgres service image: **`postgres:17`**. Update every other mention (A-steps `docker run ... postgres:17`).
   - Add the `keepalive` job on schedule, and `rules` so the other jobs skip scheduled pipelines.
   - The image is built with Docker in GitLab: the `cloudbuild` API and `gcloud builds submit` are not needed. (If GitLab can't run Docker-in-Docker, Cloud Build is the fallback and needs the extra IAM grants described below.)
9. **AC19 (keyless auth + secrets):** use the corrected SA roles of 8.4: `cpq-ci-deployer` needs `serviceAccountUser` on both `cpq-runtime` and `cpq-migrator`; secret accessor bindings are at **secret** level; `cpq-runtime` needs no project role. WIF attribute condition: project path, `main`, branch. State that the spike did not run the WIF steps, so the first pipeline run is their test.
10. **AC20 (service settings):**
    - Region from section 5.
    - `max-instances = 2` is safe against the pooler limit of about 200 clients (measured: 216 of 250 got through; the rest failed with `EMAXCONN`). Optionally add `--concurrency 40`.
    - Add "no `EMAXCONN` under 100 concurrent requests" as a smoke test if the human wants one.
11. **AC21 (reseed + backup):**
    - The reseed job needs `cpq-migrator` access to **both** secrets (matches 8.4).
    - `pg_dump`/`pg_restore` commands in 8.8; `pg_dump` major version 17.
    - Replace "keep-alive mitigation (from 009)" with the GitLab scheduled pipeline from section 6, and the manual restore steps (UNVERIFIED labels stay until the first real pause).
12. **Data model / config table:** add a "Postgres-only migration `0002_enable_rls`" (a no-op on SQLite) for `categories`, `products`, `alembic_version`. Note `alembic_version` must be included, because it is in `public` and readable via the Data API.
13. **Open questions:**
    - Q1 (region): the answer is **GCP `us-east4` + Supabase `us-east-2` (Ohio)**; the human confirms. If the Supabase project already exists in us-east-2, no recreation is needed.
    - Q5 (env var rename): no objection from the spike. The spike used `CPQ_DATABASE_URL` because `env.py` reads it.
    - Q6 (Data API lock-down): answer with option (iii), as recommended in section 4.
    - New question: **is the per-request connect cost of `NullPool` (about 110-140 ms) acceptable on staging?** Default: yes.
    - New question: the human must run the "legacy-style" anon comparison (unprotected `200`/`201` baseline) if they want it for the record. It needs explicit approval or a throwaway project (section 4).
14. **Out of scope / risks:** record that free-tier pause rules and WIF commands are UNVERIFIED until the first real pause and first pipeline run.

## Prototype and cleanup

- Prototype: `spikes/009-deploy/` (`spike_app/` FastAPI app with `/health`, `/probe`, `/concurrency`; `run_migration.py`; `verify.py`; `seed_pg.sh`; `anon_matrix.sh`; `deploy.sh`; `Dockerfile`). Never imported by `backend/` or `frontend/`. `.env` is git-ignored and holds the only copy of the secrets.
- GCP resources created for the spike were all deleted at the end: 2 Cloud Run services, 3 Cloud Run Jobs, 2 secrets, the Artifact Registry repo and its images, 2 service accounts, the `gs://<project-id>_cloudbuild` bucket that `gcloud builds submit` creates on its own, and the 3 IAM bindings granted to the default compute SA so that Cloud Build could run (`storage.objectViewer` on the bucket, `artifactregistry.writer` on the repo, project `logging.logWriter`). The 5 APIs remain enabled. The Cloud Build job history (a few entries, no data) remains and can't be deleted.
- Supabase left in this state: migrated to `0001`, seeded (7 categories, 10 products), **RLS ON** for the 3 tables, no HACK rows. The `categories_id_seq` was moved to 8 and `products_id_seq` to 10 during the sequence experiment.
- Unverified or untested, in short: the legacy/unprotected anon baseline (blocked by the permission system), the Data API disabled response, free-tier pause rules, WIF commands, `ci-deployer` roles, a special-character password against the live pooler, DDL through the transaction pooler, a normal pool with `prepare_threshold=None`.
