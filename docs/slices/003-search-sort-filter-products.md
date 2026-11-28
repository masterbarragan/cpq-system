---
id: 003
type: story
epic: Product catalog
title: Search, sort and filter the product list
status: committed
approved_on: 2026-11-28
jira: PLAY-53
jira_epic: PLAY-51
depends_on: [001, 002]
---

## User story
As a **catalog manager**, I want to search products by SKU, name or category, sort by any column and filter by status, so that I can find a product quickly in a growing catalog.

## Acceptance criteria
- **AC1 (search):** Given the seeded catalog, When I search `lic`, Then I get exactly 2 products, `LIC-VPN-100` and `SW-ERP-ENT` (case-insensitive substring match on SKU, name or category name); When I search `hard`, Then I get `SRV-EDGE-02` and `SRV-R740-01` (category "Hardware"); When I search `  srv  `, Then leading/trailing spaces are ignored and I get `SRV-EDGE-02` and `SRV-R740-01`.
- **AC2 (literal wildcards):** When I search `%` or `_`, Then I get 0 results (the characters are matched literally, not as SQL wildcards).
- **AC3 (no results):** When I search `xyz`, Then the API returns `{"items": [], "total": 0}` and the UI shows the "no search results" empty state titled `No products match "xyz"` with a "Clear search" button; pressing it restores all 10 rows.
- **AC4 (sort):** When I sort by a column, Then the order is computed by the API, with SKU ascending as the tie-breaker:
  - `sort=sku&order=desc` → `UPS-3KVA-RM, SW-ERP-ENT, SVC-INST-DAY, SUP-PRM-1Y, STO-NAS-24T, SRV-R740-01, SRV-EDGE-02, NET-SW48-POE, LIC-VPN-100, CAB-CAT6A-50`
  - `sort=name&order=asc` (case-insensitive) → first `NET-SW48-POE` ("48-Port…"), then `CAB-CAT6A-50` ("Cat6A…"), `SRV-EDGE-02` ("Edge…"), `SW-ERP-ENT` ("ERP…"), …, last `LIC-VPN-100` ("VPN…")
  - `sort=category&order=asc` → `CAB-CAT6A-50, SRV-EDGE-02, SRV-R740-01, NET-SW48-POE, UPS-3KVA-RM, SUP-PRM-1Y, SVC-INST-DAY, LIC-VPN-100, SW-ERP-ENT, STO-NAS-24T`
  - `sort=status&order=asc` → the 8 Active products (by SKU) then `SRV-EDGE-02, UPS-3KVA-RM` (Active before Inactive, alphabetical by label)
- **AC5 (sortable headers):** Given `/catalog`, When I click a column header (or focus it and press Enter/Space), Then the table re-sorts from the API, the header turns accent-coloured with ↑ or ↓, its `<th>` has `aria-sort="ascending"`/`"descending"` and all other headers have `aria-sort="none"`; clicking the same header again flips the direction. Default: SKU ascending.
- **AC6 (status filter):** When I choose `Inactive`, Then only `SRV-EDGE-02` and `UPS-3KVA-RM` are listed and the count reads "2 products"; `Active` lists 8; `All` (default) lists 10. Filter combines with search: `q=soft&status=active` → `LIC-VPN-100, SW-ERP-ENT`; `q=lic&status=inactive` → 0 results.
- **AC7 (URL state):** The search, sort, order and status are kept in the URL (`/catalog?q=lic&sort=name&order=desc&status=active`); opening that URL directly shows the same result, and the browser Back button restores the previous state. Default values are omitted from the URL.
- **AC8 (counts):** The count next to the H1 shows the number of matching products ("2 products"); the stepper's Catalog sub-label always shows the whole catalog ("10 products"), whatever the filter.
- **AC9 (validation):** Invalid parameters are rejected with `422`: `sort=price` (products have no price; prices live only in price books), `order=up`, `status=deleted`, `q` longer than 100 characters.

