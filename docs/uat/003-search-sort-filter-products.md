# UAT — Slice 003: Search, sort and filter the product list

**Jira:** [PLAY-53](https://masterbarragan.atlassian.net/browse/PLAY-53) · **Spec:** [docs/slices/003-search-sort-filter-products.md](../slices/003-search-sort-filter-products.md)

**App:** http://localhost:5173/catalog · **API docs:** http://localhost:8000/docs

## Setup

Claude starts both servers for you at Gate 2. To run them yourself, use these commands. Open a new terminal first, so `uv` is on your PATH.

```powershell
# terminal 1 (from backend/)
uv run alembic upgrade head
uv run python -m app.seed --reset
uv run uvicorn app.main:app --reload --port 8000
# terminal 2 (from frontend/)
npm run dev
```

**SQL steps:**
- **Running them:** run from `backend/` with Python's built-in SQLite shell. For example: `uv run python -m sqlite3 cpq.db "SELECT COUNT(*) FROM products;"`
- **Output format:** results print as tuples.

**Before you start:** run S0 so you can compare it with S6 at the end.

Mark each row ✅ or ❌, and add a note for anything that looks off.

## API

Open each URL in the browser, or use "Try it out" on `GET /api/products` in http://localhost:8000/docs.

| # | AC | Request | Expected result | ✅/❌ | Notes |
|---|----|---------|-----------------|------|-------|
| A1 | AC1 | http://localhost:8000/api/products?q=lic | `total` 2; SKUs `LIC-VPN-100, SW-ERP-ENT` | | |
| A2 | AC1 | http://localhost:8000/api/products?q=HARD | `total` 2; `SRV-EDGE-02, SRV-R740-01` | | |
| A3 | AC1 | http://localhost:8000/api/products?q=%20%20srv%20%20 | `total` 2; `SRV-EDGE-02, SRV-R740-01` | | |
| A4 | AC1 | http://localhost:8000/api/products?q=server | `total` 1; `SRV-R740-01` | | |
| A5 | AC2 | http://localhost:8000/api/products?q=%25 (that's `%`) | `{"items":[],"total":0}` | | |
| A6 | AC2 | http://localhost:8000/api/products?q=_ | `{"items":[],"total":0}` | | |
| A7 | AC3 | http://localhost:8000/api/products?q=xyz | `{"items":[],"total":0}` | | |
| A8 | AC4 | http://localhost:8000/api/products?sort=sku&order=desc | `UPS-3KVA-RM, SW-ERP-ENT, SVC-INST-DAY, SUP-PRM-1Y, STO-NAS-24T, SRV-R740-01, SRV-EDGE-02, NET-SW48-POE, LIC-VPN-100, CAB-CAT6A-50` | | |
| A9 | AC4 | http://localhost:8000/api/products?sort=name&order=asc | `NET-SW48-POE, CAB-CAT6A-50, SRV-EDGE-02, SW-ERP-ENT, STO-NAS-24T, SVC-INST-DAY, SUP-PRM-1Y, SRV-R740-01, UPS-3KVA-RM, LIC-VPN-100` | | |
| A10 | AC4 | http://localhost:8000/api/products?sort=category&order=asc | `CAB-CAT6A-50, SRV-EDGE-02, SRV-R740-01, NET-SW48-POE, UPS-3KVA-RM, SUP-PRM-1Y, SVC-INST-DAY, LIC-VPN-100, SW-ERP-ENT, STO-NAS-24T` | | |
| A11 | AC4 | http://localhost:8000/api/products?sort=category&order=desc | First `STO-NAS-24T`, last `CAB-CAT6A-50`; within Software `LIC-VPN-100` comes before `SW-ERP-ENT` | | |
| A12 | AC4 | http://localhost:8000/api/products?sort=status&order=asc | `CAB-CAT6A-50, LIC-VPN-100, NET-SW48-POE, SRV-R740-01, STO-NAS-24T, SUP-PRM-1Y, SVC-INST-DAY, SW-ERP-ENT, SRV-EDGE-02, UPS-3KVA-RM` | | |
| A13 | AC6 | http://localhost:8000/api/products?status=inactive | `total` 2; `SRV-EDGE-02, UPS-3KVA-RM`; both `is_active` false | | |
| A14 | AC6 | http://localhost:8000/api/products?status=active | `total` 8; all `is_active` true | | |
| A15 | AC6 | http://localhost:8000/api/products?q=soft&status=active | `total` 2; `LIC-VPN-100, SW-ERP-ENT` | | |
| A16 | AC6 | http://localhost:8000/api/products?q=lic&status=inactive | `{"items":[],"total":0}` | | |
| A17 | AC9 | http://localhost:8000/api/products?sort=price | 422; `detail[0].loc` = `["query","sort"]` | | |
| A18 | AC9 | http://localhost:8000/api/products?order=up | 422; `detail[0].loc` = `["query","order"]` | | |
| A19 | AC9 | http://localhost:8000/api/products?status=deleted | 422; `detail[0].loc` = `["query","status"]` | | |
| A20 | AC9 | In Swagger, set `q` to 101 × `a`, then to 100 × `a` | 101: 422 with `loc` `["query","q"]`; 100: 200 with `total` 0. The 100-character limit applies before trimming, so 101 spaces is also a 422 | | |

## Backend / SQL

| # | AC | When | Command (from `backend/`) | Expected | ✅/❌ | Notes |
|---|----|------|---------------------------|----------|------|-------|
| S0 | – | Before any step | `uv run python -m sqlite3 cpq.db "SELECT COUNT(*), MAX(updated_at) FROM products;"` | `10` and a timestamp; write it down | | |
| S1 | AC1 | After A1 | `uv run python -m sqlite3 cpq.db "SELECT p.sku FROM products p JOIN categories c ON c.id = p.category_id WHERE lower(p.sku) LIKE '%lic%' OR lower(p.name) LIKE '%lic%' OR lower(c.name) LIKE '%lic%' ORDER BY p.sku;"` | `LIC-VPN-100`, `SW-ERP-ENT` | | |
| S2 | AC2 | After A5 | `uv run python -m sqlite3 cpq.db "SELECT COUNT(*) FROM products WHERE instr(sku, '%') > 0 OR instr(name, '%') > 0;"` | `0` | | |
| S3 | AC4 | After A9 | `uv run python -m sqlite3 cpq.db "SELECT sku FROM products ORDER BY lower(name), sku;"` | Same order as A9 | | |
| S4 | AC4 | After A10 | `uv run python -m sqlite3 cpq.db "SELECT p.sku FROM products p JOIN categories c ON c.id = p.category_id ORDER BY lower(c.name), p.sku;"` | Same order as A10 | | |
| S5 | AC6 | After A13 | `uv run python -m sqlite3 cpq.db "SELECT sku FROM products WHERE is_active = 0 ORDER BY sku;"` | `SRV-EDGE-02`, `UPS-3KVA-RM` | | |
| S6 | AC1–AC9 | After all API and UI steps | Same command as S0 | `10` and the same timestamp as S0 (nothing was written) | | |

## UI

Open http://localhost:5173/catalog.

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|----|-------|--------------------|------|-------|
| U1 | AC1 | Type `lic` in "Search products" | After a short pause: 2 rows `LIC-VPN-100`, `SW-ERP-ENT`; count "2 products"; URL `/catalog?q=lic` | | |
| U2 | AC1 | Replace the text with `hard` | Rows `SRV-EDGE-02`, `SRV-R740-01` | | |
| U3 | AC2 | Replace the text with `%` | Empty state `No products match "%"` | | |
| U4 | AC3 | Replace the text with `xyz` | Empty state `No products match "xyz"`, sentence "Check the spelling or search by SKU, name or category.", button "Clear search" | | |
| U5 | AC3 | Click "Clear search" | Search box empty, 10 rows, URL `/catalog` | | |
| U6 | AC5 | Click the "NAME" header | First `NET-SW48-POE`, last `LIC-VPN-100`; NAME header blue with ↑; URL `/catalog?sort=name`; DevTools: NAME `<th aria-sort="ascending">`, others `none` | | |
| U7 | AC5 | Click "NAME" again | First `LIC-VPN-100`, last `NET-SW48-POE`; ↓; `aria-sort="descending"`; URL `/catalog?sort=name&order=desc` | | |
| U8 | AC5 | Tab into the table, press Up arrow until a header is focused, move to "CATEGORY" with the arrows, press Enter | Sorted by category ascending: first `CAB-CAT6A-50`, last `STO-NAS-24T` | | |
| U9 | AC4 | Click "STATUS" | First 8 rows Active, last 2 `SRV-EDGE-02`, `UPS-3KVA-RM` Inactive | | |
| U10 | AC6 | Click the "Inactive" chip | 2 rows; count "2 products"; chip shown as selected; URL contains `status=inactive` | | |
| U11 | AC6, AC8 | With "Inactive" selected, look at the stepper | Catalog sub-label still "10 products" | | |
| U12 | AC6 | Click "Active", then type `soft` in the search | Rows `LIC-VPN-100`, `SW-ERP-ENT` | | |
| U13 | AC7 | Paste http://localhost:5173/catalog?q=lic&sort=name&order=desc&status=active in a new tab | Search box shows `lic`, "Active" selected, NAME header ↓; rows `LIC-VPN-100`, `SW-ERP-ENT` | | |
| U14 | AC7 | In that tab click "All", then press the browser Back button | "Active" selected again, same 2 rows | | |
| U15 | AC9 | Open http://localhost:5173/catalog?sort=price | Default SKU ascending order (the bad value is ignored, never sent to the API) | | |

## Look and feel (not in the spec's QA steps)

The frontend tests run without CSS, so these were not checked automatically.

| # | Check | Expected | ✅/❌ | Notes |
|---|-------|----------|------|-------|
| L1 | Toolbar at 1280 px, dark theme | Search pill and the three chips sit to the right of the H1, on one line, using style-guide tokens | | |
| L2 | Toolbar in light theme and comfortable density | Same layout; text and borders readable | | |
| L3 | Tab to the search box | Visible focus ring | | |
| L4 | Type something, look at the "×" in the search box | Legible; clicking it clears the text at once | | |

## How the app behaves (implementation choices)

- **Typing and history:** the URL updates 250 ms after you stop typing. The first search pushes a history entry; later edits to the same search replace it, so Back leaves the search in one step rather than per keystroke.
- **Escape and "×":** both clear the search immediately.
- **"Clear search":** resets the search and the status filter, and keeps the sort.
- **Status chips:** single-select, so screen readers announce them as a radio group (one tab stop, arrow keys move between chips).
