# UAT — Slice 008: Product change log (History in the edit panel)

**Jira:** [PLAY-58](https://masterbarragan.atlassian.net/browse/PLAY-58) · **Spec:** [docs/slices/008-product-change-log.md](../slices/008-product-change-log.md)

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

- **Order:** start with the UI block, because the database starts freshly seeded (10 products, no change entries). U8 renames Storage, so the History entry check there depends on U2. Run each block in order, since later rows depend on earlier ones.
- **Reseed between blocks:** run `uv run python -m app.seed --reset` from `backend/` before the API block. The servers can keep running.
- **Timestamps:** History shows UTC (`YYYY-MM-DD HH:mm UTC`), not your local time. S1 runs right after the seed; S12 runs after the final reseed.
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`. Results print as tuples.

Row U11 was added during the build (also in the spec's QA steps). A12 needs curl for DELETE: `curl -i -X DELETE http://localhost:8000/api/products/5/changes`.

Mark each row ✅ or ❌, and add a note for anything that looks off.

## UI

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|------|-------|
| U1 | AC7 | Open `http://localhost:5173/catalog/5/edit` | Below the form a "History" section with "No changes yet" |  |  |
| U2 | AC7, AC8 | Change Name to `Rack Server R740, 2x Xeon Silver, 256 GB` and Category to "Storage", click "Save" | Without reload, History shows 2 entries with the same time (`YYYY-MM-DD HH:mm UTC`): first "Category: Hardware → Storage", then "Name: Rack Server R740, 2x Xeon Silver, 128 GB → Rack Server R740, 2x Xeon Silver, 256 GB" (full text, wrapped) |  |  |
| U3 | AC8 | Click "Deactivate", confirm in the dialog | New top entry "Status: Active → Inactive" (3 entries) |  |  |
| U4 | AC8 | Click "Reactivate" | New top entry "Status: Inactive → Active" (4 entries) |  |  |
| U5 | AC8 | Select the SKU text, type `srv-r740-02`, Save | New top entry "SKU: SRV-R740-01 → SRV-R740-02" (5 entries) |  |  |
| U6 | AC8 | Click "Deactivate", then "Cancel" in the dialog; then change SKU to `UPS-3KVA-RM` and Save (409) | No new entry (still 5) |  |  |
| U7 | AC7 | Click "Cancel", open `http://localhost:5173/catalog/3/edit` | History "No changes yet" |  |  |
| U8 | AC5 | Go to Categories (`/catalog/categories`), rename "Storage" to `Storage Systems`, Save; open `/catalog/5/edit` | Category field shows "Storage Systems"; the History entry still reads "Category: Hardware → Storage" |  |  |
| U9 | AC9 | On `/catalog/5/edit` press Tab through the panel | Focus goes from the form buttons out of the panel without stopping on History entries; DevTools: `<ol aria-label="Change history">` |  |  |
| U10 | AC9 | Open the screen in the browser, run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | 0 axe violations with History empty and filled, in dark and light |  |  |
| U11 | AC7 | Make the browser window about 1280×720, open `/catalog/5/edit` (5 entries from U2–U5) | Every History entry can be reached by scrolling; the long Name entry wraps onto more lines, nothing is cut off; the page does not scroll sideways |  |  |

## API

Use "Try it out" in http://localhost:8000/docs.

| # | AC | Request | Expected status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|------|-------|
| A1 | AC6 | `GET /api/products/5/changes` | 200 | `{"items":[],"total":0}` |  |  |
| A2 | AC6 | `GET /api/products/999/changes` | 404 | `{"detail":"Product 999 not found"}` |  |  |
| A3 | AC1 | `PATCH /api/products/5` `{"name":"Rack Server R740xd, 2x Xeon Silver, 128 GB","category_id":4}`, then `GET /api/products/5/changes` | 200, 200 | `total` 2; `items[0]` `{"field":"category","old_value":"Hardware","new_value":"Storage"}`, `items[1]` `{"field":"name","old_value":"Rack Server R740, 2x Xeon Silver, 128 GB","new_value":"Rack Server R740xd, 2x Xeon Silver, 128 GB"}`; both `changed_at` = the PATCH response's `updated_at` |  |  |
| A4 | AC2 | `PATCH /api/products/5` `{"sku":"SRV-R740-02"}`, then `GET …/5/changes` | 200, 200 | `total` 3; `items[0]` `{"field":"sku","old_value":"SRV-R740-01","new_value":"SRV-R740-02"}` |  |  |
| A5 | AC3 | `POST /api/products/5/deactivate`, then `GET …/5/changes` | 200, 200 | `total` 4; `items[0]` `{"field":"is_active","old_value":"true","new_value":"false"}`, `changed_at` = deactivate response `updated_at` |  |  |
| A6 | AC3 | `POST /api/products/5/reactivate`, then `GET …/5/changes` | 200, 200 | `total` 5; `items[0]` `{"field":"is_active","old_value":"false","new_value":"true"}` |  |  |
| A7 | AC4 | `PATCH /api/products/5` `{"sku":"SRV-R740-02","name":"  Rack Server R740xd, 2x Xeon Silver, 128 GB  ","category_id":4}` | 200 | product unchanged; `GET …/5/changes` `total` still 5 |  |  |
| A8 | AC4 | `PATCH /api/products/5` `{"name":""}` (422); `PATCH /api/products/5` `{"sku":"UPS-3KVA-RM"}` (409); `POST /api/products/5/reactivate` (409); `PATCH /api/products/999` `{"name":"X"}` (404) | 422, 409, 409, 404 | `GET …/5/changes` `total` still 5 |  |  |
| A9 | AC4 | `POST /api/products` `{"sku":"SRV-OLD-01","name":"Legacy Tower Server","category_id":1,"is_active":false}`, then `GET /api/products/11/changes` | 201, 200 | `{"items":[],"total":0}` |  |  |
| A10 | AC4 | `GET /api/products/10/changes` (seeded inactive `UPS-3KVA-RM`) | 200 | `{"items":[],"total":0}` |  |  |
| A11 | AC5 | `PATCH /api/categories/4` `{"name":"Storage Systems"}`, then `GET /api/products/5/changes` | 200, 200 | the category entry still `{"old_value":"Hardware","new_value":"Storage"}`; `total` still 5; `GET /api/products/5` shows `category.name` `Storage Systems` |  |  |
| A12 | AC6 | `POST /api/products/5/changes` with `{}`; `DELETE /api/products/5/changes` (curl `-X DELETE`) | 405, 405 | `{"detail":"Method Not Allowed"}` |  |  |

## Backend / SQL

| # | AC | After step | Query | Expected | ✅/❌ | Notes |
|---|---|---|---|---|------|-------|
| S1 | AC4 | Setup | `SELECT COUNT(*) FROM product_changes;` | `0` (seed writes no entries) |  |  |
| S2 | AC1 | A3 | `SELECT field, old_value, new_value FROM product_changes WHERE product_id = 5 ORDER BY id;` | `name|Rack Server R740, 2x Xeon Silver, 128 GB|Rack Server R740xd, 2x Xeon Silver, 128 GB`, `category|Hardware|Storage` |  |  |
| S3 | AC1 | A3 | `SELECT COUNT(DISTINCT pc.changed_at), MAX(pc.changed_at) = p.updated_at FROM product_changes pc JOIN products p ON p.id = pc.product_id WHERE pc.product_id = 5;` | `1|1` (same timestamp, equal to `updated_at`) |  |  |
| S4 | AC2 | A4 | `SELECT field, old_value, new_value FROM product_changes WHERE product_id = 5 AND field = 'sku';` | `sku|SRV-R740-01|SRV-R740-02` |  |  |
| S5 | AC3 | A5, A6 | `SELECT field, old_value, new_value FROM product_changes WHERE product_id = 5 AND field = 'is_active' ORDER BY id;` | `is_active|true|false`, `is_active|false|true` |  |  |
| S6 | AC3 | A6 | `SELECT pc.changed_at = p.updated_at FROM product_changes pc JOIN products p ON p.id = pc.product_id WHERE pc.id = (SELECT MAX(id) FROM product_changes WHERE product_id = 5);` | `1` |  |  |
| S7 | AC4 | A7, A8 | `SELECT COUNT(*) FROM product_changes WHERE product_id = 5;` and `SELECT COUNT(*) FROM product_changes WHERE product_id = 999;` | `5` and `0` |  |  |
| S8 | AC4 | A9, A10 | `SELECT COUNT(*) FROM product_changes WHERE product_id IN (10, 11);` | `0` |  |  |
| S9 | AC5 | A11 | `SELECT old_value, new_value FROM product_changes WHERE product_id = 5 AND field = 'category';` | `Hardware|Storage` (not rewritten by the rename) |  |  |
| S10 | AC6 | all API steps | `SELECT COUNT(*) FROM product_changes pc LEFT JOIN products p ON p.id = pc.product_id WHERE p.id IS NULL;` and `SELECT COUNT(*) FROM product_changes WHERE field NOT IN ('sku', 'name', 'category', 'is_active');` | `0` and `0` |  |  |
| S11 | AC6 | A12 | `SELECT COUNT(*) FROM product_changes;` | `5` (nothing deleted) |  |  |
| S12 | AC4 | `uv run python -m app.seed --reset` | `SELECT COUNT(*) FROM product_changes;` | `0` |  |  |
| S13 | AC7, AC8 | U5 | `SELECT field, old_value, new_value FROM product_changes WHERE product_id = 5 ORDER BY id DESC;` | `sku|SRV-R740-01|SRV-R740-02`, `is_active|false|true`, `is_active|true|false`, `category|Hardware|Storage`, `name|Rack Server R740, 2x Xeon Silver, 128 GB|Rack Server R740, 2x Xeon Silver, 256 GB` |  |  |
| S14 | AC8 | U6 | same as S13 | still 5 rows (cancelled dialog and failed save wrote nothing) |  |  |
