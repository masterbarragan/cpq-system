---
id: 010
type: story
epic: Online deployment
title: Run the whole app from one container, on SQLite or Postgres
status: committed
approved_on: 2026-11-26
jira: PLAY-63
jira_epic: PLAY-60
depends_on: [001, 002, 009]
---

## User story
As a **catalog manager (and QA / the team that will deploy CPQ)**, I want the whole CPQ app (API, Swagger UI and the React screens) to run from one Docker container against either SQLite or a real Postgres database, so that what we test locally is exactly what slice 011 will deploy to staging on Supabase.

This slice adds no new business feature. It is vertical:
- **DB:** Postgres support (psycopg 3), portable migrations, an explicit Postgres-only RLS migration, a seed that keeps id sequences correct
- **API:** `/api/health` reports the DB and version; JSON 404s for unknown `/api` routes
- **UI:** the existing screens served by FastAPI from the built `frontend/dist`, with SPA fallback
- **Container:** a multi-stage `Dockerfile` + `.dockerignore`
- **Tests:** pytest SQLite + Postgres variants (Postgres when `CPQ_TEST_POSTGRES_URL` is set), the existing Vitest suite

Everything here is verified locally: `docker build` / `docker run` against SQLite and against a local `postgres:17` container. Nothing in this slice touches GCP, Supabase or GitLab (that is slice 011).

Values below come from spike 009 (`docs/spikes/009-cloud-run-supabase.md`, measured on 2026-11-25) unless marked **verify during build**.

## Acceptance criteria

### DB / configuration
- **AC1 (DB URL selection, normaliser, rename):**
  - Given `DATABASE_URL` is **unset**, When the app, the seed or Alembic starts, Then it uses SQLite `backend/cpq.db` (relative to `backend/`) exactly as today, and `GET /api/health` reports `"db": "sqlite"`.
  - Given `DATABASE_URL` is a Postgres URL in any of the forms `postgres://…`, `postgresql://…` or `postgresql+psycopg://…`, Then the app normalises it to `postgresql+psycopg://…` (psycopg 3) and creates the engine with `poolclass=NullPool` and `connect_args={"prepare_threshold": None}`, and `/api/health` reports `"db": "postgresql"`.
    - The normaliser is **mandatory**: with SQLAlchemy 2.1 a raw `postgres://` URL fails with `NoSuchModuleError: Can't load plugin: sqlalchemy.dialects:postgres` (measured in 009). `postgresql://` happens to map to psycopg 3 in the pinned version; normalising it anyway guards against older versions. SQLite URLs pass through untouched.
    - `prepare_threshold=None` is required: without it 64 of 480 concurrent iterations failed with `DuplicatePreparedStatement` through the Supabase transaction pooler; with it 0 of 480 (009 section 2).
    - Query parameters such as `?sslmode=require` are kept as-is. `?sslmode=require` is part of the staging secret value (011), because the Supabase pooler also accepts non-TLS connections. The local `postgres:17` container has no TLS, so local QA URLs omit it.
  - The env var `CPQ_DATABASE_URL` from slice 002 is **renamed** to `DATABASE_URL` everywhere (`db.py`, `alembic/env.py`, tests), with **no fallback alias**: Given only `CPQ_DATABASE_URL` is set (to a valid Postgres URL), Then the app ignores it and uses SQLite (`"db": "sqlite"`).
  - `psycopg[binary]` 3 is added to the runtime dependencies in `backend/pyproject.toml`.
  - _Coverage: API A1, A2, A3 · SQL S1, S2 · UI U1, U7_
- **AC2 (Alembic URL precedence + password escaping):**
  - `alembic upgrade head` uses `MIGRATION_DATABASE_URL` if set, otherwise `DATABASE_URL`, otherwise SQLite `backend/cpq.db`. The same normaliser as AC1 applies.
  - Given both are set and `DATABASE_URL` points at an unreachable host, When `alembic upgrade head` runs, Then it succeeds against `MIGRATION_DATABASE_URL` (proves precedence).
  - A percent-encoded password containing `@`, `/`, `:`, `%`, `#`, `?` works for the app **and** for Alembic. Example used in QA: password `p@ss/w:rd%#?`, encoded `p%40ss%2Fw%3Ard%25%23%3F` (`urllib.parse.quote(pw, safe="")`).
    - The existing `.replace("%", "%%")` in `alembic/env.py` is kept: it is **required** (an unescaped encoded URL raises `ValueError: invalid interpolation syntax`, measured in 009). `db.py` / `create_engine` need no escaping.
  - _Coverage: API A2 (the app with the special-char password) · SQL S3, S4 · UI U1 (the app works with the special-char password)_
- **AC3 (fail fast when a DB URL is required):** Given `CPQ_REQUIRE_DATABASE_URL=1` (011 sets this on the Cloud Run service and jobs):
  - and `DATABASE_URL` unset, When the app (uvicorn) or the seed starts, Then the process exits with a non-zero status and logs `DATABASE_URL is required but not set`.
  - and both `MIGRATION_DATABASE_URL` and `DATABASE_URL` unset, When `alembic upgrade head` runs, Then it exits non-zero and logs `MIGRATION_DATABASE_URL or DATABASE_URL is required but not set`.
  - It never silently falls back to an ephemeral SQLite file inside the container.
  - _Coverage: API A4, A5 (process exit; the port then refuses connections) · SQL: n/a (no DB is opened; that is the point) · UI U8 (nothing is served)_