## Data model changes
None. (Optional index on `products.name` is a backend-dev choice; not required at MVP size.)

## API contract

`GET /api/products?q=&sort=&order=&status=`

| Param | Type | Default | Rules |
|---|---|---|---|
| `q` | string | none | trimmed; empty after trim = no filter; max 100 chars; case-insensitive substring on `sku`, `name`, `category.name`; `%`, `_` and `\` matched literally |
| `sort` | `sku` \| `name` \| `category` \| `status` | `sku` | `name` and `category` compare case-insensitively; `status` asc = Active first |
| `order` | `asc` \| `desc` | `asc` | tie-breaker is always `sku asc` |
| `status` | `all` \| `active` \| `inactive` | `all` | |

Response shape unchanged from 002; `total` = number of matching products.

`GET /api/products?q=lic&sort=sku&order=asc` → `200`
```json
{
  "items": [
    { "id": 2, "sku": "LIC-VPN-100", "name": "VPN Gateway License, 100 seats", "category": { "id": 2, "name": "Software" }, "is_active": true, "created_at": "2026-11-23T09:00:00Z", "updated_at": "2026-11-23T09:00:00Z", "deactivated_at": null },
    { "id": 9, "sku": "SW-ERP-ENT", "name": "ERP Suite Enterprise License (per named user, annual)", "category": { "id": 2, "name": "Software" }, "is_active": true, "created_at": "2026-11-23T09:00:00Z", "updated_at": "2026-11-23T09:00:00Z", "deactivated_at": null }
  ],
  "total": 2
}
```

`GET /api/products?sort=price` → `422`
```json
{ "detail": [ { "loc": ["query", "sort"], "msg": "Input should be 'sku', 'name', 'category' or 'status'", "type": "enum" } ] }
```
(Message text follows Pydantic's enum message; QA checks `loc` and status, not exact wording.)

## UI

```
| Catalog  2 products                [ Search SKU, name, category ] (All)(Active)(Inactive) |
| SKU          | NAME ↓                              | CATEGORY   | STATUS   |
```
- Toolbar (right of the H1, style guide §4.3/§4.5): RAC `SearchField` (`size.searchWidth`, pill, `borderControl`, `aria-label="Search products"`, `data-testid="search"`), debounced 250 ms, Escape clears; status filter as a RAC `ToggleButtonGroup` of three chips "All / Active / Inactive" (single selection, `aria-label="Status"`, `data-testid="status-filter"`).
- All four headers sortable (`allowsSorting`), RAC `sortDescriptor` sent as `sort`/`order`. Never sort on the client.
- While a new query loads, keep the previous rows visible (no flicker) and set `aria-busy="true"` on the table.
- Empty "no search results" variant (§4.3): title `No products match "<q>"` (or "No products match these filters" when only the status filter is set), sentence "Check the spelling or search by SKU, name or category.", secondary button "Clear search" (`data-testid="clear-search"`) that resets `q` and `status`.

## QA test steps

**Setup**
```powershell
# from backend/
uv run alembic upgrade head
uv run python -m app.seed --reset
uv run uvicorn app.main:app --reload --port 8000
# from frontend/
npm run dev
```
App: http://localhost:5173/catalog · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`.

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `GET /api/products?q=lic` | 200 | `total` 2; SKUs `LIC-VPN-100, SW-ERP-ENT` |
| A2 | AC1 | `GET /api/products?q=HARD` | 200 | `total` 2; SKUs `SRV-EDGE-02, SRV-R740-01` |
| A3 | AC1 | `GET /api/products?q=%20%20srv%20%20` | 200 | `total` 2; SKUs `SRV-EDGE-02, SRV-R740-01` |
| A4 | AC1 | `GET /api/products?q=server` | 200 | `total` 1; SKU `SRV-R740-01` |
| A5 | AC2 | `GET /api/products?q=%25` (`%`) | 200 | `{"items":[],"total":0}` |
| A6 | AC2 | `GET /api/products?q=_` | 200 | `{"items":[],"total":0}` |
| A7 | AC3 | `GET /api/products?q=xyz` | 200 | `{"items":[],"total":0}` |
| A8 | AC4 | `GET /api/products?sort=sku&order=desc` | 200 | SKUs `UPS-3KVA-RM, SW-ERP-ENT, SVC-INST-DAY, SUP-PRM-1Y, STO-NAS-24T, SRV-R740-01, SRV-EDGE-02, NET-SW48-POE, LIC-VPN-100, CAB-CAT6A-50` |
| A9 | AC4 | `GET /api/products?sort=name&order=asc` | 200 | SKUs `NET-SW48-POE, CAB-CAT6A-50, SRV-EDGE-02, SW-ERP-ENT, STO-NAS-24T, SVC-INST-DAY, SUP-PRM-1Y, SRV-R740-01, UPS-3KVA-RM, LIC-VPN-100` |
| A10 | AC4 | `GET /api/products?sort=category&order=asc` | 200 | SKUs `CAB-CAT6A-50, SRV-EDGE-02, SRV-R740-01, NET-SW48-POE, UPS-3KVA-RM, SUP-PRM-1Y, SVC-INST-DAY, LIC-VPN-100, SW-ERP-ENT, STO-NAS-24T` |
| A11 | AC4 | `GET /api/products?sort=category&order=desc` | 200 | first `STO-NAS-24T` (Storage), last `CAB-CAT6A-50` (Accessories); within Software: `LIC-VPN-100` before `SW-ERP-ENT` (tie-breaker stays SKU asc) |
| A12 | AC4 | `GET /api/products?sort=status&order=asc` | 200 | SKUs `CAB-CAT6A-50, LIC-VPN-100, NET-SW48-POE, SRV-R740-01, STO-NAS-24T, SUP-PRM-1Y, SVC-INST-DAY, SW-ERP-ENT, SRV-EDGE-02, UPS-3KVA-RM` |
| A13 | AC6 | `GET /api/products?status=inactive` | 200 | `total` 2; `SRV-EDGE-02, UPS-3KVA-RM`; all `is_active` false |
| A14 | AC6 | `GET /api/products?status=active` | 200 | `total` 8; all `is_active` true |
| A15 | AC6 | `GET /api/products?q=soft&status=active` | 200 | `total` 2; `LIC-VPN-100, SW-ERP-ENT` |
| A16 | AC6 | `GET /api/products?q=lic&status=inactive` | 200 | `{"items":[],"total":0}` |
| A17 | AC9 | `GET /api/products?sort=price` | 422 | `detail[0].loc` = `["query","sort"]` |
| A18 | AC9 | `GET /api/products?order=up` | 422 | `detail[0].loc` = `["query","order"]` |
| A19 | AC9 | `GET /api/products?status=deleted` | 422 | `detail[0].loc` = `["query","status"]` |
| A20 | AC9 | `GET /api/products?q=` + 101 × `a` | 422 | `detail[0].loc` = `["query","q"]`; 100 × `a` returns 200 with `total` 0 |

