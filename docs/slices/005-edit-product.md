---
id: 005
type: story
epic: Product catalog
title: Edit a product's SKU, name and category
status: committed
approved_on: 2026-12-11
jira: PLAY-56
jira_epic: PLAY-51
depends_on: [001, 002, 004, 007]
---

> **Build order:** after 007 (categories), because the edit form must hide inactive categories (AC9). Order: 002 → 003 → 004 → 007 → **005** → 006 → 008.

## User story
As a **catalog manager**, I want to open a product and correct its SKU, name or category, so that the catalog stays accurate without re-creating the product (and losing its identity for later quotes).

## Acceptance criteria
- **AC1 (read one):** `GET /api/products/5` returns `200` with `SRV-R740-01` (same shape as the list items); `GET /api/products/999` returns `404` with `{"detail": "Product 999 not found"}`.
- **AC2 (update):** Given the seeded catalog, When I `PATCH /api/products/5` with `{"name": "Rack Server R740xd, 2x Xeon Silver, 128 GB", "category_id": 4}`, Then I get `200` with the new name and category `{"id": 4, "name": "Storage"}`; `sku`, `id`, `is_active` and `created_at` are unchanged and `updated_at` is later than before.
- **AC3 (partial):** `PATCH` with only `{"category_id": 3}` changes only the category; with only `{"name": "…"}` changes only the name; with only `{"sku": "…"}` changes only the SKU. An empty body `{}` → `422` "At least one field is required".
- **AC4 (SKU is editable, same format rule):** `PATCH /api/products/5 {"sku": "SRV-R740-02"}` → `200` with `sku` `SRV-R740-02`; `id`, `name`, category, `is_active`, `created_at` unchanged; the product moves to its new place in the SKU-ordered list (between `SRV-EDGE-02` and `STO-NAS-24T`). The format rule and message are the same as create (004 AC2): `^(?=.{3,20}$)[A-Z0-9]+(?:-[A-Z0-9]+)*$`, "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups". The API never transforms the SKU: lower-case `srv-r740-02` → `422`; `AB--1` → `422`.
- **AC5 (SKU unique on edit):** A SKU used by **another** product, active (`NET-SW48-POE`) or inactive (`UPS-3KVA-RM`), → `409` in the same `detail[]` shape as create: `{"loc": ["body","sku"], "msg": "SKU UPS-3KVA-RM already exists", "type": "duplicate"}`; nothing changes. Sending the product's **own unchanged** SKU (`{"sku": "SRV-R740-01"}` while it is still `SRV-R740-01`) is not a conflict: `200`.
- **AC6 (no-op save):** A `PATCH` whose values all equal the stored ones (after trimming the name) → `200` with the unchanged product and **no write** (`updated_at` unchanged).
- **AC7 (status is not editable here):** Unknown fields (`is_active`, `id`) → `422` (status changes are slice 006).
- **AC8 (validation):** Same rules and messages as create: name trimmed, whitespace-only → "Name is required", 121 chars → "At most 120 characters", 120 chars accepted; `category_id: 99` → "Unknown category". `PATCH /api/products/999` with a valid body → `404`.
- **AC9 (inactive categories):** Given Accessories (id 6) is deactivated (slice 007: `POST /api/categories/6/deactivate`): moving another product into it, `PATCH /api/products/2 {"category_id": 6}`, → `422` on `loc ["body","category_id"]` "Category is inactive"; a product that already has it keeps it: `PATCH /api/products/1 {"name": "Cat6A Patch Cable, 50-pack, blue"}` → `200` with `category` Accessories, and `PATCH /api/products/1 {"category_id": 6}` (its current category) → `200`, no write. In the UI, the edit form of `CAB-CAT6A-50` shows Category "Accessories (inactive)" and its select offers the 6 active categories plus "Accessories (inactive)"; the edit form of `LIC-VPN-100` offers only the 6 active categories.
- **AC10 (inactive products):** Inactive products can be edited too: `PATCH /api/products/4` `{"name": "Edge Compute Node, fanless, gen 2"}` → `200`, still `is_active` false.
- **AC11 (open from the list):** Given `/catalog`, When I click a row (or focus it with the arrow keys and press Enter), Then the side panel "Edit product" opens at `/catalog/5/edit` showing SKU `SRV-R740-01` (editable, mono, auto-uppercase as in 004 AC12), Name, Category, and the status as a badge ("Active").
- **AC12 (save):** When I change the name and press "Save", Then the banner "Product SRV-R740-01 updated" appears (it always quotes the SKU **after** the save), the row shows the new name after the list refetch, and the panel stays open with the saved values. "Save" is disabled until a value differs from the loaded one; the request body contains only the changed fields.
- **AC13 (SKU in the form):** Typing `srv-r740-02` in SKU shows `SRV-R740-02`; Save → banner "Product SRV-R740-02 updated", the URL stays `/catalog/5/edit` and the table row moves to its new SKU position. Saving `UPS-3KVA-RM` shows "SKU UPS-3KVA-RM already exists" under SKU, the banner "1 field needs fixing" and focus on SKU. `AB--1` shows the format error on blur and sends no request.
- **AC14 (errors in the form):** Clearing the name and pressing "Save" shows "Name is required" inline, the banner "1 field needs fixing", focus moves to Name and no request is sent. A 422 from the server is mapped to its field the same way.
- **AC15 (not found):** Opening `http://localhost:5173/catalog/999/edit` shows the panel error state "Product not found" with a "Back to catalog" button; the table is still shown.
- **AC16 (concurrency):** Last save wins: two saves of the same product from two tabs both succeed and the second one's values are stored (no conflict error).

