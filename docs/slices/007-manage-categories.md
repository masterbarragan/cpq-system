---
id: 007
type: story
epic: Product catalog
title: Manage product categories (list, create, rename, deactivate/reactivate)
status: committed
approved_on: 2026-12-03
jira: PLAY-55
jira_epic: PLAY-51
depends_on: [001, 002, 004]
---

> **Build order:** this slice is built **right after 004** (before 005), so the product create form already offers only active categories and slice 005 can build the edit form on top of it. Order: 002 → 003 → 004 → **007** → 005 → 006 → 008. Ids are kept stable (they are not the build order).

## User story
As a **catalog manager**, I want to maintain the list of product categories myself (add, rename, retire and bring back), so that products can be grouped correctly without a developer changing seed data, and retired categories are no longer used for new products while existing products keep theirs.

## Acceptance criteria
- **AC1 (list API):** Given the seeded DB, `GET /api/categories` returns `200` with `total: 7` and the 7 categories sorted by name case-insensitively (tie-breaker `id`): `Accessories, Hardware, Networking, Power, Services, Software, Storage`, each with `id`, `name`, `is_active` (all true), `product_count` (all products using it, active and inactive: Accessories 1, Hardware 2, Networking 1, Power 1, Services 2, Software 2, Storage 1), `created_at`, `updated_at`, `deactivated_at` (null). `?status=active|inactive|all` filters (default `all`); `status=deleted` → `422`. `GET /api/categories/1` returns Hardware; `GET /api/categories/99` → `404 {"detail": "Category 99 not found"}`.
- **AC2 (create):** `POST /api/categories {"name": "Cabling"}` → `201` with `id` 8, `is_active` true, `product_count` 0, `deactivated_at` null, header `Location: /api/categories/8`. The name is trimmed (`"  Licences  "` is stored as `"Licences"`). New categories are always active; any other field (e.g. `is_active`) → `422` (extra field).
- **AC3 (name rules):** whitespace-only or empty → `422` "Name is required"; 61 characters → `422` "At most 60 characters"; exactly 60 characters → accepted; a name that still contains a control character after trimming (Unicode `Cc`, e.g. NUL or a tab) or a lone surrogate (`Cs`) → `422` "Name contains invalid characters" (Decision 8). Errors use `loc ["body","name"]`.
- **AC4 (unique, case-insensitive):** A name equal to an existing one ignoring case, after trimming, active **or inactive**, is rejected with `409` in the `detail[]` shape: `"hardware"` → "Category Hardware already exists" (the message quotes the stored name); `"  POWER "` → "Category Power already exists". Comparison is case-insensitive only (`lower()`), not accent-insensitive.
- **AC5 (rename):** `PATCH /api/categories/8 {"name": "Cables"}` → `200`, `updated_at` later than before. Renaming to the own name in another case (`"CABLES"`) is not a conflict (`200`). Renaming to another category's name (`"software"`) → `409` "Category Software already exists". Same name rules as AC3. Unknown id → `404`. Products show the new name everywhere at once (they reference the category by id): after renaming Hardware (id 1) to "Compute Hardware", `GET /api/products/5` has `category {"id": 1, "name": "Compute Hardware"}`.
- **AC6 (deactivate / reactivate):** `POST /api/categories/6/deactivate` → `200`, `is_active` false, `deactivated_at` = `updated_at` = now (UTC); `POST /api/categories/6/reactivate` → `200`, `is_active` true, `deactivated_at` null. Wrong state → `409 {"detail": "Category Accessories is already inactive"}` / `"Category Compute Hardware is already active"`; unknown id → `404`. `DELETE /api/categories/6` → `405`; categories are never hard-deleted. A category can be deactivated while products use it.
- **AC7 (existing products keep an inactive category):** Given Accessories (id 6) is inactive, Then `CAB-CAT6A-50` keeps `category {"id": 6, "name": "Accessories"}` in the API and shows "Accessories" in the catalog table; the product's own status is unchanged.
- **AC8 (no new use of an inactive category):** Given Accessories is inactive, `POST /api/products {"sku": "CAB-CAT8-10", "name": "Cat8 Patch Cable, 10-pack", "category_id": 6}` → `422` on `loc ["body","category_id"]` "Category is inactive"; the "New product" form's Category select lists only active categories (no Accessories). After reactivation the same POST → `201` and Accessories is offered again. (The edit form's behaviour is specified in slice 005.)
- **AC9 (Categories screen):** Given `/catalog`, a section nav "Products · Categories" sits above the H1; clicking "Categories" opens `/catalog/categories` with H1 "Categories", the count "7 categories" and a table labelled "Categories" with columns Name, Products (right-aligned count), Status (badge "Active"/"Inactive") in the AC1 order. The stepper still marks "01 Catalog" as current (sub-label "10 products"); the nav link of the current section has `aria-current="page"`.
- **AC10 (create in the UI):** "+ New category" opens the side panel "New category" at `/catalog/categories/new` with one field Name. Saving `Cabling` shows the banner "Category Cabling created", resets the form, adds the row between Accessories and Hardware and the count reads "8 categories". Saving `hardware` shows "Category Hardware already exists" under Name, the banner "1 field needs fixing" and focus on Name. An empty name shows "Name is required" and sends no request.
- **AC11 (rename + status in the UI):** Clicking a row (or Enter on it) opens "Edit category" at `/catalog/categories/:id/edit` with Name, the status badge, the usage line "Used by 2 products", and a footer "Deactivate" (or "Reactivate") / "Cancel" / "Save"; "Save" is disabled until the name differs. Renaming Hardware to `Compute Hardware` shows "Category Compute Hardware updated". "Deactivate" (no confirmation, see Open questions) shows "Category Accessories deactivated", both badges "Inactive" and the button becomes "Reactivate" with focus; "Reactivate" shows "Category Accessories reactivated". A 409 wrong-state reply shows its message in the error banner and refreshes the panel. `/catalog/categories/99/edit` shows "Category not found" with "Back to categories".
- **AC12 (default category in the product form):** The "New product" form defaults to Hardware (id 1) only while it is active. If it is inactive, Category starts empty with the placeholder "Select a category"; saving without a choice shows "Category is required" under Category, the banner "1 field needs fixing", focus on Category, and no request is sent.
- **AC13 (accessibility):** axe 0 violations on `/catalog/categories` (4 theme/density combinations), with the panel open and with errors shown; keyboard only: Tab reaches the section nav links, "+ New category" and the table (one stop); every stop shows a focus ring.