### Backend / SQL
Read-only slice: the SQL checks prove the API matches the DB truth and that searching/sorting never writes.

| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC1 | A1 | `SELECT p.sku FROM products p JOIN categories c ON c.id = p.category_id WHERE lower(p.sku) LIKE '%lic%' OR lower(p.name) LIKE '%lic%' OR lower(c.name) LIKE '%lic%' ORDER BY p.sku;` | `LIC-VPN-100`, `SW-ERP-ENT` (same as A1) |
| S2 | AC2 | A5 | `SELECT COUNT(*) FROM products WHERE instr(sku, '%') > 0 OR instr(name, '%') > 0;` | `0` (so A5 = 0 rows is correct) |
| S3 | AC4 | A9 | `SELECT sku FROM products ORDER BY lower(name), sku;` | same 10-SKU order as A9 |
| S4 | AC4 | A10 | `SELECT p.sku FROM products p JOIN categories c ON c.id = p.category_id ORDER BY lower(c.name), p.sku;` | same order as A10 |
| S5 | AC6 | A13 | `SELECT sku FROM products WHERE is_active = 0 ORDER BY sku;` | `SRV-EDGE-02`, `UPS-3KVA-RM` |
| S6 | AC1–AC9 | after all API and UI steps | `SELECT COUNT(*), MAX(updated_at) FROM products;` | `10` and the same `MAX(updated_at)` as before the steps (nothing was written) |
| S7 | AC5, AC7, AC8 | n/a | N/A: client-side state and rendering; covered by S6 (no writes). | |