## Data model changes
None. `updated_at` set to now (UTC) on every update that changes at least one value (AC6). SKU uniqueness is enforced by the existing unique index (translated to `409`).

## API contract

`GET /api/products/{id}` → `200` product object (shape from 002), or `404 {"detail": "Product 999 not found"}`.

`PATCH /api/products/{id}`
```json
{ "sku": "SRV-R740-02", "name": "Rack Server R740xd, 2x Xeon Silver, 128 GB", "category_id": 4 }
```
→ `200`
```json
{
  "id": 5,
  "sku": "SRV-R740-02",
  "name": "Rack Server R740xd, 2x Xeon Silver, 128 GB",
  "category": { "id": 4, "name": "Storage" },
  "is_active": true,
  "created_at": "2026-11-23T09:00:00Z",
  "updated_at": "2026-11-23T11:02:13Z",
  "deactivated_at": null
}
```
- Allowed fields: `sku`, `name`, `category_id` (all optional, at least one). `extra="forbid"`.
- `{}` → `422 {"detail": [{"loc": ["body"], "msg": "At least one field is required", "type": "value_error"}]}`.
- Bad SKU format → `422 {"detail": [{"loc": ["body","sku"], "msg": "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups", "type": "value_error"}]}` (same validator as 004).
- SKU of another product → `409 {"detail": [{"loc": ["body","sku"], "msg": "SKU UPS-3KVA-RM already exists", "type": "duplicate"}]}`. Uniqueness is checked against **all** products, active and inactive, excluding the product itself.
- Inactive category that is not the product's current one → `422 {"detail": [{"loc": ["body","category_id"], "msg": "Category is inactive", "type": "value_error"}]}`.
- Unknown id → `404 {"detail": "Product 999 not found"}` (checked before body semantics; a malformed body on an unknown id may return 422 first, which is fine).

## UI