- **AC4 (portable migrations + money-type guard):** Given an empty Postgres 17 DB, When `alembic upgrade head` runs, Then:
  - it succeeds, and `alembic_version.version_num` equals the repo's single head: **`0002`** today (`0001_catalog_initial` + this slice's `0002_enable_rls`; if another slice's migration lands first, the RLS revision takes the next free number and QA uses `alembic heads` output)
  - `ux_categories_name_ci` exists as `CREATE UNIQUE INDEX ux_categories_name_ci ON public.categories USING btree (lower((name)::text))`, and inserting `'hardware'` when `'Hardware'` exists is rejected with `UniqueViolation` on `ux_categories_name_ci`
  - `alembic downgrade base` followed by `alembic upgrade head` also succeeds; after the downgrade only `alembic_version` remains in `public`
  - `compare_metadata` against Postgres (`compare_type=True`) returns `[]` with **no** `IGNORED_INDEXES` entry (the Postgres drift test must not reuse the SQLite ignore list; the SQLite drift test keeps its list as a harmless guard)
  - **Money-type guard:** a pytest guard fails if any model column is `Float` / `REAL` / `DOUBLE`, or any `Numeric` column is not `Numeric(18, 4)`. Today the catalog has no money columns (prices live only in price books, 002 Decision 3), so it passes with zero numeric columns, and `information_schema` shows 0 `numeric` / `real` / `double precision` columns in `public`.
  - The Postgres variants of the drift, migration, seed and RLS tests carry the pytest marker `postgres`. They run when `CPQ_TEST_POSTGRES_URL` is set, and are reported **skipped** with reason `CPQ_TEST_POSTGRES_URL not set` otherwise. (Making them fail instead of skip in CI, `CPQ_REQUIRE_PG_TESTS=1`, is slice 011.)
  - _Coverage: API A6 (the app reads the migrated schema) · SQL S3, S5, S6, S7, S8, S15, S16 · UI U1_
- **AC5 (explicit RLS migration + guard):**
  - Migration `0002_enable_rls`, **Postgres only** (a no-op on SQLite): upgrade runs `ALTER TABLE <t> ENABLE ROW LEVEL SECURITY` for `categories`, `products` and `alembic_version`; downgrade runs `DISABLE ROW LEVEL SECURITY` on the same tables.
  - It is explicit and does not rely on Supabase's `ensure_rls` event trigger or its restricted default privileges (project settings that a re-created project or a vanilla Postgres won't have, 009 section 4).
  - A pytest guard (marker `postgres`) asserts that **every** table in `public` has `pg_class.relrowsecurity = true` after `upgrade head`. On a vanilla `postgres:17` (no event trigger) this is a real test. Every later migration that creates a table must also enable RLS, or this guard fails.
  - The app still reads and writes normally with RLS on: it connects as the table owner (locally the `postgres` superuser; on Supabase `postgres.<project-ref>`, owner with `rolbypassrls = true`, verified in 009).
  - On SQLite, `upgrade head` reaches the same head revision and changes nothing else.
  - _Coverage: API A6 (reads still work with RLS on) · SQL S9, S10, S11 · UI U1_
- **AC6 (seed on Postgres keeps sequences right):** Given a migrated Postgres DB, When `python -m app.seed --reset` runs twice in a row, Then:
  - there are exactly 7 categories and 10 products with the same ids, SKUs and active flags as slice 002, no duplicates and no orphans
  - on Postgres only, the seed runs `SELECT setval(pg_get_serial_sequence('<t>', 'id'), (SELECT MAX(id) FROM <t>))` for `categories` and `products`, so `categories_id_seq` = `7 | t` and `products_id_seq` = `10 | t` (`last_value | is_called`), and the next insert gets id **8** (category) / **11** (product) instead of `duplicate key value violates unique constraint "categories_pkey"` (the bug measured in 009: `last_value = 1, is_called = false`)
  - with `--reset --empty` (0 products), the products sequence is set with `setval(..., 1, false)`, so the next product id is 1
  - on SQLite, behaviour is unchanged
  - _Coverage: API A6, A7 · SQL S12, S13, S14 · UI U1_

### API / serving
- **AC7 (health):** `GET /api/health` runs `SELECT 1` and returns:
  - `200 {"status": "ok", "db": "<sqlite|postgresql>", "version": "<CPQ_VERSION>"}`
  - `503 {"status": "error", "db": "postgresql", "version": "<CPQ_VERSION>"}` when the DB is unreachable, within 10 s (no tighter latency limit: with `NullPool` every request pays a connect, about 110-140 ms on Supabase, and a cold start took 1.4 s in 009)
  - `version` comes from `CPQ_VERSION` (an image build arg; 011 passes `CI_COMMIT_SHORT_SHA`). Default `"dev"` when unset.
  - The body never contains a host, user, password or URL.
  - `db` and `version` are additive to slice 002's `{"status": "ok"}` (002's QA A1 already checks only `status`).
  - _Coverage: API A1, A2, A3, A8 · SQL: n/a (`SELECT 1` leaves no rows; S1 checks the same DB) · UI: n/a (no screen shows health; U1 shows the app is up)_
