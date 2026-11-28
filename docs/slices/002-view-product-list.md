---
id: 002
type: story
epic: Product catalog
title: View the product list (app skeleton + catalog table from the DB)
status: committed
approved_on: 2026-11-25
jira: PLAY-52
jira_epic: PLAY-51
depends_on: [001]
---

## User story
As a **catalog manager**, I want to open the CPQ app and see every product in the catalog with its SKU, name, category and status, so that I know what we sell before I start pricing anything.

This is the first production slice. It also stands up the real app skeleton (backend + frontend + shell), but its deliverable is a user-visible capability: the product list loaded from the database.

### Skeleton scope (in this slice, and only this)

| Area | In scope | Not in this slice |
|---|---|---|
| Backend | `backend/` uv project, FastAPI app with routers mounted under `/api`, `db.py` (SQLAlchemy 2.0, SQLite `backend/cpq.db`), Alembic set up with the first migration (`categories`, `products`), `app/catalog/` (models, schemas, router, service), `app/seed.py` with `--reset` and `--empty` flags, `GET /api/health`, `GET /api/products`, pytest + ruff wired | `app/pricing/` package (Pricing engine epic), any write endpoint, auth, CORS (Vite proxies `/api`) |
| Frontend | `frontend/` Vite + React 18 + strict TS, StyleX + React Aria Components wired as in style guide §2, `src/design/tokens.stylex.ts` + `themes.ts` with **all** style-guide tokens incl. `borderControl` and the `size` group (§3.8), self-hosted Manrope + DM Mono, TanStack Query, React Router, `src/api/products.ts` typed client, shared components needed here only (`Panel`, `Button`, `ToggleChip`, `Badge`, data table wrapper, empty / loading / error states), app shell (brand, workflow stepper, theme + density toggles) | `Money` / `PrecisionValue` (first needed in the Price books epic; products carry no price), form components (004), `Select` (004), search / sort / filter (003), Catalog section nav + Categories screen (007) |
| Tests | pytest (API + seed), Vitest + Testing Library + `vitest-axe` wired. No Playwright/E2E here; that's standalone QA. | |

## Acceptance criteria
- **AC1 (API list):** Given the DB is seeded with `uv run python -m app.seed --reset`, When I call `GET /api/products`, Then I get `200` with `total: 10` and 10 `items` ordered by SKU ascending (first `CAB-CAT6A-50`, last `UPS-3KVA-RM`), each with `id`, `sku`, `name`, `category {id, name}`, `is_active`, `created_at`, `updated_at`, `deactivated_at`; inactive and active products are both returned.
- **AC2 (catalog screen):** Given the seeded DB, When I open `http://localhost:5173/`, Then I am redirected to `/catalog` and see the H1 "Catalog", the count "10 products", and a table labelled "Products" with columns SKU, Name, Category, Status and 10 rows in the same order as the API (row 1 `CAB-CAT6A-50`, row 10 `UPS-3KVA-RM`).
- **AC3 (status badge):** Given the seeded DB, Then `SRV-EDGE-02` and `UPS-3KVA-RM` show a badge with the text "Inactive" and the other 8 rows show "Active" (text + colour, never colour alone).
- **AC4 (workflow stepper):** Given any page, Then the top navigation is a stepper with three links "01 Catalog", "02 Price books", "03 Pricing" pointing to `/catalog`, `/price-books`, `/pricing`; the link of the current route has `aria-current="step"`; the Catalog sub-label reads "10 products"; `/price-books` and `/pricing` show an H1 ("Price books" / "Pricing") and a panel "Not available yet" with one sentence; their sub-labels read "Not available yet".
- **AC5a (theme follows the OS until the user chooses):** Given no stored theme (`localStorage` has no `cpq.theme`), When the OS/browser reports `prefers-color-scheme: dark`, Then `<html>` has `data-theme="dark"` and the theme chip reads "Dark"; When it reports `prefers-color-scheme: light`, Then `data-theme="light"` and the chip reads "Light". While no theme is stored, a change of the OS setting is followed live (no reload needed) and on every reload; nothing is written to `localStorage` until the user presses the chip. The theme is applied before first paint (no flash of the other theme).
- **AC5b (user choice is remembered and wins):** Given the OS reports light and no stored theme, When I press the theme chip, Then the app switches to dark, the chip reads "Dark" and `localStorage["cpq.theme"]` = `"dark"`; When the OS setting then changes (light or dark) or I reload, Then the app stays dark. Clearing site data returns to AC5a behaviour.
- **AC5c (density):** Given no stored density, Then `data-density="compact"`, the chip reads "Compact" and table body rows are 32 px high (density does not follow any OS setting); When I press the density chip, Then rows become 42 px high, the chip reads "Comfortable" and `localStorage["cpq.density"]` = `"comfortable"`; When I reload, Then it is kept.
- **AC6 (empty catalog):** Given the DB is seeded with `uv run python -m app.seed --reset --empty`, When I call `GET /api/products`, Then I get `200` with `{"items": [], "total": 0}`; When I open `/catalog`, Then I see the empty state (`data-testid="empty-state"`) titled "No products yet" with the sentence "Products you add to the catalog will appear here." (no button in this slice; the "+ New product" CTA arrives in 004) and the Catalog sub-label reads "0 products".
- **AC7 (loading + error):** Given the API is not running, When I open `/catalog`, Then after the request fails I see the error state (`data-testid="error-state"`, `role="alert"`) titled "Could not load products" with a "Retry" button; When I start the API and press "Retry", Then the 10 rows load. While a request is in flight the table shows skeleton rows (`data-testid="loading"`, `aria-busy="true"`).
- **AC8 (seed + migration):** Given a fresh checkout, When I run `uv run alembic upgrade head` and then `uv run python -m app.seed --reset` twice, Then the DB has exactly 7 categories and 10 products, with no duplicate SKUs and no product pointing to a missing category.
- **AC9 (accessibility):** axe (`wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice`) reports **0 violations** on `/catalog` in dark/compact, dark/comfortable, light/compact, light/comfortable and in the empty state; with the keyboard only I can Tab to the 3 stepper links, the 2 toggles and the table (one Tab stop), and every stop shows a visible focus ring.