## Data model changes
Migration `0003_category_status` (planned as `0002`; slice 010 took that number) (the first migration from 002 already has `categories.name VARCHAR(60)` with the case-insensitive unique index `ux_categories_name_ci` on `lower(name)`):

`categories` (altered; use Alembic batch mode on SQLite)
| Column | Type | Notes |
|---|---|---|
| `is_active` | BOOLEAN NOT NULL DEFAULT true | soft delete flag (1/0 in SQLite) |
| `updated_at` | DATETIME NOT NULL | UTC; backfilled with `created_at` |
| `deactivated_at` | DATETIME NULL | set when `is_active` becomes false, cleared on reactivate (current state only) |

- Case-insensitive uniqueness is checked by the service (`lower(name)` lookup across **all** categories) and backed by the unique index, which the API translates into `409`.
- `product_count` is computed (`COUNT(products.id)` per category), not stored.
- Seed: the 7 categories (fixed ids 1–7) are active. `seed --reset` restores exactly these 7 (removes categories created during tests; dev/QA only, the app never hard-deletes).

## API contract

`GET /api/categories?status=all|active|inactive` → `200`
```json
{
  "items": [
    { "id": 6, "name": "Accessories", "is_active": true, "product_count": 1,
      "created_at": "2026-11-23T09:00:00Z", "updated_at": "2026-11-23T09:00:00Z", "deactivated_at": null },
    { "id": 1, "name": "Hardware", "is_active": true, "product_count": 2,
      "created_at": "2026-11-23T09:00:00Z", "updated_at": "2026-11-23T09:00:00Z", "deactivated_at": null }
  ],
  "total": 7
}
```
Additive change to 004's response (`id`, `name` unchanged; `total` and the other fields added). `status=deleted` → `422`, `detail[0].loc` = `["query","status"]`.

`GET /api/categories/{id}` → `200` category object, or `404 {"detail": "Category 99 not found"}`.

`POST /api/categories`
```json
{ "name": "Cabling" }
```
→ `201`, `Location: /api/categories/8`
```json
{ "id": 8, "name": "Cabling", "is_active": true, "product_count": 0,
  "created_at": "2026-11-23T10:00:00Z", "updated_at": "2026-11-23T10:00:00Z", "deactivated_at": null }
```

`PATCH /api/categories/{id}` `{ "name": "Cables" }` → `200` category object. `name` is required in the body; `extra="forbid"`. A name equal to the current one (exact) → `200`, no write (`updated_at` unchanged).

