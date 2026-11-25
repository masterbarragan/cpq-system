# UAT — Slice 002: View the product list

**Jira:** [PLAY-52](https://masterbarragan.atlassian.net/browse/PLAY-52) · **Spec:** [docs/slices/002-view-product-list.md](../slices/002-view-product-list.md)

**App:** http://localhost:5173 · **API docs:** http://localhost:8000/docs

## Setup

Claude starts both servers for you at Gate 2. To run them yourself, use these commands. Open a new terminal first, so `uv` is on your PATH.

```powershell
# terminal 1 (from backend/)
uv sync
uv run alembic upgrade head
uv run python -m app.seed --reset
uv run uvicorn app.main:app --reload --port 8000
# terminal 2 (from frontend/)
npm install
npm run dev
```

**SQL steps:**
- **Running them:** run from `backend/` with Python's built-in SQLite shell, because the `sqlite3` CLI isn't installed. For example: `uv run python -m sqlite3 cpq.db "SELECT COUNT(*) FROM products;"`
- **Output format:** results print as tuples. For example, `(10, 10)` is the spec's `10|10`.

Mark each row ✅ or ❌, and add a note for anything that looks off.

## API

| # | AC | Steps | Expected result | ✅/❌ | Notes |
|---|----|-------|-----------------|------|-------|
| A1 | AC1 | Open http://localhost:8000/api/health | `status` is `"ok"` (today the body is exactly `{"status":"ok"}`; slice 010 adds `db` and `version` keys) | | |
| A2 | AC1 | Open http://localhost:8000/api/products | `total` 10; SKU order `CAB-CAT6A-50, LIC-VPN-100, NET-SW48-POE, SRV-EDGE-02, SRV-R740-01, STO-NAS-24T, SUP-PRM-1Y, SVC-INST-DAY, SW-ERP-ENT, UPS-3KVA-RM` | | |
| A3 | AC1, AC3 | In A2, look at the 4th item | `id` 4, `SRV-EDGE-02`, category `{"id":1,"name":"Hardware"}`, `is_active` false, `deactivated_at` is a timestamp | | |
| A4 | AC1 | In A2, look at the 5th item | `id` 5, `SRV-R740-01`, "Rack Server R740, 2x Xeon Silver, 128 GB", Hardware, `is_active` true, `deactivated_at` null, `created_at` ends with `Z` | | |
| A5 | AC1 | Open http://localhost:8000/api/product (singular) | 404 `{"detail":"Not Found"}` | | |
| A6 | AC6 | Stop the API, run `uv run python -m app.seed --reset --empty`, start the API, then open `/api/products` | `{"items":[],"total":0}` | | |
| A7 | AC8 | Run `uv run python -m app.seed --reset` twice, then open `/api/products` | `total` 10, not 20 | | |

## Backend / SQL

All queries run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`.

| # | AC | After | Query | Expected | ✅/❌ | Notes |
|---|----|-------|-------|----------|------|-------|
| S1 | AC8 | Setup | `SELECT version_num FROM alembic_version;` | exactly 1 row | | |
| S2 | AC8 | Setup | `SELECT id, name FROM categories ORDER BY id;` | 7 rows: 1 Hardware, 2 Software, 3 Networking, 4 Storage, 5 Services, 6 Accessories, 7 Power | | |
| S3 | AC1, AC8 | A7 | `SELECT COUNT(*), COUNT(DISTINCT sku) FROM products;` | `(10, 10)` | | |
| S4 | AC3 | Setup | `SELECT sku, is_active, deactivated_at IS NOT NULL FROM products WHERE is_active = 0 ORDER BY sku;` | `('SRV-EDGE-02', 0, 1)`, `('UPS-3KVA-RM', 0, 1)` | | |
| S5 | AC3 | Setup | `SELECT COUNT(*) FROM products WHERE is_active = 1 AND deactivated_at IS NULL;` | `(8,)` | | |
| S6 | AC8 | Setup | `SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL;` | `(0,)`: no orphans | | |
| S7 | AC1 | Setup | `SELECT p.sku, c.name FROM products p JOIN categories c ON c.id = p.category_id WHERE p.sku = 'STO-NAS-24T';` | `('STO-NAS-24T', 'Storage')` | | |
| S8 | AC6 | A6 | `SELECT (SELECT COUNT(*) FROM products), (SELECT COUNT(*) FROM categories);` | `(0, 7)` | | |
| S9 | UI ACs | after the UI block | Repeat S3 | `(10, 10)`: the UI wrote nothing | | |
| S10 | AC8 | Setup | `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'categories' AND sql LIKE '%lower(name)%';` | `('ux_categories_name_ci',)` | | |

## UI

Run `uv run python -m app.seed --reset` first, if you did A6.

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|----|-------|--------------------|------|-------|
| U1 | AC2 | Open http://localhost:5173/ | URL becomes `/catalog`; H1 "Catalog"; "10 products"; columns SKU, NAME, CATEGORY, STATUS; row 1 `CAB-CAT6A-50`, row 10 `UPS-3KVA-RM` | | |
| U2 | AC2 | Hover the name of `SW-ERP-ENT` | Name truncated with "…"; tooltip shows "ERP Suite Enterprise License (per named user, annual)" | | |
| U3 | AC3 | Look at the Status column | `SRV-EDGE-02` and `UPS-3KVA-RM` show "Inactive" (grey pill); the other 8 show "Active" (blue pill) | | |
| U4 | AC4 | Look at the top navigation | Stepper: "01 Catalog / 10 products" (filled blue, current), "02 Price books / Not available yet", "03 Pricing / Not available yet" | | |
| U5 | AC4 | Click "02 Price books" | URL `/price-books`; H1 "Price books"; panel "Not available yet"; step 02 is now the filled pill; in DevTools its link has `aria-current="step"` | | |
| U6 | AC4 | Click "03 Pricing", then "01 Catalog" | `/pricing` shows H1 "Pricing" + "Not available yet"; back on `/catalog` the table is shown again | | |
| U7 | AC5a, AC5c | DevTools › Application › Storage › **Clear site data**. DevTools › More tools › Rendering › "Emulate CSS media feature prefers-color-scheme" = **dark**. Reload `/catalog` | Dark theme; chips "Dark" and "Compact"; `<html data-theme="dark" data-density="compact">`; a body row is 32 px high; Local Storage has no `cpq.theme` and no `cpq.density` | | |
| U8 | AC5a | Without reloading, set the emulation to **light** | Switches to light immediately (white panels, blue-tinted page); chip "Light"; still no `cpq.theme` | | |
| U9 | AC5a | Reload (F5) with the emulation still **light** | Light from the first frame, with **no dark flash**. Watch closely: this is the one the build couldn't verify automatically. Chip "Light" | | |
| U10 | AC5b | Click the "Light" chip | Switches to dark; chip "Dark"; Local Storage `cpq.theme` = `dark` | | |
| U11 | AC5b | Set the emulation to light, then dark, then light again; reload | Stays dark the whole time and after the reload | | |
| U12 | AC5c | Click the "Compact" chip; reload | Chip "Comfortable"; a body row is 42 px high; `cpq.density` = `comfortable`; kept after the reload | | |
| U13 | AC5a | Clear site data again, emulation **light**, reload | Light theme, compact density. Then set the emulation back to "No emulation" | | |
| U14 | AC6 | Stop the API, run `uv run python -m app.seed --reset --empty`, start the API, reload `/catalog` | Empty state: dashed icon box, "No products yet", "Products you add to the catalog will appear here."; no button; stepper "0 products". Afterwards run `uv run python -m app.seed --reset` | | |
| U15 | AC7 | Stop the API (Ctrl+C), reload `/catalog` | Briefly skeleton rows, then "Could not load products" with a "Retry" button. The stepper sub-label reads "Unavailable" | | |
| U16 | AC7 | Start the API again, click "Retry" | 10 rows load; the error disappears | | |
| U17 | AC9 | Reload `/catalog`, press Tab repeatedly from the address bar | Focus visits 01 Catalog, 02 Price books, 03 Pricing, the theme chip, the density chip, then the table as one stop; every stop shows a visible ring; arrow keys move between cells; Tab leaves the table | | |
| U18 | AC9 | Run the **axe DevTools** extension on `/catalog` in all 4 theme/density combinations and in the empty state | 0 violations. This includes colour contrast, which the automated `vitest-axe` run in jsdom can't check | | |

## Things worth poking at

- **No dark flash on reload in light mode (U9):**
  - The inline script sets `data-theme` before paint.
  - The StyleX theme classes are applied in `main.tsx` just before React renders.
  - If you see a flash, report it with `/revise`.
- **Light theme details:** check that the stepper's "02" ring and the loading skeleton blocks are clearly visible.
- **Stepper sub-label:** it reads "Loading…" while loading and "Unavailable" on error. The spec didn't define these, so frontend-dev chose them.
- **Brand text:** the brand shows **"CPQ"**, not the mockup's "quoteworks".
- **Overall feel:** compare the screen side by side with the [D2 Graphite Blue board](https://claude.ai/artifact/P6eVGsyo9TbWKFKHX2JdxP#artboard-GraphiteBlue). This slice has no form and no price breakdown, so only the shell, stepper and table should match.