```
| Catalog  10 products   [Search…] (All)(Active)(Inactive) [+ New product] | Edit product            |
| SKU          | NAME                         | CATEGORY | STATUS        | SKU *    [SRV-R740-01]  |
| SRV-R740-01  | Rack Server R740, 2x Xeon…   | Hardware | (Active)  ◄── | Name *   [Rack Server…] |
|                                                                        | Category*[Hardware ▾]   |
|                                                                        | Status   (Active)       |
|                                                                        |      [Cancel] [Save]    |
```
- Rows become actionable (RAC `onRowAction`): click or Enter navigates to `/catalog/:id/edit`. The row being edited keeps a selected look (accent text on SKU) while the panel is open.
- Same panel component and field patterns as 004 (`product-form`, H2 "Edit product"); SKU is a normal required field (`field-sku`) with the same auto-uppercase and client validation as 004.
- Category select: options from `GET /api/categories?status=active`; if the product's current category is not in that list, it is added as an extra option labelled "<name> (inactive)" (selected), so the user can switch back to it before saving. The label comes from `product.category.name`; no API shape change.
- Only changed fields are sent; "Save" is disabled while values equal the loaded ones or while the request is pending.
- Loading the product shows skeleton fields; 404 shows the panel error state (`data-testid="error-state"`, title "Product not found", button "Back to catalog" → `/catalog`).
- Cancel / Escape closes the panel, returns to `/catalog` and puts focus back on the row.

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
App: http://localhost:5173/catalog · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. Run the API block in order; re-seed with `--reset` between the API block and the UI block.