`POST /api/categories/{id}/deactivate` / `/reactivate` (no body) → `200` category object.

| Case | Status | Body |
|---|---|---|
| invalid name | 422 | `{"detail":[{"loc":["body","name"],"msg":"Name is required","type":"value_error"}]}` / "At most 60 characters" |
| duplicate name | 409 | `{"detail":[{"loc":["body","name"],"msg":"Category Hardware already exists","type":"duplicate"}]}` |
| wrong state | 409 | `{"detail":"Category Accessories is already inactive"}` / `"Category Compute Hardware is already active"` |
| unknown id | 404 | `{"detail":"Category 99 not found"}` |
| `DELETE /api/categories/{id}` | 405 | `{"detail":"Method Not Allowed"}` |

`GET /api/products/{id}` (needed by AC5 and AC7) is built here with the contract of slice 005: `200` product object, or `404 {"detail": "Product 999 not found"}`.

Change to 004's `POST /api/products`: an existing but inactive `category_id` → `422 {"detail":[{"loc":["body","category_id"],"msg":"Category is inactive","type":"value_error"}]}`. Unknown id stays "Unknown category".

Messages (contract, shared by backend and UI): "Name is required", "At most 60 characters", "Category {name} already exists", "Category {name} is already inactive", "Category {name} is already active", "Category {id} not found", "Category is inactive", "Category is required" (client only).

## UI

