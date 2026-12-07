# UAT — Slice 007: Manage product categories

**Jira:** [PLAY-55](https://masterbarragan.atlassian.net/browse/PLAY-55) · **Spec:** [docs/slices/007-manage-categories.md](../slices/007-manage-categories.md)

**App:** http://localhost:5173/catalog/categories · **API docs:** http://localhost:8000/docs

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
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`. Results print as tuples.

Mark each row ✅ or ❌, and add a note for anything that looks off.

## UI

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|----|-------|--------------------|------|-------|
| U1 | AC9 | Open `http://localhost:5173/catalog`, click "Categories" in the section nav above the H1 | URL `/catalog/categories`; H1 "Categories"; "7 categories"; columns NAME, PRODUCTS, STATUS; rows Accessories 1, Hardware 2, Networking 1, Power 1, Services 2, Software 2, Storage 1, all "Active"; stepper "01 Catalog" still current with "10 products"; DevTools: the "Categories" link has `aria-current="page"` | | |
| U2 | AC10 | Click "+ New category", leave Name empty, click "Save" | URL `/catalog/categories/new`; "Name is required" under Name; banner "1 field needs fixing"; DevTools Network: no `POST /api/categories` | | |
| U3 | AC10 | Type `hardware`, Save | "Category Hardware already exists" under Name; banner "1 field needs fixing"; focus on Name; still 7 rows | | |
| U4 | AC10 | Replace with `Cabling`, Save | Banner "Category Cabling created"; Name field empty again; row "Cabling 0 Active" between Accessories and Hardware; "8 categories" | | |
| U5 | AC3 | Type 61 characters in Name, press Tab | "At most 60 characters" | | |
| U6 | AC11 | Click "Cancel", click the row "Hardware" | URL `/catalog/categories/1/edit`; panel "Edit category", Name `Hardware`, badge "Active", "Used by 2 products", "Save" disabled. Change Name to `Compute Hardware`, Save: banner "Category Compute Hardware updated"; the row now reads "Compute Hardware" (after "Cabling"). Click "Products" in the section nav: `SRV-EDGE-02` and `SRV-R740-01` show category "Compute Hardware" | | |
| U7 | AC11, AC7 | Back on Categories, click "Accessories", click "Deactivate" | No dialog; banner "Category Accessories deactivated"; panel and row badges "Inactive"; button now "Reactivate" with focus. Go to Products: `CAB-CAT6A-50` still shows "Accessories" and "Active" | | |
| U8 | AC8 | On Products, click "+ New product", open the Category select | 7 options: Cabling, Compute Hardware, Networking, Power, Services, Software, Storage (no Accessories); default selection "Compute Hardware" | | |
| U9 | AC11, AC8 | Categories → "Accessories" → "Reactivate"; then Products → "+ New product" → Category select | Banner "Category Accessories reactivated", badges "Active"; the select now also offers Accessories (8 options) | | |
| U10 | AC11 | Open `/catalog/categories/3/edit` (Networking). In Swagger call `POST /api/categories/3/deactivate`. Back in the app (no reload) click "Deactivate" | Error banner "Category Networking is already inactive"; panel refreshes to "Inactive" with "Reactivate". Then click "Reactivate" to restore it | | |
| U11 | AC11 | Open `http://localhost:5173/catalog/categories/99/edit` | Panel "Category not found" with "Back to categories"; clicking it goes to `/catalog/categories` | | |
| U12 | AC12 | Categories → "Compute Hardware" → "Deactivate". Products → "+ New product": SKU `TST-NOCAT-01`, Name `No category`, Save | Category shows the placeholder "Select a category"; after Save: "Category is required" under Category, banner "1 field needs fixing", focus on Category, no request sent. Afterwards reactivate "Compute Hardware" | | |
| U13 | AC13 | Reload `/catalog/categories`, press Tab from the address bar | Focus visits the 3 stepper links, the 2 toggles, "Products", "Categories", "+ New category", then the table (one stop); visible ring on each | | |
| U14 | AC13 | Open the screen in the browser, run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | 0 axe violations (4 theme/density combinations, panel open, errors shown) | | |

Rows added during the build (also in the spec's QA steps):

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|----|-------|--------------------|------|-------|
| U15 | AC11 | Open the row "Software", change Name to `Software X` without saving, then click the row "Storage" | The panel shows `Storage` and its own usage line; nothing from Software is left, and nothing was saved | | |
| U16 | AC11 | Open "Software", change Name to `Software X` without saving, click "Deactivate", then "Reactivate" | The typed name stays in the field but is not saved: the row still reads "Software" | | |
| U17 | AC1 | Products → "+ New product", create a product in Storage, then go to Categories | The Storage row's product count went up by 1 | | |
| U18 | AC9 | Make the window about 800 px wide and try the theme and density buttons with the panel open | The panel moves below the table; the page does not scroll sideways | | |

## API

Use "Try it out" in http://localhost:8000/docs.

| # | AC | Request | Status | Expected response | ✅/❌ | Notes |
|---|----|---------|--------|-------------------|------|-------|
| A1 | AC1 | `GET /api/categories` | 200 | `total` 7; names in order `Accessories, Hardware, Networking, Power, Services, Software, Storage`; `product_count` `1, 2, 1, 1, 2, 2, 1`; all `is_active` true, `deactivated_at` null | | |
| A2 | AC1 | `GET /api/categories?status=inactive` | 200 | `{"items":[],"total":0}` | | |
| A3 | AC1 | `GET /api/categories?status=deleted` | 422 | `detail[0].loc` `["query","status"]` | | |
| A4 | AC1 | `GET /api/categories/1` | 200 | `{"id":1,"name":"Hardware","is_active":true,"product_count":2,…}` | | |
| A5 | AC1 | `GET /api/categories/99` | 404 | `{"detail":"Category 99 not found"}` | | |
| A6 | AC2 | `POST /api/categories` `{"name":"Cabling"}` | 201 | `id` 8, `is_active` true, `product_count` 0; header `Location: /api/categories/8` | | |
| A7 | AC2 | `POST` `{"name":"  Licences  "}` | 201 | `id` 9, `name` `"Licences"` | | |
| A8 | AC4 | `POST` `{"name":"hardware"}` | 409 | `detail[0]` = `{"loc":["body","name"],"msg":"Category Hardware already exists","type":"duplicate"}` | | |
| A9 | AC4 | `POST` `{"name":"  POWER "}` | 409 | `msg` "Category Power already exists" | | |
| A10 | AC3 | `POST` `{"name":"   "}` | 422 | `loc` `["body","name"]`, "Name is required" | | |
| A11 | AC3 | `POST` `{"name":"<'ABCDEFGHIJ' x 6 + 'K'>"}` (61 chars) | 422 | "At most 60 characters" | | |
| A12 | AC3 | `POST` `{"name":"<'ABCDEFGHIJ' x 6>"}` (60 chars) | 201 | `id` 10, `name` length 60 | | |
| A13 | AC2 | `POST` `{"name":"Spare parts","is_active":false}` | 422 | `loc` `["body","is_active"]` (extra field) | | |
| A14 | AC5 | `PATCH /api/categories/8` `{"name":"Cables"}` | 200 | `name` `Cables`, `updated_at` > `created_at` | | |
| A15 | AC5 | `PATCH /api/categories/8` `{"name":"CABLES"}` | 200 | `name` `CABLES` (own name, no conflict) | | |
| A16 | AC5 | `PATCH /api/categories/8` `{"name":"software"}` | 409 | `msg` "Category Software already exists" | | |
| A17 | AC5 | `PATCH /api/categories/8` `{"name":""}` | 422 | "Name is required" | | |
| A18 | AC5 | `PATCH /api/categories/99` `{"name":"Ghost"}` | 404 | `{"detail":"Category 99 not found"}` | | |
| A19 | AC5 | `PATCH /api/categories/1` `{"name":"Compute Hardware"}`, then `GET /api/products/5` | 200, 200 | product 5 `category` = `{"id":1,"name":"Compute Hardware"}` | | |
| A20 | AC6 | `POST /api/categories/6/deactivate` | 200 | `is_active` false, `deactivated_at` = `updated_at` (not null), `product_count` 1 | | |
| A21 | AC6 | `POST /api/categories/6/deactivate` again | 409 | `{"detail":"Category Accessories is already inactive"}` | | |
| A22 | AC6 | `POST /api/categories/1/reactivate` | 409 | `{"detail":"Category Compute Hardware is already active"}` | | |
| A23 | AC6 | `POST /api/categories/99/deactivate` | 404 | `{"detail":"Category 99 not found"}` | | |
| A24 | AC1, AC6 | `GET /api/categories?status=active` | 200 | `total` 9; names `ABCDEFGHIJ…(60), CABLES, Compute Hardware, Licences, Networking, Power, Services, Software, Storage` (no Accessories) | | |
| A25 | AC7 | `GET /api/products/1` | 200 | `sku` `CAB-CAT6A-50`, `category` `{"id":6,"name":"Accessories"}`, `is_active` true | | |
| A26 | AC8 | `POST /api/products` `{"sku":"CAB-CAT8-10","name":"Cat8 Patch Cable, 10-pack","category_id":6}` | 422 | `detail[0]` = `{"loc":["body","category_id"],"msg":"Category is inactive",…}` | | |
| A27 | AC4 | `POST /api/categories` `{"name":"accessories"}` | 409 | "Category Accessories already exists" (inactive names stay taken) | | |
| A28 | AC6 | `POST /api/categories/6/reactivate` | 200 | `is_active` true, `deactivated_at` null | | |
| A29 | AC8 | repeat A26 | 201 | `category` `{"id":6,"name":"Accessories"}` | | |
| A30 | AC6 | `DELETE /api/categories/6` (curl `-X DELETE`) | 405 | `{"detail":"Method Not Allowed"}` | | |
| A31 | AC3 | `POST /api/categories` `{"name":"a\u0000b"}` (hidden control character; decision 8) | 422 | `loc` `["body","name"]`, "Name contains invalid characters" | | |
| A32 | AC5 | `GET /api/products/999` | 404 | `{"detail":"Product 999 not found"}` | | |

A14: the API shows whole seconds, so wait a second after A6 or `updated_at` can look equal to `created_at`.

## Backend / SQL

Run S1–S2 right after seeding, S3–S12 during the API block, and S13–S17 during the UI block.

| # | AC | After | Query | Expected | ✅/❌ | Notes |
|---|----|-------|-------|----------|------|-------|
| S1 | AC1 | Setup | `SELECT id, name, is_active, deactivated_at IS NULL, updated_at = created_at FROM categories ORDER BY id;` | 7 rows, `(1, 'Hardware', 1, 1, 1)` … `(7, 'Power', 1, 1, 1)` | | |
| S2 | AC1 | Setup | `SELECT c.name, COUNT(p.id) FROM categories c LEFT JOIN products p ON p.category_id = c.id GROUP BY c.id ORDER BY lower(c.name);` | Accessories 1, Hardware 2, Networking 1, Power 1, Services 2, Software 2, Storage 1 | | |
| S3 | AC2, AC3 | A6, A7, A12 | `SELECT id, name, length(name), is_active FROM categories WHERE id >= 8 ORDER BY id;` | `(8, 'Cabling', 7, 1)`, `(9, 'Licences', 8, 1)`, `(10, 'ABCDEFGHIJ…', 60, 1)` | | |
| S4 | AC3, AC4 | A8–A13 | `SELECT COUNT(*) FROM categories;`<br>`SELECT lower(name), COUNT(*) FROM categories GROUP BY lower(name) HAVING COUNT(*) > 1;` | `(10,)` and no rows | | |
| S5 | AC5 | A14–A18 | `SELECT name FROM categories WHERE id = 8;`<br>`SELECT COUNT(*) FROM categories WHERE name = 'Ghost';` | `('CABLES',)` and `(0,)` | | |
| S6 | AC5 | A19 | `SELECT name FROM categories WHERE id = 1;`<br>`SELECT COUNT(*) FROM products WHERE category_id = 1;` | `('Compute Hardware',)` and `(2,)` | | |
| S7 | AC6 | A20 | `SELECT is_active, deactivated_at IS NOT NULL, deactivated_at = updated_at FROM categories WHERE id = 6;` | `(0, 1, 1)` | | |
| S8 | AC6, AC7 | A20 and again after A25 | `SELECT id, updated_at FROM categories WHERE id IN (1, 6);`<br>`SELECT sku, category_id, is_active FROM products WHERE category_id = 6;` | `updated_at` is the same both times; `('CAB-CAT6A-50', 6, 1)` | | |
| S9 | AC8 | A26 | `SELECT COUNT(*) FROM products WHERE sku = 'CAB-CAT8-10';` | `(0,)` | | |
| S10 | AC6, AC8 | A28, A29 | `SELECT is_active, deactivated_at FROM categories WHERE id = 6;`<br>`SELECT sku, category_id FROM products WHERE sku = 'CAB-CAT8-10';` | `(1, None)` and `('CAB-CAT8-10', 6)` | | |
| S11 | AC6 | A30 | `SELECT COUNT(*) FROM categories;`<br>`SELECT COUNT(*) FROM categories WHERE (is_active = 1 AND deactivated_at IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL);` | `(10,)` and `(0,)` | | |
| S12 | AC1–AC8 | all | `SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL;` | `(0,)` | | |
| S13 | AC10 | U4 | `SELECT id, name, is_active FROM categories WHERE lower(name) = 'cabling';` | `(8, 'Cabling', 1)` | | |
| S14 | AC11 | U6 | `SELECT name FROM categories WHERE id = 1;` | `('Compute Hardware',)` | | |
| S15 | AC11 | U7 | `SELECT is_active, deactivated_at IS NOT NULL FROM categories WHERE id = 6;` | `(0, 1)` | | |
| S16 | AC11 | U9 | `SELECT is_active, deactivated_at FROM categories WHERE id = 6;` | `(1, None)` | | |
| S17 | AC12 | U12 | `SELECT COUNT(*) FROM products WHERE sku = 'TST-NOCAT-01';` | `(0,)` | | |

## How the app behaves

- **Hidden control characters:** category names reject them ("Name contains invalid characters"), like product names (decision 8 in the spec).
- **Default category in "New product":** the category with id 1 (seeded as "Hardware") while it is active, whatever its name. When it is inactive, nothing is preselected.
- **Unsaved text:** Deactivate and Reactivate change only the status. Text typed in Name stays in the field and is not saved. Switching rows or closing the panel discards it.
- **Products link:** it always opens the plain list. The earlier search, sort and filter come back with the browser's Back button.
- **Long names:** with the product panel open, the Category column cuts long names ("Compute Har…").

Known limitations:

- If you switch rows while a save is still pending and that save fails, no message appears. The table keeps showing the stored name.
- If a category is deactivated at the same instant a product is created in it, the product can still be saved there.