## Data model changes
First Alembic migration (`0001_catalog_initial`):

`categories`
| Column | Type | Notes |
|---|---|---|
| `id` | INTEGER PK | |
| `name` | VARCHAR(60) NOT NULL | unique **case-insensitively**: unique index `ux_categories_name_ci` on `lower(name)` (works on SQLite and PostgreSQL); 60 chars to match the category rules of slice 007 |
| `created_at` | DATETIME NOT NULL | UTC |

(`is_active`, `updated_at`, `deactivated_at` for categories are added by slice 007's migration.)

`products`
| Column | Type | Notes |
|---|---|---|
| `id` | INTEGER PK | |
| `sku` | VARCHAR(20) NOT NULL UNIQUE | business key, never reused |
| `name` | VARCHAR(120) NOT NULL | |
| `category_id` | INTEGER NOT NULL FK → `categories.id` | |
| `is_active` | BOOLEAN NOT NULL DEFAULT true | soft delete flag (stored 1/0 in SQLite) |
| `created_at` | DATETIME NOT NULL | UTC |
| `updated_at` | DATETIME NOT NULL | UTC |
| `deactivated_at` | DATETIME NULL | set when `is_active` becomes false |

No price columns, now or later: prices live only in price books (Price books epic; see Decisions and `docs/backlog/price-books-notes.md`).

### Seed (`backend/app/seed.py`, `uv run python -m app.seed [--reset] [--empty]`)
- `--reset` deletes all catalog rows and reloads them (dev/QA only; the app itself never hard-deletes). Without `--reset` it only inserts missing rows (idempotent). `--empty` loads categories but no products.
- Categories (fixed ids): 1 Hardware, 2 Software, 3 Networking, 4 Storage, 5 Services, 6 Accessories, 7 Power.
- Products (fixed ids, from the design-spike mock data):

| id | SKU | Name | Category | Active |
|---|---|---|---|---|
| 1 | CAB-CAT6A-50 | Cat6A Patch Cable, 50-pack | Accessories | yes |
| 2 | LIC-VPN-100 | VPN Gateway License, 100 seats | Software | yes |
| 3 | NET-SW48-POE | 48-Port PoE+ Managed Switch | Networking | yes |
| 4 | SRV-EDGE-02 | Edge Compute Node, fanless | Hardware | **no** |
| 5 | SRV-R740-01 | Rack Server R740, 2x Xeon Silver, 128 GB | Hardware | yes |
| 6 | STO-NAS-24T | NAS Appliance 24 TB, 4-bay | Storage | yes |
| 7 | SUP-PRM-1Y | Premium Support, 1 year, 24x7 | Services | yes |
| 8 | SVC-INST-DAY | On-site Installation, per day | Services | yes |
| 9 | SW-ERP-ENT | ERP Suite Enterprise License (per named user, annual) | Software | yes |
| 10 | UPS-3KVA-RM | UPS 3 kVA Rack-mount, Line-interactive | Power | **no** |

Inactive seed rows get `deactivated_at` = seed time.

## API contract

`GET /api/health` → `200 {"status": "ok"}`

`GET /api/products` → `200`
```json
{
  "items": [
    {
      "id": 1,
      "sku": "CAB-CAT6A-50",
      "name": "Cat6A Patch Cable, 50-pack",
      "category": { "id": 6, "name": "Accessories" },
      "is_active": true,
      "created_at": "2026-11-23T09:00:00Z",
      "updated_at": "2026-11-23T09:00:00Z",
      "deactivated_at": null
    }
  ],
  "total": 10
}
```
- Order: SKU ascending (binary). No query parameters in this slice (search/sort/filter arrive in 003; unknown parameters are ignored).
- Timestamps: ISO 8601 UTC with `Z`.
- Unknown routes under `/api` return `404 {"detail": "Not Found"}` (FastAPI default).

## UI

Route `/` redirects to `/catalog`. Routes `/price-books` and `/pricing` exist with placeholder panels.

```
+-----------------------------------------------------------------------------------+
| [■] CPQ   ( 01 Catalog        )--( 02 Price books     )- -( 03 Pricing       )   [● Dark] [▤ Compact] |
|           (    10 products    )  (  Not available yet )   ( Not available yet )                       |
+-----------------------------------------------------------------------------------+
| Catalog  10 products                                                              |
| +-------------------------------------------------------------------------------+ |
| | SKU ↑          | NAME                                 | CATEGORY   | STATUS    | |
| | CAB-CAT6A-50   | Cat6A Patch Cable, 50-pack           | Accessories| (Active)  | |
| | ...            |                                      |            |           | |
| | UPS-3KVA-RM    | UPS 3 kVA Rack-mount, Line-interac…  | Power      | (Inactive)| |
| +-------------------------------------------------------------------------------+ |
+-----------------------------------------------------------------------------------+
```
- Table per style guide §4.3: RAC `Table` with `aria-label="Products"`, SKU is the row header (`isRowHeader`), SKU mono, category `textMuted`, status badge §4.4. Column widths from `size.colSku` / `colCategory` / `colStatus`. The SKU header shows the static "↑" to indicate the fixed order; headers are **not** sortable yet (003).
- Truncated names get `title` (style guide §4.3).
- Stepper per §4.2. On `/catalog`, 01 is "current", 02 "next", 03 "later". Steps before the current one use the "next" look (see Decisions).
- Toggles per §4.9 (`data-testid="toggle-theme"`, `toggle-density`), applied to `<html>` before first paint (inline script in `index.html`), persisted in `localStorage` keys `cpq.theme` and `cpq.density` **only after the user presses a chip**.
- Theme resolution: `localStorage["cpq.theme"]` if set, else `matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'`. While nothing is stored, a `matchMedia` change listener re-applies the theme live. Density has no OS signal: stored value or `compact`.
- frontend-dev updates style guide §2.5 ("Default: dark + compact") to: "Theme follows `prefers-color-scheme` until the user chooses; density defaults to compact".
- States: loading skeleton (§4.10), error (§4.11), empty "no data yet" (§4.3) without CTA.
- Test ids: `stepper`, `step-catalog`, `step-price-books`, `step-pricing`, `product-table`, `product-row-<SKU>` (keyed by SKU since the test-id backfill; was `product-row`), `status-badge`, `product-count`, `empty-state`, `error-state`, `loading`, `retry`.

## QA test steps

**Setup**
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
App: http://localhost:5173 · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db` (run from the repo root).

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `GET http://localhost:8000/api/health` | 200 | `status` is `"ok"` (extra keys allowed; slice 010 adds `db` and `version`) |
| A2 | AC1 | `GET http://localhost:8000/api/products` | 200 | `total` = 10; `items[0].sku` = `CAB-CAT6A-50`, `items[9].sku` = `UPS-3KVA-RM`; SKU order `CAB-CAT6A-50, LIC-VPN-100, NET-SW48-POE, SRV-EDGE-02, SRV-R740-01, STO-NAS-24T, SUP-PRM-1Y, SVC-INST-DAY, SW-ERP-ENT, UPS-3KVA-RM` |
| A3 | AC1, AC3 | same as A2, inspect `items[3]` | 200 | `{"id":4,"sku":"SRV-EDGE-02","category":{"id":1,"name":"Hardware"},"is_active":false}`, `deactivated_at` is a timestamp (not null) |
| A4 | AC1 | same as A2, inspect `items[4]` | 200 | `{"id":5,"sku":"SRV-R740-01","name":"Rack Server R740, 2x Xeon Silver, 128 GB","category":{"id":1,"name":"Hardware"},"is_active":true,"deactivated_at":null}`; `created_at` ends with `Z` |
| A5 | AC1 | `GET http://localhost:8000/api/product` (singular, error case) | 404 | `{"detail":"Not Found"}` |
| A6 | AC6 | stop the API, run `uv run python -m app.seed --reset --empty`, start the API, `GET /api/products` | 200 | `{"items":[],"total":0}` |
| A7 | AC8 | run `uv run python -m app.seed --reset` twice, then `GET /api/products` | 200 | `total` = 10 (not 20) |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC8 | Setup | `SELECT version_num FROM alembic_version;` | exactly 1 row |
| S2 | AC8 | Setup | `SELECT id, name FROM categories ORDER BY id;` | 7 rows: `1|Hardware`, `2|Software`, `3|Networking`, `4|Storage`, `5|Services`, `6|Accessories`, `7|Power` |
| S3 | AC1, AC8 | A7 | `SELECT COUNT(*), COUNT(DISTINCT sku) FROM products;` | `10|10` |
| S4 | AC3 | Setup | `SELECT sku, is_active, deactivated_at IS NOT NULL FROM products WHERE is_active = 0 ORDER BY sku;` | `SRV-EDGE-02|0|1`, `UPS-3KVA-RM|0|1` |
| S5 | AC3 | Setup | `SELECT COUNT(*) FROM products WHERE is_active = 1 AND deactivated_at IS NULL;` | `8` |
| S6 | AC8 | Setup | `SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL;` | `0` (no orphans) |
| S7 | AC1 | Setup | `SELECT p.sku, c.name FROM products p JOIN categories c ON c.id = p.category_id WHERE p.sku = 'STO-NAS-24T';` | `STO-NAS-24T|Storage` |
| S8 | AC6 | A6 | `SELECT (SELECT COUNT(*) FROM products), (SELECT COUNT(*) FROM categories);` | `0|7` |
| S9 | AC2, AC4, AC5a–c, AC7, AC9 | n/a | N/A: these ACs are client-side rendering only (theme/density live in browser `localStorage`, not the DB). Confirm with S3 that the count is still 10 after the UI steps. | `10|10` |
| S10 | AC8 | Setup | `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'categories' AND sql LIKE '%lower(name)%';` | `ux_categories_name_ci` (case-insensitive unique index exists) |

### UI
| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC2 | Open `http://localhost:5173/` | URL becomes `/catalog`; H1 "Catalog"; count "10 products"; columns SKU, NAME, CATEGORY, STATUS; row 1 `CAB-CAT6A-50`, row 10 `UPS-3KVA-RM` |
| U2 | AC2 | Hover the name of `SW-ERP-ENT` | Name is truncated with "…"; native tooltip shows the full name "ERP Suite Enterprise License (per named user, annual)" |
| U3 | AC3 | Look at the Status column | `SRV-EDGE-02` and `UPS-3KVA-RM` show "Inactive" (grey pill); the other 8 show "Active" (blue pill) |
| U4 | AC4 | Look at the top navigation | Pill stepper "01 Catalog / 10 products" (filled blue, current), "02 Price books / Not available yet", "03 Pricing / Not available yet" |
| U5 | AC4 | Click "02 Price books" | URL `/price-books`; H1 "Price books"; panel "Not available yet"; step 02 is now the filled (current) pill; DevTools: its link has `aria-current="step"` |
| U6 | AC4 | Click "03 Pricing", then "01 Catalog" | `/pricing` shows H1 "Pricing" + "Not available yet"; back on `/catalog` the table is shown again |
| U7 | AC5a, AC5c | Clear site data (DevTools > Application > Storage > Clear site data). DevTools > More tools > Rendering > "Emulate CSS media feature prefers-color-scheme" = **dark**. Reload `/catalog` | Dark theme; chips "Dark" and "Compact"; DevTools Elements: `<html data-theme="dark" data-density="compact">`; a body row is 32 px high; Application > Local Storage: no `cpq.theme`, no `cpq.density` key |
| U8 | AC5a | Without reloading, set the Rendering emulation to **light** | The app switches to light immediately (white panels, blue-tinted page); chip reads "Light"; still no `cpq.theme` key |
| U9 | AC5a | Reload the page (F5) with the emulation still **light** | Light from the first frame (no dark flash); chip "Light" |
| U10 | AC5b | Click the "Light" chip | App switches to dark; chip "Dark"; Local Storage `cpq.theme` = `dark` |
| U11 | AC5b | Set the emulation to **light**, then to **dark**, then back to **light**; reload | App stays dark the whole time and after the reload |
| U12 | AC5c | Click the "Compact" chip; reload | Chip "Comfortable"; a body row is 42 px high; `cpq.density` = `comfortable`; kept after the reload |
| U13 | AC5a | Clear site data again, emulation **light**, reload | Light theme, compact density (back to OS-following behaviour). Reset the emulation to "No emulation" afterwards. |
| U14 | AC6 | Stop API, `uv run python -m app.seed --reset --empty`, start API, reload `/catalog` | Empty state with dashed icon box, title "No products yet", text "Products you add to the catalog will appear here."; no button; stepper sub-label "0 products". Afterwards re-run `uv run python -m app.seed --reset`. |
| U15 | AC7 | Stop the API (Ctrl+C in terminal 1), reload `/catalog` | Briefly skeleton rows, then "Could not load products" with a "Retry" button |
| U16 | AC7 | Start the API again, click "Retry" | 10 rows load; error state disappears |
| U17 | AC9 | Reload `/catalog`, press Tab repeatedly from the address bar | Focus visits 01 Catalog, 02 Price books, 03 Pricing, theme chip, density chip, then the table (one stop on a row); every stop has a visible ring; arrow keys move between cells; Tab leaves the table |
| U18 | AC9 | Open the screen in the browser, run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | 0 axe violations reported for the 4 theme/density combinations and the empty state |

Automated check for AC5a/AC5b: in Vitest, mock `window.matchMedia('(prefers-color-scheme: dark)')` and start with an empty localStorage. Manual check: DevTools › Rendering › emulate `prefers-color-scheme`.

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Search, sort, status filter (003); create (004); edit (005); deactivate/reactivate (006); category management (007); product change log (008).
- Any product price or currency: prices live only in price books (Price books epic; notes in `docs/backlog/price-books-notes.md`).
- Pagination (see Decisions), column resizing, row selection, mobile layout below 1280 px.
- Following a live OS change of the theme **after** the user has chosen one (the stored choice always wins).
- Price books and pricing screens beyond the placeholder routes (separate epics).
- Auth, users, roles; options/add-ons; configuration rules, quotes, approvals, PDF (outside MVP).

## Decisions (by the human)
1. **First-visit theme follows the OS.** On first visit (no stored choice) the theme follows `prefers-color-scheme`; after the user toggles, the choice is stored in `localStorage` and wins over the OS setting. Density still defaults to compact. (AC5a–AC5c; style guide §2.5 is updated in this slice.)
2. **002 stays one slice** (skeleton + product list).
3. **Prices live only in price books (option B).** Products never carry a price; no price columns in the catalog. The old slice 007 (product list price) was removed from this epic.
4. **Accepted default: stepper steps before the current one** (e.g. 01 and 02 while on `/pricing`) use the "next" look (accent ring) until a "done" state is designed.
5. **Accepted default: no pagination** in the MVP; the list returns all products. Revisit when the catalog exceeds ~500 products.
6. **Category names are unique case-insensitively, ≤ 60 characters** (decision for slice 007); the first migration already creates `name VARCHAR(60)` with a unique index on `lower(name)` so 007 does not need to rebuild the table.

## Open questions
None.