```
| ( 01 Catalog / 10 products )--( 02 Price books )--( 03 Pricing )            [Dark] [Compact] |
| [ Products ] [(Categories)]                                                                  |
| Categories  7 categories                                [+ New category] | Edit category     |
| NAME ↑                         |  PRODUCTS | STATUS     |                | Name * [Hardware] |
| Accessories                    |         1 | (Active)   |                | Status (Active)   |
| Hardware                  ◄──  |         2 | (Active)   |                | Used by 2 products|
| ...                                                                       | [Deactivate]      |
|                                                                           |  [Cancel] [Save]  |
```
- **Section nav** (`<nav aria-label="Catalog sections">`, `data-testid="catalog-nav"`): two React Router `NavLink`s "Products" (`/catalog`, `nav-products`) and "Categories" (`/catalog/categories`, `nav-categories`), shown on all `/catalog/*` routes, styled as `surface` chips with the pressed-chip look (style guide §4.5) for the current one and `aria-current="page"`. Products is current on `/catalog`, `/catalog/new`, `/catalog/:id/edit`. frontend-dev documents this as a new "Section nav" pattern in the style guide (tokens only, no one-off values).
- Table per §4.3: `aria-label="Categories"`, `data-testid="category-table"`, rows `category-row`, Name is the row header; Products right-aligned, DM Mono, tabular figures (new `size.colCount` token); Status badge §4.4. Fixed order with static "↑" on NAME (no sorting, search or filter in this slice). Count `data-testid="category-count"`.
- "+ New category" primary toolbar button (`new-category`). Side panel `category-form` (same panel pattern as 004/005): H2 "New category" / "Edit category", Name (`field-name`, hint "Up to 60 characters"), status badge (`status-badge`), usage line `category-usage` ("Used by 1 product" / "Used by 2 products" / "Not used by any product"), footer: `deactivate` / `reactivate` secondary button on the left, `form-cancel`, `form-save`. Banners `saved-banner` / `error-banner`.
- Loading / error / not-found states as in 002/005 (titles "Could not load categories", "Category not found" + "Back to categories").
- Product form (004) now loads `GET /api/categories?status=active` and applies AC12.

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
App: http://localhost:5173/catalog/categories · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. Run the API block in order; re-seed with `--reset` before the UI block.

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `GET /api/categories` | 200 | `total` 7; names in order `Accessories, Hardware, Networking, Power, Services, Software, Storage`; `product_count` `1, 2, 1, 1, 2, 2, 1`; all `is_active` true, `deactivated_at` null |
| A2 | AC1 | `GET /api/categories?status=inactive` | 200 | `{"items":[],"total":0}` |
| A3 | AC1 | `GET /api/categories?status=deleted` | 422 | `detail[0].loc` `["query","status"]` |
| A4 | AC1 | `GET /api/categories/1` | 200 | `{"id":1,"name":"Hardware","is_active":true,"product_count":2,…}` |
| A5 | AC1 | `GET /api/categories/99` | 404 | `{"detail":"Category 99 not found"}` |
| A6 | AC2 | `POST /api/categories` `{"name":"Cabling"}` | 201 | `id` 8, `is_active` true, `product_count` 0; header `Location: /api/categories/8` |
| A7 | AC2 | `POST` `{"name":"  Licences  "}` | 201 | `id` 9, `name` `"Licences"` |
| A8 | AC4 | `POST` `{"name":"hardware"}` | 409 | `detail[0]` = `{"loc":["body","name"],"msg":"Category Hardware already exists","type":"duplicate"}` |
| A9 | AC4 | `POST` `{"name":"  POWER "}` | 409 | `msg` "Category Power already exists" |
| A10 | AC3 | `POST` `{"name":"   "}` | 422 | `loc` `["body","name"]`, "Name is required" |
| A11 | AC3 | `POST` `{"name":"<'ABCDEFGHIJ' x 6 + 'K'>"}` (61 chars) | 422 | "At most 60 characters" |
| A12 | AC3 | `POST` `{"name":"<'ABCDEFGHIJ' x 6>"}` (60 chars) | 201 | `id` 10, `name` length 60 |
| A13 | AC2 | `POST` `{"name":"Spare parts","is_active":false}` | 422 | `loc` `["body","is_active"]` (extra field) |
| A14 | AC5 | `PATCH /api/categories/8` `{"name":"Cables"}` | 200 | `name` `Cables`, `updated_at` > `created_at` |
| A15 | AC5 | `PATCH /api/categories/8` `{"name":"CABLES"}` | 200 | `name` `CABLES` (own name, no conflict) |
| A16 | AC5 | `PATCH /api/categories/8` `{"name":"software"}` | 409 | `msg` "Category Software already exists" |
| A17 | AC5 | `PATCH /api/categories/8` `{"name":""}` | 422 | "Name is required" |
| A18 | AC5 | `PATCH /api/categories/99` `{"name":"Ghost"}` | 404 | `{"detail":"Category 99 not found"}` |
| A19 | AC5 | `PATCH /api/categories/1` `{"name":"Compute Hardware"}`, then `GET /api/products/5` | 200, 200 | product 5 `category` = `{"id":1,"name":"Compute Hardware"}` |
| A20 | AC6 | `POST /api/categories/6/deactivate` | 200 | `is_active` false, `deactivated_at` = `updated_at` (not null), `product_count` 1 |
| A21 | AC6 | `POST /api/categories/6/deactivate` again | 409 | `{"detail":"Category Accessories is already inactive"}` |
| A22 | AC6 | `POST /api/categories/1/reactivate` | 409 | `{"detail":"Category Compute Hardware is already active"}` |
| A23 | AC6 | `POST /api/categories/99/deactivate` | 404 | `{"detail":"Category 99 not found"}` |
| A24 | AC1, AC6 | `GET /api/categories?status=active` | 200 | `total` 9; names `ABCDEFGHIJ…(60), CABLES, Compute Hardware, Licences, Networking, Power, Services, Software, Storage` (no Accessories) |
| A25 | AC7 | `GET /api/products/1` | 200 | `sku` `CAB-CAT6A-50`, `category` `{"id":6,"name":"Accessories"}`, `is_active` true |
| A26 | AC8 | `POST /api/products` `{"sku":"CAB-CAT8-10","name":"Cat8 Patch Cable, 10-pack","category_id":6}` | 422 | `detail[0]` = `{"loc":["body","category_id"],"msg":"Category is inactive",…}` |
| A27 | AC4 | `POST /api/categories` `{"name":"accessories"}` | 409 | "Category Accessories already exists" (inactive names stay taken) |
| A28 | AC6 | `POST /api/categories/6/reactivate` | 200 | `is_active` true, `deactivated_at` null |
| A29 | AC8 | repeat A26 | 201 | `category` `{"id":6,"name":"Accessories"}` |
| A30 | AC6 | `DELETE /api/categories/6` (curl `-X DELETE`) | 405 | `{"detail":"Method Not Allowed"}` |
| A31 | AC3 | `POST /api/categories` `{"name":"a\u0000b"}` (hidden control character; decision 8) | 422 | `loc` `["body","name"]`, "Name contains invalid characters" |
| A32 | AC5 | `GET /api/products/999` | 404 | `{"detail":"Product 999 not found"}` |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC1 | Setup | `SELECT id, name, is_active, deactivated_at IS NULL, updated_at = created_at FROM categories ORDER BY id;` | 7 rows `1|Hardware|1|1|1` … `7|Power|1|1|1` |
| S2 | AC1 | Setup | `SELECT c.name, COUNT(p.id) FROM categories c LEFT JOIN products p ON p.category_id = c.id GROUP BY c.id ORDER BY lower(c.name);` | `Accessories|1`, `Hardware|2`, `Networking|1`, `Power|1`, `Services|2`, `Software|2`, `Storage|1` (same as A1) |
| S3 | AC2, AC3 | A6, A7, A12 | `SELECT id, name, length(name), is_active FROM categories WHERE id >= 8 ORDER BY id;` | `8|Cabling|7|1`, `9|Licences|8|1`, `10|ABCDEFGHIJ…|60|1` |
| S4 | AC3, AC4 | A8–A13 | `SELECT COUNT(*) FROM categories;` and `SELECT lower(name), COUNT(*) FROM categories GROUP BY lower(name) HAVING COUNT(*) > 1;` | `10` and no rows (no case-insensitive duplicates) |
| S5 | AC5 | A14–A18 | `SELECT name FROM categories WHERE id = 8;` and `SELECT COUNT(*) FROM categories WHERE name = 'Ghost';` | `CABLES` and `0` |
| S6 | AC5 | A19 | `SELECT name FROM categories WHERE id = 1;` and `SELECT COUNT(*) FROM products WHERE category_id = 1;` | `Compute Hardware` and `2` (products untouched, still point to id 1) |
| S7 | AC6 | A20 | `SELECT is_active, deactivated_at IS NOT NULL, deactivated_at = updated_at FROM categories WHERE id = 6;` | `0|1|1` |
| S8 | AC6, AC7 | A20–A25 | `SELECT sku, category_id, is_active FROM products WHERE category_id = 6;` and note `SELECT id, updated_at FROM categories WHERE id IN (1, 6);` before A21 | `CAB-CAT6A-50|6|1`; `updated_at` of ids 1 and 6 unchanged by A21–A23 |
| S9 | AC8 | A26 | `SELECT COUNT(*) FROM products WHERE sku = 'CAB-CAT8-10';` | `0` |
| S10 | AC6, AC8 | A28, A29 | `SELECT is_active, deactivated_at FROM categories WHERE id = 6;` and `SELECT sku, category_id FROM products WHERE sku = 'CAB-CAT8-10';` | `1|` (NULL) and `CAB-CAT8-10|6` |
| S11 | AC6 | A30 | `SELECT COUNT(*) FROM categories;` and `SELECT COUNT(*) FROM categories WHERE (is_active = 1 AND deactivated_at IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL);` | `10` and `0` (never deleted; flag and timestamp consistent) |
| S12 | AC1–AC8 | all | `SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL;` | `0` (no orphans) |
| S13 | AC10 | U4 | `SELECT id, name, is_active FROM categories WHERE lower(name) = 'cabling';` | exactly 1 row `8|Cabling|1` |
| S14 | AC11 | U6 | `SELECT name FROM categories WHERE id = 1;` | `Compute Hardware` |
| S15 | AC11 | U7 | `SELECT is_active, deactivated_at IS NOT NULL FROM categories WHERE id = 6;` | `0|1` |
| S16 | AC11 | U9 | `SELECT is_active, deactivated_at FROM categories WHERE id = 6;` | `1|` (NULL) |
| S17 | AC12 | U12 | `SELECT COUNT(*) FROM products WHERE sku = 'TST-NOCAT-01';` | `0` |

### UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC9 | Open `http://localhost:5173/catalog`, click "Categories" in the section nav above the H1 | URL `/catalog/categories`; H1 "Categories"; "7 categories"; columns NAME, PRODUCTS, STATUS; rows Accessories 1, Hardware 2, Networking 1, Power 1, Services 2, Software 2, Storage 1, all "Active"; stepper "01 Catalog" still current with "10 products"; DevTools: the "Categories" link has `aria-current="page"` |
| U2 | AC10 | Click "+ New category", leave Name empty, click "Save" | URL `/catalog/categories/new`; "Name is required" under Name; banner "1 field needs fixing"; DevTools Network: no `POST /api/categories` |
| U3 | AC10 | Type `hardware`, Save | "Category Hardware already exists" under Name; banner "1 field needs fixing"; focus on Name; still 7 rows |
| U4 | AC10 | Replace with `Cabling`, Save | Banner "Category Cabling created"; Name field empty again; row "Cabling 0 Active" between Accessories and Hardware; "8 categories" |
| U5 | AC3 | Type 61 characters in Name, press Tab | "At most 60 characters" |
| U6 | AC11 | Click "Cancel", click the row "Hardware" | URL `/catalog/categories/1/edit`; panel "Edit category", Name `Hardware`, badge "Active", "Used by 2 products", "Save" disabled. Change Name to `Compute Hardware`, Save: banner "Category Compute Hardware updated"; the row now reads "Compute Hardware" (after "Cabling"). Click "Products" in the section nav: `SRV-EDGE-02` and `SRV-R740-01` show category "Compute Hardware" |
| U7 | AC11, AC7 | Back on Categories, click "Accessories", click "Deactivate" | No dialog; banner "Category Accessories deactivated"; panel and row badges "Inactive"; button now "Reactivate" with focus. Go to Products: `CAB-CAT6A-50` still shows "Accessories" and "Active" |
| U8 | AC8 | On Products, click "+ New product", open the Category select | 7 options: Cabling, Compute Hardware, Networking, Power, Services, Software, Storage (no Accessories); default selection "Compute Hardware" |
| U9 | AC11, AC8 | Categories → "Accessories" → "Reactivate"; then Products → "+ New product" → Category select | Banner "Category Accessories reactivated", badges "Active"; the select now also offers Accessories (8 options) |
| U10 | AC11 | Open `/catalog/categories/3/edit` (Networking). In Swagger call `POST /api/categories/3/deactivate`. Back in the app (no reload) click "Deactivate" | Error banner "Category Networking is already inactive"; panel refreshes to "Inactive" with "Reactivate". Then click "Reactivate" to restore it |
| U11 | AC11 | Open `http://localhost:5173/catalog/categories/99/edit` | Panel "Category not found" with "Back to categories"; clicking it goes to `/catalog/categories` |
| U12 | AC12 | Categories → "Compute Hardware" → "Deactivate". Products → "+ New product": SKU `TST-NOCAT-01`, Name `No category`, Save | Category shows the placeholder "Select a category"; after Save: "Category is required" under Category, banner "1 field needs fixing", focus on Category, no request sent. Afterwards reactivate "Compute Hardware" |
| U13 | AC13 | Reload `/catalog/categories`, press Tab from the address bar | Focus visits the 3 stepper links, the 2 toggles, "Products", "Categories", "+ New category", then the table (one stop); visible ring on each |
| U14 | AC13 | Open the screen in the browser, run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | 0 axe violations (4 theme/density combinations, panel open, errors shown) |
| U15 | AC11 | Open the row "Software", change Name to `Software X` without saving, then click the row "Storage" | The panel shows `Storage` and its own usage line; nothing from Software is left, and nothing was saved |
| U16 | AC11 | Open "Software", change Name to `Software X` without saving, click "Deactivate", then "Reactivate" | The typed name stays in the field but is not saved: the row still reads "Software" |
| U17 | AC1 | Products → "+ New product", create a product in Storage, then go to Categories | The Storage row's product count went up by 1 |
| U18 | AC9 | Make the window about 800 px wide and try the theme and density buttons with the panel open | The panel moves below the table; the page does not scroll sideways |

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Hard delete of categories (never), merging categories, moving all products of one category to another, nested/sub-categories, category codes or descriptions.
- Search, sort, filter or pagination on the Categories screen (the list is small).
- The product **edit** form's handling of inactive categories (slice 005, built after this one).
- Change history for categories (slice 008 logs product field changes only).
- A confirmation dialog for category deactivation (see Open questions).
- Accent-insensitive uniqueness ("Cafe" vs "Café" are different names).

## Decisions (by the human)
1. **Categories get their own story slice in this epic**: list, create, rename, deactivate/reactivate (soft delete, never hard delete).
2. **Category name unique case-insensitively, ≤ 60 characters** (uniqueness checked against active and inactive categories).
3. **Deactivated categories are not offered when creating/editing a product, but existing products keep them and show them** (AC7, AC8; edit form in 005).
4. **Placement:** built right after 004 (before 005) so the create form already uses it; 004 keeps working with the seeded categories until then.
5. **UI:** a Categories screen reachable from within step 01 Catalog via a secondary section nav, following the style guide.
6. **Accepted default (carried from the epic):** case-insensitive, not accent-aware comparison (`lower()`), same as 003.
7. **No confirmation dialog when deactivating a category** (approved 2026-11-23). It's one click to undo. Reusing 006's dialog for categories can be a later follow-up.
8. **Category names reject hidden control characters** (`422` "Name contains invalid characters"), like product names in 004. Added during the build and accepted with the UAT approval (2026-12-03).

## Open questions

None.
