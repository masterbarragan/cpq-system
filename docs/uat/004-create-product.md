# UAT — Slice 004: Create a product

**Jira:** [PLAY-54](https://masterbarragan.atlassian.net/browse/PLAY-54) · **Spec:** [docs/slices/004-create-product.md](../slices/004-create-product.md)

**App:** http://localhost:5173/catalog · **Form:** http://localhost:5173/catalog/new · **API docs:** http://localhost:8000/docs

## Setup

Claude starts both servers and seeds the database at Gate 2. To do it yourself, open a new terminal first, so `uv` is on your PATH.

```powershell
# terminal 1 (from backend/)
uv run alembic upgrade head
uv run python -m app.seed --reset
uv run uvicorn app.main:app --reload --port 8000
# terminal 2 (from frontend/)
npm run dev
```

- **Order:** the UI block is the main one. You can do it first, because the database starts freshly seeded (10 products).
- **Reseed between blocks:** run `uv run python -m app.seed --reset` from `backend/` before the API block and again before the UI block, so ids start at 11. The servers can keep running.
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`. Results print as tuples.

Mark each row ✅ or ❌, and add a note for anything that looks off.

## UI

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|----|-------|--------------------|------|-------|
| U1 | AC8 | Open `http://localhost:5173/catalog`, click "+ New product" | URL `/catalog/new`; panel "New product" with SKU, Name, Category = "Hardware", Active switch on; focus in SKU | | |
| U2 | AC5 | Open the Category select | 7 options: Accessories, Hardware, Networking, Power, Services, Software, Storage | | |
| U3 | AC12 | Type `srv-r750-01` in SKU, then move the caret after `srv` with the arrow keys and type `x`, then delete it again | The field shows `SRV-R750-01` while typing (each letter appears in upper case); the `X` appears right after `SRV` (caret not moved to the end); no error on Tab | | |
| U4 | AC8, AC12 | Clear SKU, type `srv r740`, press Tab | Field shows `SRV R740`; under SKU: "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups", rose 2 px border | | |
| U5 | AC8 | Leave Name empty, click "Save" | Banner "2 fields need fixing"; Name shows "Name is required"; focus is on SKU; DevTools Network: no `POST /api/products` | | |
| U6 | AC12 | Replace SKU with `ab--1`, press Tab; then `-abc`, Tab; then paste `abc-` (Ctrl+V), Tab | Field shows `AB--1`, `-ABC`, `ABC-` (upper-cased, hyphens kept) and each time the format error | | |
| U7 | AC9 | SKU `SRV-R740-01`, Name `Duplicate`, Category Hardware, Save | Under SKU "SKU SRV-R740-01 already exists"; banner "1 field needs fixing"; focus on SKU; table unchanged (10 products) | | |
| U8 | AC4 | Type 121 characters in Name, press Tab | "At most 120 characters" | | |
| U9 | AC10, AC12 | SKU type `srv-r750-01`, Name `Rack Server R750, 2x Xeon Gold, 256 GB`, Category Hardware, Active on, Save. DevTools Network: inspect the request body | Request body `"sku":"SRV-R750-01"`; banner "Product SRV-R750-01 created"; form reset (empty SKU/Name, Hardware, Active on); row `SRV-R750-01` right after `SRV-R740-01` with "Active"; count "11 products"; stepper "11 products" | | |
| U10 | AC10 | Type SKU `TST-CANCEL-01`, click "Cancel" | Panel closes, URL `/catalog`, focus on "+ New product", no new row | | |
| U11 | AC6 | Click "+ New product", SKU `SRV-OLD-01`, Name `Legacy Tower Server`, switch Active off, Save | Banner "Product SRV-OLD-01 created"; new row with "Inactive" badge; count "12 products" | | |
| U12 | AC8 | Open `http://localhost:5173/catalog/new` directly, press Escape | Panel opens from the URL; Escape closes it | | |
| U13 | AC11 | Stop API, `uv run python -m app.seed --reset --empty`, start API, open `/catalog` | Empty state "No products yet" now has a "+ New product" button; clicking it opens the form. Re-seed with `--reset` afterwards. | | |
| U14 | AC8 | Open the screen in the browser and run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | axe 0 violations with the form open, with errors shown, in dark and light | | |

Extra rows, not in the spec's QA steps (they cover what the code review found):

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|----|-------|--------------------|------|-------|
| U15 | AC8 | On `/catalog`, type `lic` in the search box and click "+ New product" straight away (within a quarter of a second) | The panel opens and **stays** open; the table is filtered to 2 rows; URL `/catalog/new?q=lic` | | |
| U16 | AC10 | With the panel open, change the search to `srv` and click "Cancel" straight away | The panel closes and **stays** closed; URL `/catalog?q=srv`. Clear the search afterwards | | |
| U17 | AC12 | Click "+ New product", type `SRV-R750` in SKU, select only the first `R`, type `r` | Still `SRV-R750`, and the caret sits right after that `R`, not at the end | | |
| U18 | AC10 | DevTools › Network › throttle to "3G" (or slower). Fill in a valid new product, click "Save", and try to type, press Escape and click "Cancel" while it saves | Nothing changes until the save finishes; exactly one `POST`; then the success banner. Turn throttling off | | |
| U19 | AC9 | DevTools › Network › "Offline". Fill in a valid product and click "Save" | A red banner says the API is not reachable; what you typed is kept; Save works again once you are back online | | |
| U20 | AC8 | Make the window about 800 px wide, then use the theme and density buttons with the panel open | The panel moves below the table; the page does not scroll sideways; readable in dark, light, compact and comfortable | | |

## API

Use "Try it out" in http://localhost:8000/docs. `POST` means `POST /api/products`.

| # | AC | Request | Status | Expected response | ✅/❌ | Notes |
|---|----|---------|--------|-------------------|------|-------|
| A1 | AC5 | `GET /api/categories` | 200 | 7 items in order `Accessories, Hardware, Networking, Power, Services, Software, Storage`; `Hardware` has `id` 1 | | |
| A2 | AC1 | `POST /api/products` `{"sku":"SRV-R750-01","name":"Rack Server R750, 2x Xeon Gold, 256 GB","category_id":1,"is_active":true}` | 201 | `id` 11, `category.name` `Hardware`, `is_active` true, `deactivated_at` null, `created_at` = `updated_at`; header `Location: /api/products/11` | | |
| A3 | AC1 | `GET /api/products` | 200 | `total` 11; `items[3..6]` SKUs: `SRV-EDGE-02, SRV-R740-01, SRV-R750-01, STO-NAS-24T` | | |
| A4 | AC2 | `POST /api/products` `{"sku":"srv-r750-02","name":"X","category_id":1}` (lower case) | 422 | `detail[0].loc` `["body","sku"]`, `msg` "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups" (the API does not upper-case) | | |
| A5 | AC2 | `POST` `{"sku":"srv r740","name":"X","category_id":1}` | 422 | same `loc`/`msg` as A4 | | |
| A6 | AC2 | `POST` `{"sku":"AB","name":"X","category_id":1}` | 422 | same `loc`/`msg` as A4 | | |
| A7 | AC2 | `POST` `{"sku":"ABCDEFGHIJ-KLMNOPQRST","name":"X","category_id":1}` (21 chars) | 422 | same `loc`/`msg` as A4 | | |
| A8 | AC2 | `POST` `{"sku":"---","name":"X","category_id":1}` | 422 | same `loc`/`msg` as A4 | | |
| A9 | AC2 | `POST` `{"sku":"-ABC","name":"X","category_id":1}` | 422 | same `loc`/`msg` as A4 | | |
| A10 | AC2 | `POST` `{"sku":"ABC-","name":"X","category_id":1}` | 422 | same `loc`/`msg` as A4 | | |
| A11 | AC2 | `POST` `{"sku":"AB--1","name":"X","category_id":1}` | 422 | same `loc`/`msg` as A4 | | |
| A12 | AC2 | `POST` `{"sku":"ABC","name":"Three-char SKU","category_id":6}` | 201 | `sku` `ABC` | | |
| A13 | AC2 | `POST` `{"sku":"ABCDEFGHIJ-KLMNOPQRS","name":"Twenty-char SKU","category_id":6}` (20 chars) | 201 | `sku` `ABCDEFGHIJ-KLMNOPQRS` | | |
| A14 | AC2, AC3 | `POST` `{"sku":"SRV-R740-01","name":"Duplicate","category_id":1}` | 409 | `detail[0]` = `{"loc":["body","sku"],"msg":"SKU SRV-R740-01 already exists","type":"duplicate"}` (409, not 422: the format `SRV-R740-01` is valid) | | |
| A15 | AC3 | `POST` `{"sku":"UPS-3KVA-RM","name":"Duplicate of inactive","category_id":7}` | 409 | `msg` "SKU UPS-3KVA-RM already exists" | | |
| A16 | AC4 | `POST` `{"sku":"TST-NAME-01","name":"   ","category_id":1}` | 422 | `loc` `["body","name"]`, `msg` "Name is required" | | |
| A17 | AC4 | `POST` `{"sku":"TST-NAME-02","name":"<121 characters: 'ABCDEFGHIJ' x 12 + 'K'>","category_id":1}` | 422 | `loc` `["body","name"]`, `msg` "At most 120 characters" | | |
| A18 | AC4 | `POST` `{"sku":"TST-NAME-03","name":"<120 characters: 'ABCDEFGHIJ' x 12>","category_id":1}` | 201 | `name` length 120 | | |
| A19 | AC4 | `POST` `{"sku":"NET-RTR-01","name":"  Edge Router  ","category_id":3}` | 201 | `name` `"Edge Router"` | | |
| A20 | AC5 | `POST` `{"sku":"TST-CAT-01","name":"No category"}` | 422 | `loc` `["body","category_id"]` (field required) | | |
| A21 | AC5 | `POST` `{"sku":"TST-CAT-02","name":"Bad category","category_id":99}` | 422 | `loc` `["body","category_id"]`, `msg` "Unknown category" | | |
| A22 | AC6 | `POST` `{"sku":"CAB-CAT8-10","name":"Cat8 Patch Cable, 10-pack","category_id":6}` (no `is_active`) | 201 | `is_active` true | | |
| A23 | AC6 | `POST` `{"sku":"SRV-OLD-01","name":"Legacy Tower Server","category_id":1,"is_active":false}` | 201 | `is_active` false, `deactivated_at` = `created_at` | | |
| A24 | AC7 | `POST` `{"sku":"TST-XTRA-01","name":"Extra","category_id":1,"list_price":"10.00"}` | 422 | `loc` `["body","list_price"]`, extra field not permitted | | |
| A25 | AC2 | `POST` with body `{}` | 422 | 3 errors: `sku`, `name`, `category_id` | | |
| A26 | AC4 | `POST` `{"sku":"TST-CTRL-01","name":"a\u0000b","category_id":1}` (hidden control character; added during the build) | 422 | `loc` `["body","name"]`, `msg` "Name contains invalid characters" | | |

## Backend / SQL

Run S1–S11 after the API block and before reseeding. Run S12–S14 during the UI block.

| # | AC | After | Query | Expected | ✅/❌ | Notes |
|---|----|-------|-------|----------|------|-------|
| S1 | AC1 | A2 | `SELECT id, sku, name, category_id, is_active, deactivated_at IS NULL, created_at = updated_at FROM products WHERE sku = 'SRV-R750-01';` | `(11, 'SRV-R750-01', 'Rack Server R750, 2x Xeon Gold, 256 GB', 1, 1, 1, 1)` | | |
| S2 | AC2 | A4–A11 | `SELECT COUNT(*) FROM products WHERE sku IN ('srv-r750-02', 'SRV-R750-02', 'srv r740', 'AB', 'ABCDEFGHIJ-KLMNOPQRST', '---', '-ABC', 'ABC-', 'AB--1');` | `(0,)` | | |
| S3 | AC2 | A12, A13 | `SELECT sku, length(sku) FROM products WHERE sku IN ('ABC', 'ABCDEFGHIJ-KLMNOPQRS') ORDER BY sku;` | `('ABC', 3)`, `('ABCDEFGHIJ-KLMNOPQRS', 20)` | | |
| S4 | AC2 | all API steps | `SELECT COUNT(*) FROM products WHERE sku <> upper(sku) OR sku LIKE '-%' OR sku LIKE '%-' OR sku LIKE '%--%' OR length(sku) NOT BETWEEN 3 AND 20;` | `(0,)` | | |
| S5 | AC3 | A14, A15 | `SELECT sku, name, COUNT(*) FROM products WHERE sku IN ('SRV-R740-01', 'UPS-3KVA-RM') GROUP BY sku ORDER BY sku;` | One of each, with the original names (`Rack Server R740, 2x Xeon Silver, 128 GB`, `UPS 3 kVA Rack-mount, Line-interactive`) | | |
| S6 | AC4 | A16–A19 | `SELECT sku, length(name), name FROM products WHERE sku LIKE 'TST-NAME-%' OR sku = 'NET-RTR-01' ORDER BY sku;` | `('NET-RTR-01', 11, 'Edge Router')`, `('TST-NAME-03', 120, 'ABCDEFGHIJ…')` | | |
| S7 | AC5 | A20, A21 | `SELECT COUNT(*) FROM products WHERE sku LIKE 'TST-CAT-%';` | `(0,)` | | |
| S8 | AC5 | all | `SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL;` | `(0,)` | | |
| S9 | AC6 | A22, A23 | `SELECT sku, is_active, deactivated_at = created_at FROM products WHERE sku IN ('CAB-CAT8-10', 'SRV-OLD-01') ORDER BY sku;` | `('CAB-CAT8-10', 1, None)`, `('SRV-OLD-01', 0, 1)` | | |
| S10 | AC7, AC4 | A24, A26 | `SELECT COUNT(*) FROM products WHERE sku IN ('TST-XTRA-01', 'TST-CTRL-01');` | `(0,)` | | |
| S11 | AC1 | all API steps | `SELECT COUNT(*), COUNT(DISTINCT sku) FROM products;` | `(17, 17)` | | |
| S12 | AC10, AC12 | U9 | `SELECT sku, name, category_id, is_active FROM products WHERE sku = 'SRV-R750-01';` | `('SRV-R750-01', 'Rack Server R750, 2x Xeon Gold, 256 GB', 1, 1)` (typed in lower case, stored upper case) | | |
| S13 | AC8, AC9 | U5 and U7, before U9 | `SELECT COUNT(*) FROM products;` | `(10,)` | | |
| S14 | AC10 | U10 | `SELECT COUNT(*) FROM products WHERE sku = 'TST-CANCEL-01';` | `(0,)` | | |

## How the app behaves (implementation choices)

- **Errors while clicking:** if you leave a field with an error by clicking a button, the error appears after the click, so the button doesn't move away from the mouse.
- **Cancel and history:** Cancel goes to `/catalog` as a new history entry, so the browser's Back button reopens the form.
- **Search state:** search, sort and status filters are kept while the form opens, saves and closes. A new product that doesn't match the current filter is created but not shown in the table.
- **Category messages:** if the category list can't load, the form says so and offers "Retry". With no category, the message is "Category is required" (wording not in the spec).
- **While saving:** the fields, Cancel and Escape are locked until the server answers. If you use the browser's Back button meanwhile, the product is still created and the table refreshes, but no message appears.
- **Names:** hidden control characters are rejected with "Name contains invalid characters". That includes a tab inside a name, for example pasted from a spreadsheet. Accepted at UAT on 2026-12-03 (spec Decision 6).
- **Offline test (U19):** on the dev server the page may reload when you go back online, which clears the form. That would be the dev server, not the app.
- **Phone widths:** not supported yet (slice 002 leaves layouts under 1280 px out of scope). At about 400 px the top navigation scrolls sideways and the Name column collapses.
- **Unknown category in the API:** it is reported once the other fields are valid.