### UI
| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC1 | Open `http://localhost:5173/catalog`, type `lic` in "Search products" | After a short pause 2 rows: `LIC-VPN-100`, `SW-ERP-ENT`; count "2 products"; URL `/catalog?q=lic` |
| U2 | AC1 | Replace the text with `hard` | Rows `SRV-EDGE-02`, `SRV-R740-01` |
| U3 | AC2 | Replace the text with `%` | "No products match "%"" empty state |
| U4 | AC3 | Replace the text with `xyz` | Empty state `No products match "xyz"`, sentence "Check the spelling or search by SKU, name or category.", button "Clear search" |
| U5 | AC3 | Click "Clear search" | Search box empty, 10 rows, URL `/catalog` |
| U6 | AC5 | Click the "NAME" header | Rows re-order: first `NET-SW48-POE`, last `LIC-VPN-100`; NAME header blue with ↑; URL `/catalog?sort=name`; DevTools: NAME `<th aria-sort="ascending">`, others `none` |
| U7 | AC5 | Click "NAME" again | First `LIC-VPN-100`, last `NET-SW48-POE`; ↓; `aria-sort="descending"`; URL `/catalog?sort=name&order=desc` |
| U8 | AC5 | Tab into the table, press Up arrow until a header is focused, move to "CATEGORY" with arrows, press Enter | Sorted by category ascending: first `CAB-CAT6A-50`, last `STO-NAS-24T` |
| U9 | AC4 | Click "STATUS" | First 8 rows Active, last 2 `SRV-EDGE-02`, `UPS-3KVA-RM` Inactive |
| U10 | AC6 | Click the "Inactive" chip | 2 rows; count "2 products"; chip shown as selected; URL contains `status=inactive` |
| U11 | AC6, AC8 | With "Inactive" selected, look at the stepper | Catalog sub-label still "10 products" |
| U12 | AC6 | Click "Active", type `soft` in search | Rows `LIC-VPN-100`, `SW-ERP-ENT` |
| U13 | AC7 | Paste `http://localhost:5173/catalog?q=lic&sort=name&order=desc&status=active` in a new tab | Search box shows `lic`, "Active" chip selected, NAME header ↓; rows `LIC-VPN-100`, `SW-ERP-ENT` |
| U14 | AC7 | In that tab click "All", then press the browser Back button | "Active" selected again, same 2 rows |
| U15 | AC9 | Open `http://localhost:5173/catalog?sort=price` | The UI ignores the unknown sort value and shows the default SKU ascending order (it never sends an invalid value to the API) |

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Sorting by price: products carry no price (prices live only in price books; see `docs/backlog/price-books-notes.md`).
- Pagination, saved views, multi-column sort, fuzzy or accent-insensitive search, category filter dropdown.
- Searching a product description (no description field exists in the MVP).

## Decisions (by the human)
1. **Accepted default: search fields** are SKU, name and category name only (no description field exists in the MVP).
2. **Accepted default: sorting and search are case-insensitive, not accent/locale-aware** (`lower()`; "É" and "E" are different), portable to PostgreSQL.
3. **Accepted default: no pagination** in the MVP (see 002).
4. **Prices live only in price books (option B):** `sort=price` stays invalid (`422`) in this epic.

## Open questions
None.