Before A3, note the timestamps: `SELECT created_at, updated_at FROM products WHERE id = 5;` (call them T_created, T_before). After A4 note `updated_at` again (T_A4).

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `GET /api/products/5` | 200 | `sku` `SRV-R740-01`, `category.name` `Hardware`, `is_active` true |
| A2 | AC1 | `GET /api/products/999` | 404 | `{"detail":"Product 999 not found"}` |
| A3 | AC2 | `PATCH /api/products/5` `{"name":"Rack Server R740xd, 2x Xeon Silver, 128 GB","category_id":4}` | 200 | `name` new value, `category` `{"id":4,"name":"Storage"}`, `sku` `SRV-R740-01`, `is_active` true, `created_at` = T_created, `updated_at` > T_before |
| A4 | AC3 | `PATCH /api/products/5` `{"category_id":3}` | 200 | `category.name` `Networking`; `name` still `Rack Server R740xd, 2x Xeon Silver, 128 GB` |
| A5 | AC3 | `PATCH /api/products/5` `{}` | 422 | `detail[0].msg` "At least one field is required" |
| A6 | AC5, AC6 | `PATCH /api/products/5` `{"sku":"SRV-R740-01"}` (own SKU) | 200 | `sku` `SRV-R740-01`; `updated_at` = T_A4 (no write) |
| A7 | AC6 | `PATCH /api/products/5` `{"name":"  Rack Server R740xd, 2x Xeon Silver, 128 GB  ","category_id":3}` | 200 | values unchanged; `updated_at` = T_A4 |
| A8 | AC4 | `PATCH /api/products/5` `{"sku":"srv-r740-02"}` | 422 | `loc` `["body","sku"]`, "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups" (not upper-cased by the API) |
| A9 | AC4 | `PATCH /api/products/5` `{"sku":"AB--1"}` | 422 | same `loc`/`msg` as A8 |
| A10 | AC5 | `PATCH /api/products/5` `{"sku":"UPS-3KVA-RM"}` (inactive product's SKU) | 409 | `detail[0]` = `{"loc":["body","sku"],"msg":"SKU UPS-3KVA-RM already exists","type":"duplicate"}` |
| A11 | AC5 | `PATCH /api/products/5` `{"sku":"NET-SW48-POE"}` (active product's SKU) | 409 | `msg` "SKU NET-SW48-POE already exists" |
| A12 | AC4 | `PATCH /api/products/5` `{"sku":"SRV-R740-02"}` | 200 | `sku` `SRV-R740-02`, `id` 5, `name` and `category` (Networking) unchanged, `updated_at` > T_A4 |
| A13 | AC4 | `GET /api/products` | 200 | `items[3..5]` SKUs `SRV-EDGE-02, SRV-R740-02, STO-NAS-24T`; `SRV-R740-01` no longer present; `total` 10 |
| A14 | AC7 | `PATCH /api/products/5` `{"is_active":false}` | 422 | `detail[0].loc` `["body","is_active"]` |
| A15 | AC7 | `PATCH /api/products/5` `{"id":50}` | 422 | `detail[0].loc` `["body","id"]` |
| A16 | AC8 | `PATCH /api/products/5` `{"name":"   "}` | 422 | `loc` `["body","name"]`, "Name is required" |
| A17 | AC8 | `PATCH /api/products/5` `{"name":"<'ABCDEFGHIJ' x 12 + 'K'>"}` (121) | 422 | "At most 120 characters" |
| A18 | AC8 | `PATCH /api/products/5` `{"name":"<'ABCDEFGHIJ' x 12>"}` (120) | 200 | `name` length 120 |
| A19 | AC8 | `PATCH /api/products/5` `{"name":"  Rack Server R740  "}` | 200 | `name` `"Rack Server R740"` |
| A20 | AC8 | `PATCH /api/products/5` `{"category_id":99}` | 422 | `loc` `["body","category_id"]`, "Unknown category" |
| A21 | AC8 | `PATCH /api/products/999` `{"name":"Ghost"}` | 404 | `{"detail":"Product 999 not found"}` |
| A22 | AC10 | `PATCH /api/products/4` `{"name":"Edge Compute Node, fanless, gen 2"}` | 200 | `name` updated, `is_active` false, `deactivated_at` unchanged |
| A23 | AC9 | `POST /api/categories/6/deactivate`, then `PATCH /api/products/2` `{"category_id":6}` | 200, 422 | second call: `detail[0]` = `{"loc":["body","category_id"],"msg":"Category is inactive",…}` |
| A24 | AC9 | `PATCH /api/products/1` `{"name":"Cat6A Patch Cable, 50-pack, blue"}` | 200 | `category` `{"id":6,"name":"Accessories"}` kept |
| A25 | AC9 | note `updated_at` of product 1, then `PATCH /api/products/1` `{"category_id":6}` | 200 | `category` Accessories; `updated_at` unchanged (no-op) |
| A26 | AC9 | `POST /api/categories/6/reactivate`, then `PATCH /api/products/2` `{"category_id":6}` | 200, 200 | product 2 `category` `{"id":6,"name":"Accessories"}` |
| A27 | AC5, AC8 | `PATCH /api/products/5` `{"sku":"NET-SW48-POE","category_id":99}` (two errors at once) | 422 | only `detail[0]` `loc` `["body","category_id"]`, "Unknown category" (the category is checked before SKU uniqueness; the 409 appears once the category is fixed); `SELECT sku, category_id FROM products WHERE id = 5;` unchanged |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC2 | A3 | `SELECT sku, name, category_id, is_active, created_at, updated_at > '<T_before>' FROM products WHERE id = 5;` | `SRV-R740-01|Rack Server R740xd, 2x Xeon Silver, 128 GB|4|1|<T_created>|1` |
| S2 | AC3 | A4 | `SELECT name, category_id FROM products WHERE id = 5;` | `Rack Server R740xd, 2x Xeon Silver, 128 GB|3` |
| S3 | AC5, AC6 | A6, A7 | `SELECT sku, name, category_id, updated_at = '<T_A4>' FROM products WHERE id = 5;` | `SRV-R740-01|Rack Server R740xd, 2x Xeon Silver, 128 GB|3|1` (no write) |
| S4 | AC4, AC5 | A8–A11 | `SELECT sku FROM products WHERE id = 5;` and `SELECT sku, COUNT(*) FROM products WHERE sku IN ('UPS-3KVA-RM', 'NET-SW48-POE', 'srv-r740-02', 'SRV-R740-02', 'AB--1') GROUP BY sku ORDER BY sku;` | `SRV-R740-01` and `NET-SW48-POE|1`, `UPS-3KVA-RM|1` (no duplicate, nothing else written) |
| S5 | AC4 | A12 | `SELECT id, sku, name, category_id, created_at FROM products WHERE id = 5;` and `SELECT COUNT(*) FROM products WHERE sku = 'SRV-R740-01';` | `5|SRV-R740-02|Rack Server R740xd, 2x Xeon Silver, 128 GB|3|<T_created>` and `0` |
| S6 | AC7 | A14, A15 | `SELECT id, is_active FROM products WHERE id = 5;` and `SELECT COUNT(*) FROM products WHERE id = 50;` | `5|1` and `0` |
| S7 | AC8 | A16, A17 (check before A18) | `SELECT name, category_id FROM products WHERE id = 5;` | unchanged from S5 (`…R740xd…|3`) |
| S8 | AC8 | A19, A20 | `SELECT name, length(name), category_id FROM products WHERE id = 5;` | `Rack Server R740|16|3` (A20 wrote nothing) |
| S9 | AC8 | A21 | `SELECT COUNT(*) FROM products WHERE id = 999 OR name = 'Ghost';` | `0` (PATCH never creates) |
| S10 | AC10 | A22 | `SELECT name, is_active, deactivated_at IS NOT NULL FROM products WHERE id = 4;` | `Edge Compute Node, fanless, gen 2|0|1` |
| S11 | AC9 | A23–A25 | `SELECT id, category_id, name FROM products WHERE id IN (1, 2) ORDER BY id;` | `1|6|Cat6A Patch Cable, 50-pack, blue`, `2|2|VPN Gateway License, 100 seats` |
| S12 | AC9 | A26 | `SELECT category_id FROM products WHERE id = 2;` | `6` |
| S13 | AC2 | all API steps | `SELECT COUNT(*), COUNT(DISTINCT sku) FROM products;` and `SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL;` | `10|10` and `0` |
| S14 | AC12 | U4 | `SELECT sku, name, category_id FROM products WHERE id = 5;` | `SRV-R740-01|Rack Server R740, 2x Xeon Silver, 256 GB|1` |
| S15 | AC13 | U6 | `SELECT sku FROM products WHERE id = 5;` | `SRV-R740-02` |
| S16 | AC13, AC14 | U7, U8, U9 | same as S15, plus `SELECT name FROM products WHERE id = 5;` | `SRV-R740-02` and `Rack Server R740, 2x Xeon Silver, 256 GB` (failed saves wrote nothing) |
| S17 | AC16 | U13 | `SELECT name FROM products WHERE id = 3;` | `48-Port PoE+ Managed Switch, tab B` |
| S18 | AC1, AC11, AC15 | n/a | N/A: read-only; S13 confirms no extra rows. | |

### UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC11 | Open `http://localhost:5173/catalog`, click the row `SRV-R740-01` | URL `/catalog/5/edit`; panel "Edit product"; SKU `SRV-R740-01` (editable); Name `Rack Server R740, 2x Xeon Silver, 128 GB`; Category "Hardware"; Status "Active"; "Save" disabled |
| U2 | AC11 | Press Escape, Tab into the table, Arrow Down to `NET-SW48-POE`, press Enter | Panel opens at `/catalog/3/edit` for `NET-SW48-POE`; Escape closes it and focus returns to that row |
| U3 | AC12 | Open `/catalog/5/edit`, change Category to "Storage" and back to "Hardware" | "Save" becomes enabled, then disabled again when the value equals the loaded one |
| U4 | AC12 | Change Name to `Rack Server R740, 2x Xeon Silver, 256 GB`, click "Save". DevTools Network: inspect the PATCH body | Body is `{"name":"Rack Server R740, 2x Xeon Silver, 256 GB"}` only; banner "Product SRV-R740-01 updated"; the table row shows the new name; "Save" disabled again |
| U5 | AC13 | Select the SKU text and type `srv-r740-02` | Field shows `SRV-R740-02` while typing; "Save" enabled |
| U6 | AC13 | Click "Save" | Banner "Product SRV-R740-02 updated"; URL still `/catalog/5/edit`; in the table the row now reads `SRV-R740-02`, between `SRV-EDGE-02` and `STO-NAS-24T`; no `SRV-R740-01` row |
| U7 | AC13 | Change SKU to `UPS-3KVA-RM`, Save | Under SKU "SKU UPS-3KVA-RM already exists"; banner "1 field needs fixing"; focus on SKU |
| U8 | AC13 | Change SKU to `ab--1`, press Tab, then Save | Field shows `AB--1`; "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups"; DevTools Network: no `PATCH` |
| U9 | AC14 | Click "Cancel", reopen `/catalog/5/edit`, clear Name, click "Save" | "Name is required" under Name; banner "1 field needs fixing"; focus in Name; DevTools Network: no `PATCH` |
| U10 | AC10 | Click "Cancel", click the row `UPS-3KVA-RM`, change Name to `UPS 3 kVA Rack-mount, Line-interactive, v2`, Save | Banner "Product UPS-3KVA-RM updated"; status badge still "Inactive" |
| U11 | AC9 | In Swagger call `POST /api/categories/6/deactivate`. Open `http://localhost:5173/catalog/1/edit` (`CAB-CAT6A-50`), open the Category select | Category shows "Accessories (inactive)"; options: "Accessories (inactive)", Hardware, Networking, Power, Services, Software, Storage. Change Name to `Cat6A Patch Cable, 50-pack, blue`, Save: banner "Product CAB-CAT6A-50 updated", category still Accessories |
| U12 | AC9 | Open `http://localhost:5173/catalog/2/edit` (`LIC-VPN-100`), open the Category select | 6 options: Hardware, Networking, Power, Services, Software, Storage (no Accessories). Then in Swagger call `POST /api/categories/6/reactivate` |
| U13 | AC16 | Open `/catalog/3/edit` in two browser tabs. Tab A: Name `48-Port PoE+ Managed Switch, tab A`, Save. Tab B (not reloaded): Name `48-Port PoE+ Managed Switch, tab B`, Save | Both show "Product NET-SW48-POE updated"; after reloading `/catalog` the row reads "…, tab B" |
| U14 | AC15 | Open `http://localhost:5173/catalog/999/edit` | Panel shows "Product not found" and "Back to catalog"; clicking it goes to `/catalog` |
| U15 | AC11 | Open the screen in the browser and run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | axe 0 violations with the edit panel open (dark and light), incl. errors shown |
| U16 | AC15 | Open `http://localhost:5173/catalog/abc/edit` (id is not a number) | Same as U14: "Product not found" and "Back to catalog"; the table is still shown |

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Changing the status (slice 006).
- Change history of edits (slice 008).
- Any price or currency on the product (prices live only in price books).
- Concurrent-edit protection (optimistic locking / `If-Match`), "unsaved changes" warning.
- Keeping old SKUs as aliases or redirects after a SKU change.

## Decisions (by the human)
1. **SKU is editable** (replaces the former "SKU is immutable" AC): `PATCH` can change `sku`, with the same format rule as create, uniqueness against all products including inactive ones (`409`, same `detail[]` shape), and the product's own unchanged SKU is not a conflict. (AC4, AC5, AC13.) Later quotes will reference the product `id`, not the SKU.
2. **SKU auto-uppercase in the form** (as in 004); the API stays strict and rejects lower case. (AC4, AC13.)
3. **Concurrency: last save wins** (no optimistic locking in the MVP). (AC16.)
4. **Change log** of edits is its own slice (008), not part of this one.
5. **Inactive categories** (slice 007) are not offered for a product, but a product keeps and shows its current inactive category. (AC9.)

## Open questions
None.