- **AC8 (API routes unchanged, JSON 404s, proxy headers):** In the container:
  - every existing `/api/...` route answers as in its slice spec (e.g. `GET /api/products` → `200`, `total: 10` after seeding); `/docs` and `/openapi.json` stay available
  - `GET /api/does-not-exist`, `GET /api/product` and `GET /api` return `404`, `Content-Type: application/json`, body `{"detail":"Not Found"}`, never `index.html`, even with `Accept: text/html`
  - `GET /api/products/` (trailing slash) returns `307` with `Location: http://localhost:8080/api/products`; with header `X-Forwarded-Proto: https` the `Location` is `https://localhost:8080/api/products` (uvicorn runs with `--proxy-headers --forwarded-allow-ips="*"`, so redirects behind Cloud Run's TLS proxy use `https://`). The SPA catch-all never swallows `/api/*`.
  - _Coverage: API A6, A9, A10, A11, A12 · SQL S12 (the data behind A6) · UI U5 (Swagger UI)_
- **AC9 (static + SPA fallback + cache headers):** Given `CPQ_STATIC_DIR` points at a built `dist/` (in the image: `/app/frontend/dist`):
  - `GET /`, `/catalog`, `/price-books`, `/pricing` and any other non-`/api` path **without** a file extension (e.g. `/catalog/anything`) return `200`, `Content-Type: text/html; charset=utf-8`, `Cache-Control: no-cache`, and the `index.html` body (contains `<div id="root"></div>` and the inline theme script reading `cpq.theme`)
  - `GET /assets/<existing hashed file>` returns the file with its content type and `Cache-Control: public, max-age=31536000, immutable`
  - a missing path **with** a file extension (`/assets/missing-abc123.js`, `/favicon.ico`) returns `404` and not `index.html`
  - route order: `/api` router → FastAPI docs → `/assets` static → catch-all GET fallback
  - _Coverage: API A13, A14, A15, A16 · SQL: n/a (no DB involved in static serving) · UI U2, U3_
- **AC10 (local dev unchanged, outside Docker):**
  - Given `CPQ_STATIC_DIR` is unset, Then uvicorn on :8000 serves only `/api`, `/docs`, `/openapi.json` (`GET http://localhost:8000/catalog` → `404 {"detail":"Not Found"}`), and the Vite dev server on :5173 with its `/api` proxy works exactly as in 002.
  - Given `CPQ_STATIC_DIR=../frontend/dist` after `npm run build`, Then `http://localhost:8000/price-books` serves the app as in AC9.
  - With `DATABASE_URL` unset, local dev still reads and writes `backend/cpq.db`.
  - _Coverage: API A17, A18 · SQL S17 · UI U9, U10_

### Container
- **AC11 (multi-stage image):** A `Dockerfile` and `.dockerignore` at the repo root:
  - Stage 1 (`node`): `npm ci` then `npm run build` in `frontend/`. Stage 2 (`python:3.12-slim`): `uv sync --frozen --no-dev` into `/app/backend/.venv`, app code in `/app/backend` (the `WORKDIR`), `dist/` copied to `/app/frontend/dist`; `ENV CPQ_STATIC_DIR=/app/frontend/dist`; build arg `CPQ_VERSION` (default `dev`) exported as env.
  - Runs as a non-root user `cpq`, uid `10001`, who can write `/app/backend` (so the SQLite fallback works in a local container).
  - `CMD` only, no `ENTRYPOINT`: `uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080} --proxy-headers --forwarded-allow-ips="*"`. `alembic` and `python` are on `PATH`, so a job can replace the command (`alembic upgrade head`, `python -m app.seed --reset`).
  - `.dockerignore` excludes at least `**/node_modules`, `**/.venv`, `backend/cpq.db`, `**/__pycache__`, `.git`, `spikes/`, `.env*`. The image contains no `cpq.db`, no `node_modules` and no dev dependencies (`pytest` not importable), and no `DATABASE_URL` / `MIGRATION_DATABASE_URL` in its env or history.
  - _Coverage: API A19 (`$PORT`), A8 (build arg) · SQL S18, S19, S20 (image inspection commands) · UI U1 (the image serves the app)_

### UI (existing screens, from the container)
- **AC12 (catalog from the container):** Given the Postgres-backed container on `http://localhost:8080` (and the SQLite one on `http://localhost:8081`), both seeded:
  - opening `/` redirects to `/catalog` with H1 "Catalog", "10 products", 10 rows from `CAB-CAT6A-50` to `UPS-3KVA-RM`, `SRV-EDGE-02` and `UPS-3KVA-RM` "Inactive" (same as 002 AC2/AC3)
  - opening `/price-books` directly or pressing F5 on it loads "Price books" with step 02 `aria-current="step"`, no 404 page, no blank screen; same for `/pricing` and `/catalog`
  - with the browser preferring **light** and no `cpq.theme` stored, reloading `/catalog` under "Slow 4G" throttling paints light from the first frame (002 AC5a); Manrope and DM Mono load from `/assets/*.woff2` on the same origin, with no third-party font request; the console has no 404 and no CSP error
  - axe DevTools reports 0 violations on `/catalog` (dark/compact), as in 002 AC9; the existing Vitest + `vitest-axe` suite stays green
  - _Coverage: API A6 (data behind the table) · SQL S12 · UI U1, U2, U3, U4, U6, U7_

## Pricing examples
Not applicable: no pricing behaviour. AC4's guard keeps future money columns at `Numeric(18, 4)`.

## Data model changes
- **No new business tables or columns.**
- **Migration `0002_enable_rls`** (next free revision at build time), Postgres only: `ENABLE ROW LEVEL SECURITY` on `categories`, `products`, `alembic_version` (`alembic_version` is in `public` and would be reachable through the Supabase Data API, so it is included). Downgrade disables it. No-op on SQLite.
- **Seed:** on Postgres, after inserting the fixed ids, `setval(pg_get_serial_sequence('<t>', 'id'), MAX(id))` for `categories` and `products`; on an empty table `setval(..., 1, false)`. The seed uses the app's `SessionLocal`, so it gets the AC1 engine settings.
- **Dependency:** `psycopg[binary]` 3 in `backend/pyproject.toml` (runtime group).
- **Environment variables:**

| Var | Purpose | Unset means |
|---|---|---|
| `DATABASE_URL` | App + seed DB. Staging form (011): `postgresql://postgres.<project-ref>:<password-urlencoded>@aws-0-us-east-2.pooler.supabase.com:6543/postgres?sslmode=require` (transaction pooler). Normalised to `postgresql+psycopg://…` | SQLite `backend/cpq.db` |
| `MIGRATION_DATABASE_URL` | Alembic only (takes precedence over `DATABASE_URL`). Staging form: same as above with port **5432** (session pooler) | Alembic uses `DATABASE_URL`, then SQLite |
| `CPQ_REQUIRE_DATABASE_URL` | `1` = AC3 fail-fast | no fail-fast (local dev) |
| `CPQ_STATIC_DIR` | Built `dist/` to serve (image: `/app/frontend/dist`) | no static serving |
| `CPQ_VERSION` | `version` in `/api/health` (image build arg) | `dev` |
| `CPQ_TEST_POSTGRES_URL` | pytest only: Postgres for the `postgres`-marked tests | those tests are skipped |

`CPQ_DATABASE_URL` is removed.

## API contract

`GET /api/health`
```json
200 {"status": "ok", "db": "postgresql", "version": "qa-local"}
200 {"status": "ok", "db": "sqlite", "version": "dev"}
503 {"status": "error", "db": "postgresql", "version": "qa-local"}
```

Unknown API route (`GET /api/does-not-exist`, `GET /api/product`, `GET /api`), any `Accept` header:
```json
404 {"detail": "Not Found"}
```

Static / SPA, only when `CPQ_STATIC_DIR` is set:

| Request | Status | Body | Headers |
|---|---|---|---|
| `GET /`, `/catalog`, `/price-books`, `/pricing`, any non-`/api` path without a file extension | 200 | `dist/index.html` | `Content-Type: text/html; charset=utf-8`, `Cache-Control: no-cache` |
| `GET /assets/<existing file>` | 200 | file | content type by extension, `Cache-Control: public, max-age=31536000, immutable` |
| `GET /assets/<missing>`, `/favicon.ico` (missing, with extension) | 404 | not `index.html` | |
| `GET /docs`, `/openapi.json` | 200 | Swagger UI / schema (`"title":"CPQ API"`) | |
| `GET /api/products/` | 307 | | `Location: <scheme>://<host>/api/products`, scheme `https` when `X-Forwarded-Proto: https` |

All other `/api/*` contracts stay as defined in their own slices.

## UI
No new screens and no frontend code changes. The API client already calls relative `/api/...`. The existing screens are served by FastAPI from the container (AC9, AC12).

## QA test steps

**Setup** (PowerShell, Docker Desktop running, from the repo root). This is the whole environment; nothing else is needed.
```powershell
# 1. Build the image (version tag makes AC7 checkable)
docker build -t cpq:local --build-arg CPQ_VERSION=qa-local .

# 2. Local Postgres 17 with a special-character password (AC2)
docker network create cpq-qa
docker run -d --name cpq-pg --network cpq-qa -p 5433:5432 -e 'POSTGRES_PASSWORD=p@ss/w:rd%#?' postgres:17
docker exec cpq-pg pg_isready -U postgres          # repeat until "accepting connections"
docker exec cpq-pg createdb -U postgres cpq_test   # separate DB for pytest

# URL forms (password p@ss/w:rd%#? percent-encoded). Each form is used once, so all three are exercised (AC1).
$PG_A = 'postgres://postgres:p%40ss%2Fw%3Ard%25%23%3F@cpq-pg:5432/postgres'            # app
$PG   = 'postgresql://postgres:p%40ss%2Fw%3Ard%25%23%3F@cpq-pg:5432/postgres'          # alembic
$PG_P = 'postgresql+psycopg://postgres:p%40ss%2Fw%3Ard%25%23%3F@cpq-pg:5432/postgres'  # seed
$PGH  = 'postgresql://postgres:p%40ss%2Fw%3Ard%25%23%3F@localhost:5433/cpq_test'       # pytest, from the host

# 3. Migrate Postgres. DATABASE_URL points at a host that doesn't exist: success proves MIGRATION_DATABASE_URL wins (AC2)
docker run --rm --network cpq-qa -e "MIGRATION_DATABASE_URL=$PG" -e "DATABASE_URL=postgresql://nobody:x@does-not-exist:5432/x" cpq:local alembic upgrade head

# 4. Seed Postgres twice (AC6)
docker run --rm --network cpq-qa -e "DATABASE_URL=$PG_P" cpq:local python -m app.seed --reset
docker run --rm --network cpq-qa -e "DATABASE_URL=$PG_P" cpq:local python -m app.seed --reset

# 5. App on Postgres -> http://localhost:8080
docker run -d --name cpq-app-pg --network cpq-qa -p 8080:8080 -e "DATABASE_URL=$PG_A" -e CPQ_REQUIRE_DATABASE_URL=1 cpq:local

# 6. App on SQLite (no DATABASE_URL) -> http://localhost:8081
docker run -d --name cpq-app-sqlite -p 8081:8080 cpq:local
docker exec cpq-app-sqlite alembic upgrade head
docker exec cpq-app-sqlite python -m app.seed --reset

# 7. Automated Postgres tests (from backend/)
$env:CPQ_TEST_POSTGRES_URL = $PGH ; uv run pytest -m postgres -rs ; Remove-Item Env:CPQ_TEST_POSTGRES_URL
uv run pytest -m postgres -rs     # without the var
```
Expected for step 7: with the var, all `postgres` tests **passed**, 0 skipped (incl. drift with no ignore list, upgrade/downgrade/upgrade, seed twice + sequences, RLS guard). Without it, the same tests are **skipped** with reason `CPQ_TEST_POSTGRES_URL not set`.

URLs: app (Postgres) `http://localhost:8080`, app (SQLite) `http://localhost:8081`, Swagger `http://localhost:8080/docs`.
psql: `docker exec cpq-pg psql -U postgres -d postgres -At -c "<query>"` (local socket, no password).
SQLite inside the container: `docker cp cpq-app-sqlite:/app/backend/cpq.db $env:TEMP\cpq-container.db ; sqlite3 $env:TEMP\cpq-container.db "<query>"`.

Teardown: `docker rm -f cpq-app-pg cpq-app-sqlite cpq-pg ; docker network rm cpq-qa`.

### API
`curl.exe -i` in PowerShell. `$L` = `http://localhost:8080` (Postgres), `$Q` = `http://localhost:8081` (SQLite).

| # | AC | Request (method, URL, body) | Expected status | Expected response (key fields) |
|---|---|---|---|---|
| A1 | AC1, AC7 | `GET $Q/api/health` | 200 | `{"status":"ok","db":"sqlite","version":"qa-local"}` |
| A2 | AC1, AC2, AC7 | `GET $L/api/health` (app started with the `postgres://` form and the special-char password) | 200 | `{"status":"ok","db":"postgresql","version":"qa-local"}`; body contains no `cpq-pg`, `postgres:`, `p%40ss` or `5432` |
| A3 | AC1 (rename) | `docker run -d --name cpq-legacy --network cpq-qa -p 8083:8080 -e "CPQ_DATABASE_URL=$PG" cpq:local`, then `GET http://localhost:8083/api/health`, then `docker rm -f cpq-legacy` | 200 | `"db":"sqlite"` (the old variable is ignored) |
| A4 | AC3 | `docker run --rm -e CPQ_REQUIRE_DATABASE_URL=1 cpq:local ; $LASTEXITCODE` | (process) | log line `DATABASE_URL is required but not set`; `$LASTEXITCODE` is not `0`. Same for `docker run --rm -e CPQ_REQUIRE_DATABASE_URL=1 cpq:local python -m app.seed --reset` |
| A5 | AC3 | `docker run --rm -e CPQ_REQUIRE_DATABASE_URL=1 cpq:local alembic upgrade head ; $LASTEXITCODE` | (process) | log line `MIGRATION_DATABASE_URL or DATABASE_URL is required but not set`; exit code not `0` |
| A6 | AC4, AC5, AC6, AC8 | `GET $L/api/products` and `GET $Q/api/products` | 200 / 200 | `total` = 10; `items[0].sku` = `CAB-CAT6A-50`; `items[3].sku` = `SRV-EDGE-02`, `is_active:false`, `deactivated_at` not null; `items[9].sku` = `UPS-3KVA-RM` (on Postgres this runs with RLS on) |
| A7 | AC6 | `GET $L/api/products` after Setup step 4 (seed ran twice) | 200 | `total` = 10 (not 20); the 10 `items[].sku` values are all different; `items[].id` are exactly 1-10 |
| A8 | AC7 | `docker stop cpq-pg`, then `GET $L/api/health` (time it with `Measure-Command`), then `docker start cpq-pg` | 503 | `{"status":"error","db":"postgresql","version":"qa-local"}` in < 10 s; no host, user or password. After `docker start cpq-pg` + ~5 s, `GET $L/api/health` → 200 again with no container restart |
| A9 | AC8 | `GET $L/api/does-not-exist` with header `-H "Accept: text/html"` | 404 | `Content-Type: application/json`; body `{"detail":"Not Found"}`; no `<div id="root">` |
| A10 | AC8 | `GET $L/api/product` and `GET $L/api` | 404 / 404 | `{"detail":"Not Found"}` both, JSON |
| A11 | AC8 | `GET $L/api/products/` (no redirect follow) | 307 | `Location: http://localhost:8080/api/products` |
| A12 | AC8 | `GET $L/api/products/` with `-H "X-Forwarded-Proto: https"` | 307 | `Location: https://localhost:8080/api/products` |
| A13 | AC9 | `GET $L/price-books` | 200 | `Content-Type: text/html; charset=utf-8`; `Cache-Control: no-cache`; body contains `<div id="root"></div>` and `cpq.theme` |
| A14 | AC9 | `GET $L/`, `GET $L/catalog`, `GET $L/pricing`, `GET $L/catalog/anything` | 200 each | same `index.html` body as A13 (compare length) |
| A15 | AC9 | Copy one `/assets/index-*.js` path from A13's body; `GET $L/assets/<that file>` | 200 | `Content-Type: text/javascript` (or `application/javascript`); `Cache-Control: public, max-age=31536000, immutable` |
| A16 | AC9 | `GET $L/assets/missing-abc123.js` and `GET $L/favicon.ico` | 404 / 404 | body is not `index.html` (no `<div id="root">`) |
| A17 | AC10 | Outside Docker: from `backend/`, `uv run uvicorn app.main:app --port 8000` (no `CPQ_STATIC_DIR`, no `DATABASE_URL`); `GET http://localhost:8000/catalog` and `GET http://localhost:8000/api/health` | 404 / 200 | `{"detail":"Not Found"}` / `{"status":"ok","db":"sqlite","version":"dev"}` |
| A18 | AC10 | `npm run build` in `frontend/`; restart uvicorn with `$env:CPQ_STATIC_DIR="..\frontend\dist"`; `GET http://localhost:8000/price-books`, `GET http://localhost:8000/api/nope`; afterwards `Remove-Item Env:CPQ_STATIC_DIR` | 200 / 404 | `index.html` / `{"detail":"Not Found"}` |
| A19 | AC11 | `docker run -d --name cpq-port -p 9000:9000 -e PORT=9000 cpq:local`; `GET http://localhost:9000/api/health`; `docker rm -f cpq-port` | 200 | `"status":"ok"` (listens on `$PORT`). Note: SQLite health works without migrations because `SELECT 1` needs no tables |
| A20 | AC8 | `GET $L/docs` and `GET $L/openapi.json` | 200 / 200 | Swagger UI HTML; JSON with `"title":"CPQ API"` |

### Backend / SQL
psql = `docker exec cpq-pg psql -U postgres -d postgres -At -c "…"`. Run in order after Setup unless stated.

| # | AC | After step | Query / command (exact) | Expected rows / values |
|---|---|---|---|---|
| S1 | AC1 | A2 (wait 2 s after the response) | psql `SELECT COUNT(*) FROM pg_stat_activity WHERE datname = 'postgres' AND state = 'idle' AND pid <> pg_backend_pid();` | `0` (NullPool: the app keeps no idle pooled connection after a request) |
| S2 | AC1 | Setup | `sqlite3 $env:TEMP\cpq-container.db "SELECT COUNT(*) FROM products;"` (after the `docker cp` in Setup) | `10` (SQLite container really uses its own `cpq.db`) |
| S3 | AC2, AC4 | Setup step 3 | psql `SELECT version_num FROM alembic_version;` | exactly 1 row: `0002` (= `docker run --rm cpq:local alembic heads` output) |
| S4 | AC2 | Setup | `docker run --rm --network cpq-qa -e "DATABASE_URL=$PG" cpq:local alembic current` (only `DATABASE_URL`, special-char password) | prints `0002 (head)`; exit code 0 |
| S5 | AC4 | Setup | psql `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'categories' ORDER BY indexname;` | `categories_pkey | CREATE UNIQUE INDEX categories_pkey ON public.categories USING btree (id)` and `ux_categories_name_ci | CREATE UNIQUE INDEX ux_categories_name_ci ON public.categories USING btree (lower((name)::text))` |
| S6 | AC4 | Setup | psql `SELECT table_name, column_name, data_type, character_maximum_length FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('categories','products') ORDER BY table_name, ordinal_position;` | `categories`: `id integer`, `name character varying 60`, `created_at timestamp without time zone`. `products`: `id integer`, `sku character varying 20`, `name character varying 120`, `category_id integer`, `is_active boolean`, `created_at`/`updated_at`/`deactivated_at timestamp without time zone` |
| S7 | AC4 | Setup | psql `SELECT table_name, column_name, data_type, numeric_precision, numeric_scale FROM information_schema.columns WHERE table_schema = 'public' AND data_type IN ('numeric','real','double precision') ORDER BY 1, 2;` | 1 row: `price_book_entries | list_price | numeric | 18 | 4` (slice 017); any other row must also be `numeric | 18 | 4`, never `real` / `double precision` |
| S8 | AC4 | Setup | Run `uv run pytest -k "money_type_guard or drift" -rs` from `backend/` with `$env:CPQ_TEST_POSTGRES_URL = $PGH` | money-type guard passed; SQLite and Postgres drift tests passed (Postgres one with no ignore list) |
| S9 | AC5 | Setup | psql `SELECT c.relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname;` | `alembic_version|t`, `categories|t`, `products|t`. No row with `f` |
| S10 | AC5 | S9 | `docker run --rm --network cpq-qa -e "MIGRATION_DATABASE_URL=$PG" cpq:local alembic downgrade 0001`, then the S9 query; then `... alembic upgrade head` and the S9 query again | after downgrade: all three `f`, `alembic_version` = `0001`; after upgrade: all three `t`, `alembic_version` = `0002`. Data intact: `SELECT COUNT(*) FROM products;` → `10` |
| S11 | AC5 | Setup | `sqlite3 $env:TEMP\cpq-container.db "SELECT version_num FROM alembic_version; SELECT COUNT(*) FROM sqlite_master WHERE type='table';"` | `0002`; `3` tables (`alembic_version`, `categories`, `products`), the same as before the RLS revision (no-op on SQLite) |
| S12 | AC6 | Setup step 4 (seed ran twice) | psql `SELECT (SELECT COUNT(*) FROM categories), (SELECT COUNT(*) FROM products), (SELECT COUNT(DISTINCT sku) FROM products), (SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL);` and `SELECT sku FROM products WHERE is_active = false ORDER BY sku;` | `7|10|10|0`; `SRV-EDGE-02`, `UPS-3KVA-RM` |
| S13 | AC6 | S12 | psql `SELECT 'products', last_value, is_called FROM products_id_seq UNION ALL SELECT 'categories', last_value, is_called FROM categories_id_seq;` then `INSERT INTO categories (name, created_at) VALUES ('QA Temp', now()) RETURNING id;` then `INSERT INTO products (sku, name, category_id, is_active, created_at, updated_at) VALUES ('QA-TMP-1', 'QA temp', 1, true, now(), now()) RETURNING id;` | `products|10|t`, `categories|7|t`; then `8`; then `11` (no duplicate-key error). Then re-run Setup step 4 once: `SELECT COUNT(*) FROM products WHERE sku = 'QA-TMP-1';` → `0`, sequences back to `10|t` / `7|t` |
| S14 | AC6 | S13 | `docker run --rm --network cpq-qa -e "DATABASE_URL=$PG_P" cpq:local python -m app.seed --reset --empty`, then psql `SELECT COUNT(*), (SELECT last_value FROM products_id_seq), (SELECT is_called FROM products_id_seq) FROM products;` | `0|1|f`. Then re-run Setup step 4 and confirm S12 again |
| S15 | AC4 | after S14 | psql `INSERT INTO categories (name, created_at) VALUES ('hardware', now());` then `SELECT COUNT(*) FROM categories;` | `ERROR: duplicate key value violates unique constraint "ux_categories_name_ci"`; count `7` |
| S16 | AC4 | last (destructive) | `docker run --rm --network cpq-qa -e "MIGRATION_DATABASE_URL=$PG" cpq:local alembic downgrade base`; psql `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1;`; then Setup steps 3 and 4 again and the same query | after downgrade: only `alembic_version`. After upgrade + seed: `alembic_version`, `categories`, `products`; S3 and S12 pass again |
| S17 | AC10 | A17 | `sqlite3 backend/cpq.db "SELECT COUNT(*) FROM products; SELECT version_num FROM alembic_version;"` (after `uv run alembic upgrade head ; uv run python -m app.seed --reset` from `backend/`) | `10`; `0002` (local dev DB still at `backend/cpq.db`) |
| S18 | AC11 | Setup step 1 | `docker run --rm cpq:local sh -c "id -u; id -un; pwd; ls -a /app/backend; ls /app/frontend; ls /app/backend/.venv"` | `10001`; `cpq`; `/app/backend`; no `cpq.db` in the listing; `/app/frontend` lists only `dist`; `.venv` has `bin` (Linux venv built in the image, not a host `Scripts` venv) |
| S19 | AC11 | Setup step 1 | `docker run --rm cpq:local python -c "import pytest"` ; `docker run --rm cpq:local alembic --version` | `ModuleNotFoundError: No module named 'pytest'`; prints an Alembic version (on `PATH`) |
| S20 | AC11 | Setup step 1 | `docker image inspect cpq:local --format "{{json .Config.Env}} {{json .Config.Entrypoint}} {{json .Config.Cmd}}"` ; `docker history --no-trunc cpq:local` ; `Get-Content .dockerignore` | Env includes `CPQ_STATIC_DIR=/app/frontend/dist` and `CPQ_VERSION=qa-local`, no `DATABASE_URL`/`MIGRATION_DATABASE_URL`; Entrypoint `null`; Cmd runs uvicorn with `--proxy-headers`; history has no DB URL; `.dockerignore` lists the AC11 entries |

### UI
| # | AC | Steps (click-by-click, exact URL) | Expected on screen |
|---|---|---|---|
| U1 | AC1, AC2, AC4, AC5, AC6, AC11, AC12 | Open `http://localhost:8080/` | URL becomes `/catalog`; H1 "Catalog"; "10 products"; row 1 `CAB-CAT6A-50`, row 10 `UPS-3KVA-RM`; `SRV-EDGE-02` and `UPS-3KVA-RM` show "Inactive", the other 8 "Active" |
| U2 | AC9, AC12 | Type `http://localhost:8080/price-books` in a new tab, Enter, then F5 | app loads both times; H1 "Price books"; step 02 is the current pill (DevTools: `aria-current="step"`); no 404 page |
| U3 | AC9, AC12 | Repeat U2 for `/pricing` and `/catalog` | H1 "Pricing" / "Catalog" after reload |
| U4 | AC12 | DevTools: Application › clear site data; Rendering › `prefers-color-scheme: light`; Network › "Slow 4G"; Performance › record and reload `http://localhost:8080/catalog` | first painted frame in the filmstrip is light; theme chip reads "Light"; `<html data-theme="light">`. Network filtered by "Font": `manrope-*.woff2` and `dm-mono-*.woff2` from `localhost:8080/assets/`; no `fonts.googleapis.com` / `fonts.gstatic.com`. Console: no 404, no CSP error. Reset emulation and throttling afterwards |
| U5 | AC8 | Open `http://localhost:8080/docs` › `GET /api/products` › Try it out › Execute | response 200, `total: 10` |
| U6 | AC12 | Run axe DevTools on `http://localhost:8080/catalog` (dark/compact) | 0 violations |
| U7 | AC1, AC12 | Open `http://localhost:8081/catalog` (SQLite container) | same 10 rows as U1 |
| U8 | AC3 | Run `docker run -d --name cpq-fail -p 8082:8080 -e CPQ_REQUIRE_DATABASE_URL=1 cpq:local`; wait 5 s; `docker ps -a --filter name=cpq-fail` shows `Exited (1)` (or another non-zero code); open `http://localhost:8082/catalog`; then `docker rm cpq-fail` | browser shows "This site can't be reached" (nothing listening); no CPQ screen backed by a throwaway SQLite |
| U9 | AC10 | Outside Docker: uvicorn on :8000 (no `CPQ_STATIC_DIR`) + `npm run dev`; open `http://localhost:5173/catalog` | same table as 002; nothing changed for local dev |
| U10 | AC10 | With `CPQ_STATIC_DIR` set (A18 setup), open `http://localhost:8000/price-books` and reload | app loads on "Price books" from port 8000 |

## Automated tests (shipped in this slice)
- **pytest (always, SQLite):**
  - URL normaliser: `postgres://`, `postgresql://`, `postgresql+psycopg://` → `postgresql+psycopg://`; `sqlite:///…` untouched; query string (`?sslmode=require`) preserved
  - engine options for Postgres URLs: `NullPool`, `prepare_threshold=None`
  - `CPQ_DATABASE_URL` alone is ignored
  - Alembic URL precedence (`MIGRATION_DATABASE_URL` > `DATABASE_URL` > SQLite) and `%` → `%%` escaping with password `p@ss/w:rd%#?` (encoded `p%40ss%2Fw%3Ard%25%23%3F`) round-tripping to the exact password
  - AC3 fail-fast for app, seed and Alembic (exact messages)
  - health 200 (SQLite) and 503 with an unreachable Postgres URL (e.g. `postgresql://u:p@127.0.0.1:1/x`); body has no URL parts; `version` from `CPQ_VERSION`
  - static/SPA routing against a temp `dist/` (AC8, AC9: `Accept: text/html` on `/api/*`, missing assets, cache headers, trailing-slash redirect with `X-Forwarded-Proto`)
  - money-type guard (AC4)
- **pytest, marker `postgres`** (skipped unless `CPQ_TEST_POSTGRES_URL` is set):
  - drift test on Postgres with **no** ignore list, plus an explicit `pg_indexes` assertion for `lower((name)::text)`
  - `upgrade head` → `downgrade base` → `upgrade head`
  - seed `--reset` twice, sequences `10|t` / `7|t`, next insert through the service gets id 8 / 11; `--reset --empty` → next product id 1
  - RLS guard: every `public` table `relrowsecurity = true`
- **Vitest:** existing suite (incl. `vitest-axe`) unchanged and green.

## Definition of Done
- [ ] Migration + API + UI serving implemented, matching the contract (incl. `Dockerfile`, `.dockerignore`, env var rename)
- [ ] pytest (SQLite, and `-m postgres` against a local `postgres:17`) and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] `docker build` succeeds and Setup steps 1-7 run clean on a fresh machine with Docker
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Anything in GCP, Supabase or GitLab: `.gitlab-ci.yml`, WIF, Secret Manager, Cloud Run service/jobs, `staging:reseed`, keep-alive, `docs/deploy/staging.md`, the README staging URL, the Data API setting, and `CPQ_REQUIRE_PG_TESTS` (all slice 011).
- Running the Postgres tests by default locally (only when `CPQ_TEST_POSTGRES_URL` is set).
- A `REVOKE ALL … FROM anon, authenticated` in the RLS migration (an UNVERIFIED suggestion from 009; see Open questions).
- Login, auth, rate limiting, CSP or other security headers (a CSP would also need a hash for the inline theme script).
- Connection pooling beyond `NullPool`; latency tuning.
- Any new catalog, price book or pricing behaviour; any frontend code change.

## Open questions
1. **`REVOKE` hardening:** spike 009 suggests adding `REVOKE ALL ON TABLE <t> FROM anon, authenticated` to `0002_enable_rls`, guarded by `IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')` (the role doesn't exist on vanilla Postgres). Not run in the spike. Default in this spec: **not included** (Data API disabled + RLS is the decided lock-down). Include it?
2. **`NullPool` per-request connect cost** (about 110-140 ms per request on Supabase, 009 section 2): acceptable for staging? Default: yes.
