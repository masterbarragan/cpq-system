# UAT — Slice 005: Edit a product's SKU, name and category

**Jira:** [PLAY-56](https://masterbarragan.atlassian.net/browse/PLAY-56) · **Spec:** [docs/slices/005-edit-product.md](../slices/005-edit-product.md)

**App:** http://localhost:5173/catalog · **API docs:** http://localhost:8000/docs

## Setup

Claude migrates, seeds and starts both servers at Gate 2. To do it yourself, open a new terminal first, so `uv` is on your PATH.

```powershell
# terminal 1 (from backend/)
uv run alembic upgrade head
uv run python -m app.seed --reset
uv run uvicorn app.main:app --reload --port 8000
# terminal 2 (from frontend/)
npm run dev
```

- **Order:** start with the UI block, because the database starts freshly seeded (7 categories, 10 products). Run each block in order, since later rows depend on earlier ones.
- **Reseed between blocks:** run `uv run python -m app.seed --reset` from `backend/` before the API block. The servers can keep running.
- **Timestamps (API block):** before A3, note `SELECT created_at, updated_at FROM products WHERE id = 5;` (T_created, T_before). After A4, note `updated_at` again (T_A4).
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`. Results print as tuples.
- **Test ids:** the panel's status badge is inside `product-status` (the table rows use the same `status-badge`).

Rows A27 and U16 were added during the build (also in the spec's QA steps).

Mark each row ✅ or ❌, and add a note for anything that looks off.

## UI

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|------|-------|
| U1 | AC11 | Open `http://localhost:5173/catalog`, click the row `SRV-R740-01` | URL `/catalog/5/edit`; panel "Edit product"; SKU `SRV-R740-01` (editable); Name `Rack Server R740, 2x Xeon Silver, 128 GB`; Category "Hardware"; Status "Active"; "Save" disabled |  |  |
| U2 | AC11 | Press Escape, Tab into the table, Arrow Down to `NET-SW48-POE`, press Enter | Panel opens at `/catalog/3/edit` for `NET-SW48-POE`; Escape closes it and focus returns to that row |  |  |
| U3 | AC12 | Open `/catalog/5/edit`, change Category to "Storage" and back to "Hardware" | "Save" becomes enabled, then disabled again when the value equals the loaded one |  |  |
| U4 | AC12 | Change Name to `Rack Server R740, 2x Xeon Silver, 256 GB`, click "Save". DevTools Network: inspect the PATCH body | Body is `{"name":"Rack Server R740, 2x Xeon Silver, 256 GB"}` only; banner "Product SRV-R740-01 updated"; the table row shows the new name; "Save" disabled again |  |  |
| U5 | AC13 | Select the SKU text and type `srv-r740-02` | Field shows `SRV-R740-02` while typing; "Save" enabled |  |  |
| U6 | AC13 | Click "Save" | Banner "Product SRV-R740-02 updated"; URL still `/catalog/5/edit`; in the table the row now reads `SRV-R740-02`, between `SRV-EDGE-02` and `STO-NAS-24T`; no `SRV-R740-01` row |  |  |
| U7 | AC13 | Change SKU to `UPS-3KVA-RM`, Save | Under SKU "SKU UPS-3KVA-RM already exists"; banner "1 field needs fixing"; focus on SKU |  |  |
| U8 | AC13 | Change SKU to `ab--1`, press Tab, then Save | Field shows `AB--1`; "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups"; DevTools Network: no `PATCH` |  |  |
| U9 | AC14 | Click "Cancel", reopen `/catalog/5/edit`, clear Name, click "Save" | "Name is required" under Name; banner "1 field needs fixing"; focus in Name; DevTools Network: no `PATCH` |  |  |
| U10 | AC10 | Click "Cancel", click the row `UPS-3KVA-RM`, change Name to `UPS 3 kVA Rack-mount, Line-interactive, v2`, Save | Banner "Product UPS-3KVA-RM updated"; status badge still "Inactive" |  |  |
| U11 | AC9 | In Swagger call `POST /api/categories/6/deactivate`. Open `http://localhost:5173/catalog/1/edit` (`CAB-CAT6A-50`), open the Category select | Category shows "Accessories (inactive)"; options: "Accessories (inactive)", Hardware, Networking, Power, Services, Software, Storage. Change Name to `Cat6A Patch Cable, 50-pack, blue`, Save: banner "Product CAB-CAT6A-50 updated", category still Accessories |  |  |
| U12 | AC9 | Open `http://localhost:5173/catalog/2/edit` (`LIC-VPN-100`), open the Category select | 6 options: Hardware, Networking, Power, Services, Software, Storage (no Accessories). Then in Swagger call `POST /api/categories/6/reactivate` |  |  |
| U13 | AC16 | Open `/catalog/3/edit` in two browser tabs. Tab A: Name `48-Port PoE+ Managed Switch, tab A`, Save. Tab B (not reloaded): Name `48-Port PoE+ Managed Switch, tab B`, Save | Both show "Product NET-SW48-POE updated"; after reloading `/catalog` the row reads "…, tab B" |  |  |
| U14 | AC15 | Open `http://localhost:5173/catalog/999/edit` | Panel shows "Product not found" and "Back to catalog"; clicking it goes to `/catalog` |  |  |
| U15 | AC11 | Open the screen in the browser and run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | axe 0 violations with the edit panel open (dark and light), incl. errors shown |  |  |
| U16 | AC15 | Open `http://localhost:5173/catalog/abc/edit` (id is not a number) | Same as U14: "Product not found" and "Back to catalog"; the table is still shown |  |  |

## API

Use "Try it out" in http://localhost:8000/docs.

| # | AC | Request | Expected status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|------|-------|
| A1 | AC1 | `GET /api/products/5` | 200 | `sku` `SRV-R740-01`, `category.name` `Hardware`, `is_active` true |  |  |
| A2 | AC1 | `GET /api/products/999` | 404 | `{"detail":"Product 999 not found"}` |  |  |
| A3 | AC2 | `PATCH /api/products/5` `{"name":"Rack Server R740xd, 2x Xeon Silver, 128 GB","category_id":4}` | 200 | `name` new value, `category` `{"id":4,"name":"Storage"}`, `sku` `SRV-R740-01`, `is_active` true, `created_at` = T_created, `updated_at` > T_before |  |  |
| A4 | AC3 | `PATCH /api/products/5` `{"category_id":3}` | 200 | `category.name` `Networking`; `name` still `Rack Server R740xd, 2x Xeon Silver, 128 GB` |  |  |
| A5 | AC3 | `PATCH /api/products/5` `{}` | 422 | `detail[0].msg` "At least one field is required" |  |  |
| A6 | AC5, AC6 | `PATCH /api/products/5` `{"sku":"SRV-R740-01"}` (own SKU) | 200 | `sku` `SRV-R740-01`; `updated_at` = T_A4 (no write) |  |  |
| A7 | AC6 | `PATCH /api/products/5` `{"name":"  Rack Server R740xd, 2x Xeon Silver, 128 GB  ","category_id":3}` | 200 | values unchanged; `updated_at` = T_A4 |  |  |
| A8 | AC4 | `PATCH /api/products/5` `{"sku":"srv-r740-02"}` | 422 | `loc` `["body","sku"]`, "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups" (not upper-cased by the API) |  |  |
| A9 | AC4 | `PATCH /api/products/5` `{"sku":"AB--1"}` | 422 | same `loc`/`msg` as A8 |  |  |
| A10 | AC5 | `PATCH /api/products/5` `{"sku":"UPS-3KVA-RM"}` (inactive product's SKU) | 409 | `detail[0]` = `{"loc":["body","sku"],"msg":"SKU UPS-3KVA-RM already exists","type":"duplicate"}` |  |  |
| A11 | AC5 | `PATCH /api/products/5` `{"sku":"NET-SW48-POE"}` (active product's SKU) | 409 | `msg` "SKU NET-SW48-POE already exists" |  |  |
| A12 | AC4 | `PATCH /api/products/5` `{"sku":"SRV-R740-02"}` | 200 | `sku` `SRV-R740-02`, `id` 5, `name` and `category` (Networking) unchanged, `updated_at` > T_A4 |  |  |
| A13 | AC4 | `GET /api/products` | 200 | `items[3..5]` SKUs `SRV-EDGE-02, SRV-R740-02, STO-NAS-24T`; `SRV-R740-01` no longer present; `total` 10 |  |  |
| A14 | AC7 | `PATCH /api/products/5` `{"is_active":false}` | 422 | `detail[0].loc` `["body","is_active"]` |  |  |
| A15 | AC7 | `PATCH /api/products/5` `{"id":50}` | 422 | `detail[0].loc` `["body","id"]` |  |  |
| A16 | AC8 | `PATCH /api/products/5` `{"name":"   "}` | 422 | `loc` `["body","name"]`, "Name is required" |  |  |
| A17 | AC8 | `PATCH /api/products/5` `{"name":"<'ABCDEFGHIJ' x 12 + 'K'>"}` (121) | 422 | "At most 120 characters" |  |  |
| A18 | AC8 | `PATCH /api/products/5` `{"name":"<'ABCDEFGHIJ' x 12>"}` (120) | 200 | `name` length 120 |  |  |
| A19 | AC8 | `PATCH /api/products/5` `{"name":"  Rack Server R740  "}` | 200 | `name` `"Rack Server R740"` |  |  |
| A20 | AC8 | `PATCH /api/products/5` `{"category_id":99}` | 422 | `loc` `["body","category_id"]`, "Unknown category" |  |  |
| A21 | AC8 | `PATCH /api/products/999` `{"name":"Ghost"}` | 404 | `{"detail":"Product 999 not found"}` |  |  |
| A22 | AC10 | `PATCH /api/products/4` `{"name":"Edge Compute Node, fanless, gen 2"}` | 200 | `name` updated, `is_active` false, `deactivated_at` unchanged |  |  |
| A23 | AC9 | `POST /api/categories/6/deactivate`, then `PATCH /api/products/2` `{"category_id":6}` | 200, 422 | second call: `detail[0]` = `{"loc":["body","category_id"],"msg":"Category is inactive",…}` |  |  |
| A24 | AC9 | `PATCH /api/products/1` `{"name":"Cat6A Patch Cable, 50-pack, blue"}` | 200 | `category` `{"id":6,"name":"Accessories"}` kept |  |  |
| A25 | AC9 | note `updated_at` of product 1, then `PATCH /api/products/1` `{"category_id":6}` | 200 | `category` Accessories; `updated_at` unchanged (no-op) |  |  |
| A26 | AC9 | `POST /api/categories/6/reactivate`, then `PATCH /api/products/2` `{"category_id":6}` | 200, 200 | product 2 `category` `{"id":6,"name":"Accessories"}` |  |  |
| A27 | AC5, AC8 | `PATCH /api/products/5` `{"sku":"NET-SW48-POE","category_id":99}` (two errors at once) | 422 | only `detail[0]` `loc` `["body","category_id"]`, "Unknown category" (the category is checked before SKU uniqueness; the 409 appears once the category is fixed); `SELECT sku, category_id FROM products WHERE id = 5;` unchanged |  |  |

## Backend / SQL

| # | AC | After step | Query | Expected | ✅/❌ | Notes |
|---|---|---|---|---|------|-------|
| S1 | AC2 | A3 | `SELECT sku, name, category_id, is_active, created_at, updated_at > '<T_before>' FROM products WHERE id = 5;` | `SRV-R740-01|Rack Server R740xd, 2x Xeon Silver, 128 GB|4|1|<T_created>|1` |  |  |
| S2 | AC3 | A4 | `SELECT name, category_id FROM products WHERE id = 5;` | `Rack Server R740xd, 2x Xeon Silver, 128 GB|3` |  |  |
| S3 | AC5, AC6 | A6, A7 | `SELECT sku, name, category_id, updated_at = '<T_A4>' FROM products WHERE id = 5;` | `SRV-R740-01|Rack Server R740xd, 2x Xeon Silver, 128 GB|3|1` (no write) |  |  |
| S4 | AC4, AC5 | A8–A11 | `SELECT sku FROM products WHERE id = 5;` and `SELECT sku, COUNT(*) FROM products WHERE sku IN ('UPS-3KVA-RM', 'NET-SW48-POE', 'srv-r740-02', 'SRV-R740-02', 'AB--1') GROUP BY sku ORDER BY sku;` | `SRV-R740-01` and `NET-SW48-POE|1`, `UPS-3KVA-RM|1` (no duplicate, nothing else written) |  |  |
| S5 | AC4 | A12 | `SELECT id, sku, name, category_id, created_at FROM products WHERE id = 5;` and `SELECT COUNT(*) FROM products WHERE sku = 'SRV-R740-01';` | `5|SRV-R740-02|Rack Server R740xd, 2x Xeon Silver, 128 GB|3|<T_created>` and `0` |  |  |
| S6 | AC7 | A14, A15 | `SELECT id, is_active FROM products WHERE id = 5;` and `SELECT COUNT(*) FROM products WHERE id = 50;` | `5|1` and `0` |  |  |
| S7 | AC8 | A16, A17 (check before A18) | `SELECT name, category_id FROM products WHERE id = 5;` | unchanged from S5 (`…R740xd…|3`) |  |  |
| S8 | AC8 | A19, A20 | `SELECT name, length(name), category_id FROM products WHERE id = 5;` | `Rack Server R740|16|3` (A20 wrote nothing) |  |  |
| S9 | AC8 | A21 | `SELECT COUNT(*) FROM products WHERE id = 999 OR name = 'Ghost';` | `0` (PATCH never creates) |  |  |
| S10 | AC10 | A22 | `SELECT name, is_active, deactivated_at IS NOT NULL FROM products WHERE id = 4;` | `Edge Compute Node, fanless, gen 2|0|1` |  |  |
| S11 | AC9 | A23–A25 | `SELECT id, category_id, name FROM products WHERE id IN (1, 2) ORDER BY id;` | `1|6|Cat6A Patch Cable, 50-pack, blue`, `2|2|VPN Gateway License, 100 seats` |  |  |
| S12 | AC9 | A26 | `SELECT category_id FROM products WHERE id = 2;` | `6` |  |  |
| S13 | AC2 | all API steps | `SELECT COUNT(*), COUNT(DISTINCT sku) FROM products;` and `SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL;` | `10|10` and `0` |  |  |
| S14 | AC12 | U4 | `SELECT sku, name, category_id FROM products WHERE id = 5;` | `SRV-R740-01|Rack Server R740, 2x Xeon Silver, 256 GB|1` |  |  |
| S15 | AC13 | U6 | `SELECT sku FROM products WHERE id = 5;` | `SRV-R740-02` |  |  |
| S16 | AC13, AC14 | U7, U8, U9 | same as S15, plus `SELECT name FROM products WHERE id = 5;` | `SRV-R740-02` and `Rack Server R740, 2x Xeon Silver, 256 GB` (failed saves wrote nothing) |  |  |
| S17 | AC16 | U13 | `SELECT name FROM products WHERE id = 3;` | `48-Port PoE+ Managed Switch, tab B` |  |  |
| S18 | AC1, AC11, AC15 | n/a | N/A: read-only; S13 confirms no extra rows. | |  |  |
