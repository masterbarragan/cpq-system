---
id: 004
type: story
epic: Product catalog
title: Create a product
status: committed
approved_on: 2026-12-03
jira: PLAY-54
jira_epic: PLAY-51
depends_on: [001, 002]
---

## User story
As a **catalog manager**, I want to add a new product with its SKU, name, category and status, so that it becomes part of the catalog and can be priced later (in price books).

## Acceptance criteria
- **AC1 (create):** Given the seeded catalog, When I submit `{"sku": "SRV-R750-01", "name": "Rack Server R750, 2x Xeon Gold, 256 GB", "category_id": 1, "is_active": true}`, Then I get `201` with the new product (`id` 11, category `{"id": 1, "name": "Hardware"}`, `is_active` true, `deactivated_at` null), the catalog now has 11 products, and the list (SKU order) shows `SRV-EDGE-02`, `SRV-R740-01`, `SRV-R750-01`, `STO-NAS-24T` in that sequence.
- **AC2 (SKU format, API is strict):** The SKU must be 3–20 characters in total, made of groups of upper-case letters `A–Z` and digits `0–9` separated by single hyphens, with no leading, trailing or repeated hyphen: `^(?=.{3,20}$)[A-Z0-9]+(?:-[A-Z0-9]+)*$`. The API **never transforms** the SKU (no upper-casing, no trimming). Rejected with `422` on `loc ["body","sku"]` and the message "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups":
  - `srv-r750-01` (lower case, otherwise valid: the API does **not** upper-case it)
  - `srv r740` (lower case + space)
  - `AB` (2 chars) and `ABCDEFGHIJ-KLMNOPQRST` (21 chars)
  - `---`, `-ABC`, `ABC-`, `AB--1` (hyphen rules)
  - Accepted: `ABC` (3 chars), `ABCDEFGHIJ-KLMNOPQRS` (20 chars), `SRV-R750-01` (AC1). `SRV-R740-01` also passes the format check: posting it returns `409` (duplicate, AC3), not `422`.
- **AC3 (SKU unique):** Submitting an existing SKU, active (`SRV-R740-01`) or inactive (`UPS-3KVA-RM`), is rejected with `409` and the message "SKU SRV-R740-01 already exists" (resp. `UPS-3KVA-RM`) on the `sku` field; no row is written.
- **AC4 (name):** The name is trimmed before validation and storage. Empty or whitespace-only → `422` "Name is required"; 121 characters → `422` "At most 120 characters"; exactly 120 characters → accepted; `"  Edge Router  "` is stored as `"Edge Router"`. A name that still contains a control character after trimming (Unicode `Cc`, e.g. NUL or a tab) or a lone surrogate (`Cs`) → `422` "Name contains invalid characters" (Decision 6). Names are not unique (only SKUs are).
- **AC5 (category):** `GET /api/categories` returns the 7 seeded categories sorted by name (`Accessories, Hardware, Networking, Power, Services, Software, Storage`). `category_id` missing → `422` (field required); `category_id: 99` → `422` "Unknown category".
- **AC6 (active flag):** `is_active` defaults to `true` when omitted. Creating with `is_active: false` stores an inactive product with `deactivated_at` = `created_at`, shown with the "Inactive" badge.
- **AC7 (strict body):** Unknown fields are rejected with `422` (e.g. `"list_price": "10.00"`: products never carry a price, prices live only in price books; or `"id": 50`).
- **AC8 (form, client validation):** Given `/catalog`, When I click "+ New product", Then a side panel "New product" opens at `/catalog/new` with SKU, Name, Category (default "Hardware"), Active (on). Errors appear under a field after it loses focus. When I type `srv r740` in SKU (shown as `SRV R740`, see AC12), leave Name empty and press "Save", Then no request is sent, the banner reads "2 fields need fixing", both fields show their messages with a 2 px rose border, and focus moves to SKU.
- **AC9 (form, server errors):** When I save the form with SKU `SRV-R740-01` (valid format, duplicate), Then the `409` message "SKU SRV-R740-01 already exists" appears under SKU, the banner reads "1 field needs fixing", and focus moves to SKU. Any 422 from the API is mapped to its field the same way.
- **AC10 (success):** When I save a valid form (AC1 values), Then the banner "Product SRV-R750-01 created" appears (`role="status"`), the form is reset for the next entry, the table shows the new row, the count reads "11 products" and the stepper sub-label "11 products". "Cancel" closes the panel without creating anything and returns to `/catalog`.
- **AC11 (empty-state CTA):** Given the catalog is empty (`seed --reset --empty`), Then the empty state shows a primary "+ New product" button that opens the same form.
- **AC12 (SKU auto-uppercase in the UI only):** In the SKU field, letters are converted to upper case **while typing and on paste** (client-side transform; the caret stays where it was). Typing `srv-r750-01` shows `SRV-R750-01` and the request body contains `"sku": "SRV-R750-01"`. Characters that are not letters (spaces, `_`, extra hyphens) are **not** removed: `ab--1` shows `AB--1` and gets the format error on blur. The client format check uses the same regex and message as AC2. Lower-case SKUs reaching the API (e.g. via Swagger or curl) are still rejected with `422` (AC2).

## Data model changes
None (tables from 002). `created_at` = `updated_at` = now (UTC) on insert. SKU uniqueness is enforced by the existing unique index (the API translates the violation into `409`).

## API contract

`GET /api/categories` → `200`
```json
{ "items": [ { "id": 6, "name": "Accessories" }, { "id": 1, "name": "Hardware" }, { "id": 3, "name": "Networking" }, { "id": 7, "name": "Power" }, { "id": 5, "name": "Services" }, { "id": 2, "name": "Software" }, { "id": 4, "name": "Storage" } ] }
```
(Slice 007 extends this response additively with `is_active`, `product_count`, timestamps and a `status` filter.)

`POST /api/products`
```json
{ "sku": "SRV-R750-01", "name": "Rack Server R750, 2x Xeon Gold, 256 GB", "category_id": 1, "is_active": true }
```
→ `201`, header `Location: /api/products/11`
```json
{
  "id": 11,
  "sku": "SRV-R750-01",
  "name": "Rack Server R750, 2x Xeon Gold, 256 GB",
  "category": { "id": 1, "name": "Hardware" },
  "is_active": true,
  "created_at": "2026-11-23T10:15:00Z",
  "updated_at": "2026-11-23T10:15:00Z",
  "deactivated_at": null
}
```

Errors (all use the FastAPI `detail[]` shape so the UI has one mapping path; `loc[-1]` = field name):
```json
// 422
{ "detail": [ { "loc": ["body", "sku"], "msg": "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups", "type": "value_error" },
              { "loc": ["body", "name"], "msg": "Name is required", "type": "value_error" } ] }
// 409
{ "detail": [ { "loc": ["body", "sku"], "msg": "SKU SRV-R740-01 already exists", "type": "duplicate" } ] }
```
Messages are part of the contract (backend and UI use the same texts): "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups", "SKU {sku} already exists", "Name is required", "Name contains invalid characters", "At most 120 characters", "Unknown category". Pydantic's own messages are acceptable for "field required" and "extra fields not permitted".

Implementation note for backend-dev: Pydantic v2's default regex engine (Rust `regex`) does not support look-ahead. Implement the rule as a length check (3–20) plus `^[A-Z0-9]+(?:-[A-Z0-9]+)*$` in one validator that emits the single message above, or set `regex_engine="python-re"`. Either way the behaviour must equal the full regex in AC2. The SKU rule is shared with slice 005 (one function).

## UI

```
| Catalog  10 products      [Search…] (All)(Active)(Inactive)  [+ New product] |  New product           |
| SKU | NAME | CATEGORY | STATUS                                              |  ┌ 2 fields need fixing ┐|
| ...                                                                         |  SKU *      [SRV R740 ] |
|                                                                             |  SKU must be 3–20 …     |
|                                                                             |  Name *     [         ] |
|                                                                             |  Name is required       |
|                                                                             |  Category * [Hardware▾] |
|                                                                             |  Active     (●  )       |
|                                                                             |       [Cancel] [Save]   |
```
- "+ New product" primary toolbar button (`data-testid="new-product"`) navigates to `/catalog/new`; the side panel (`size.formPanel`, `aria-labelledby` its H2 "New product", `data-testid="product-form"`) sits right of the table, as in the design artboard. If 003 is not merged yet the button sits alone in the toolbar.
- Fields per style guide §4.8: SKU (mono, `field-sku`, hint "A–Z, 0–9 and single hyphens, 3–20 characters"; `onChange` upper-cases the value and restores the caret position; `autoCapitalize="characters"`, `spellCheck={false}`), Name (`field-name`, hint "Up to 120 characters"), Category RAC `Select` filled from `GET /api/categories` (`field-category`), Active RAC `Switch` (`field-active`). Required fields have the ` *` suffix.
- Client validation mirrors the server rules and messages (one `validate(values)`); the server stays the authority.
- Save is disabled while the request is pending. On success the panel stays open with an empty form and the success banner (`saved-banner`); the list query is invalidated.
- Escape or "Cancel" (`form-cancel`) closes the panel and returns focus to "+ New product".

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
App: http://localhost:5173/catalog · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. Re-run `uv run python -m app.seed --reset` between the API block and the UI block so ids start at 11 again.

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC5 | `GET /api/categories` | 200 | 7 items in order `Accessories, Hardware, Networking, Power, Services, Software, Storage`; `Hardware` has `id` 1 |
| A2 | AC1 | `POST /api/products` `{"sku":"SRV-R750-01","name":"Rack Server R750, 2x Xeon Gold, 256 GB","category_id":1,"is_active":true}` | 201 | `id` 11, `category.name` `Hardware`, `is_active` true, `deactivated_at` null, `created_at` = `updated_at`; header `Location: /api/products/11` |
| A3 | AC1 | `GET /api/products` | 200 | `total` 11; `items[3..6]` SKUs: `SRV-EDGE-02, SRV-R740-01, SRV-R750-01, STO-NAS-24T` |
| A4 | AC2 | `POST /api/products` `{"sku":"srv-r750-02","name":"X","category_id":1}` (lower case) | 422 | `detail[0].loc` `["body","sku"]`, `msg` "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups" (the API does not upper-case) |
| A5 | AC2 | `POST` `{"sku":"srv r740","name":"X","category_id":1}` | 422 | same `loc`/`msg` as A4 |
| A6 | AC2 | `POST` `{"sku":"AB","name":"X","category_id":1}` | 422 | same `loc`/`msg` as A4 |
| A7 | AC2 | `POST` `{"sku":"ABCDEFGHIJ-KLMNOPQRST","name":"X","category_id":1}` (21 chars) | 422 | same `loc`/`msg` as A4 |
| A8 | AC2 | `POST` `{"sku":"---","name":"X","category_id":1}` | 422 | same `loc`/`msg` as A4 |
| A9 | AC2 | `POST` `{"sku":"-ABC","name":"X","category_id":1}` | 422 | same `loc`/`msg` as A4 |
| A10 | AC2 | `POST` `{"sku":"ABC-","name":"X","category_id":1}` | 422 | same `loc`/`msg` as A4 |
| A11 | AC2 | `POST` `{"sku":"AB--1","name":"X","category_id":1}` | 422 | same `loc`/`msg` as A4 |
| A12 | AC2 | `POST` `{"sku":"ABC","name":"Three-char SKU","category_id":6}` | 201 | `sku` `ABC` |
| A13 | AC2 | `POST` `{"sku":"ABCDEFGHIJ-KLMNOPQRS","name":"Twenty-char SKU","category_id":6}` (20 chars) | 201 | `sku` `ABCDEFGHIJ-KLMNOPQRS` |
| A14 | AC2, AC3 | `POST` `{"sku":"SRV-R740-01","name":"Duplicate","category_id":1}` | 409 | `detail[0]` = `{"loc":["body","sku"],"msg":"SKU SRV-R740-01 already exists","type":"duplicate"}` (409, not 422: the format `SRV-R740-01` is valid) |
| A15 | AC3 | `POST` `{"sku":"UPS-3KVA-RM","name":"Duplicate of inactive","category_id":7}` | 409 | `msg` "SKU UPS-3KVA-RM already exists" |
| A16 | AC4 | `POST` `{"sku":"TST-NAME-01","name":"   ","category_id":1}` | 422 | `loc` `["body","name"]`, `msg` "Name is required" |
| A17 | AC4 | `POST` `{"sku":"TST-NAME-02","name":"<121 characters: 'ABCDEFGHIJ' x 12 + 'K'>","category_id":1}` | 422 | `loc` `["body","name"]`, `msg` "At most 120 characters" |
| A18 | AC4 | `POST` `{"sku":"TST-NAME-03","name":"<120 characters: 'ABCDEFGHIJ' x 12>","category_id":1}` | 201 | `name` length 120 |
| A19 | AC4 | `POST` `{"sku":"NET-RTR-01","name":"  Edge Router  ","category_id":3}` | 201 | `name` `"Edge Router"` |
| A20 | AC5 | `POST` `{"sku":"TST-CAT-01","name":"No category"}` | 422 | `loc` `["body","category_id"]` (field required) |
| A21 | AC5 | `POST` `{"sku":"TST-CAT-02","name":"Bad category","category_id":99}` | 422 | `loc` `["body","category_id"]`, `msg` "Unknown category" |
| A22 | AC6 | `POST` `{"sku":"CAB-CAT8-10","name":"Cat8 Patch Cable, 10-pack","category_id":6}` (no `is_active`) | 201 | `is_active` true |
| A23 | AC6 | `POST` `{"sku":"SRV-OLD-01","name":"Legacy Tower Server","category_id":1,"is_active":false}` | 201 | `is_active` false, `deactivated_at` = `created_at` |
| A24 | AC7 | `POST` `{"sku":"TST-XTRA-01","name":"Extra","category_id":1,"list_price":"10.00"}` | 422 | `loc` `["body","list_price"]`, extra field not permitted |
| A25 | AC2 | `POST` with body `{}` | 422 | 3 errors: `sku`, `name`, `category_id` |
| A26 | AC4 | `POST` `{"sku":"TST-CTRL-01","name":"a\u0000b","category_id":1}` (hidden control character; decision 6) | 422 | `loc` `["body","name"]`, `msg` "Name contains invalid characters" |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC1 | A2 | `SELECT id, sku, name, category_id, is_active, deactivated_at IS NULL, created_at = updated_at FROM products WHERE sku = 'SRV-R750-01';` | `11|SRV-R750-01|Rack Server R750, 2x Xeon Gold, 256 GB|1|1|1|1` |
| S2 | AC2 | A4–A11 | `SELECT COUNT(*) FROM products WHERE sku IN ('srv-r750-02', 'SRV-R750-02', 'srv r740', 'AB', 'ABCDEFGHIJ-KLMNOPQRST', '---', '-ABC', 'ABC-', 'AB--1');` | `0` (nothing written, and the lower-case SKU was not stored upper-cased either) |
| S3 | AC2 | A12, A13 | `SELECT sku, length(sku) FROM products WHERE sku IN ('ABC', 'ABCDEFGHIJ-KLMNOPQRS') ORDER BY sku;` | `ABC|3`, `ABCDEFGHIJ-KLMNOPQRS|20` |
| S4 | AC2 | all API steps | `SELECT COUNT(*) FROM products WHERE sku <> upper(sku) OR sku LIKE '-%' OR sku LIKE '%-' OR sku LIKE '%--%' OR length(sku) NOT BETWEEN 3 AND 20;` | `0` (every stored SKU obeys the rule) |
| S5 | AC3 | A14, A15 | `SELECT sku, COUNT(*) FROM products WHERE sku IN ('SRV-R740-01', 'UPS-3KVA-RM') GROUP BY sku ORDER BY sku;` | `SRV-R740-01|1`, `UPS-3KVA-RM|1` (no duplicates); `SELECT name FROM products WHERE sku='SRV-R740-01';` still `Rack Server R740, 2x Xeon Silver, 128 GB` |
| S6 | AC4 | A16–A19 | `SELECT sku, length(name), name FROM products WHERE sku LIKE 'TST-NAME-%' OR sku = 'NET-RTR-01' ORDER BY sku;` | `NET-RTR-01|11|Edge Router`, `TST-NAME-03|120|ABCDEFGHIJ…` (no `TST-NAME-01` / `-02`) |
| S7 | AC5 | A20, A21 | `SELECT COUNT(*) FROM products WHERE sku LIKE 'TST-CAT-%';` | `0` |
| S8 | AC5 | all | `SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL;` | `0` (no orphans) |
| S9 | AC6 | A22, A23 | `SELECT sku, is_active, deactivated_at = created_at FROM products WHERE sku IN ('CAB-CAT8-10', 'SRV-OLD-01') ORDER BY sku;` | `CAB-CAT8-10|1|` (NULL), `SRV-OLD-01|0|1` |
| S10 | AC7 | A24 | `SELECT COUNT(*) FROM products WHERE sku = 'TST-XTRA-01';` | `0` |
| S11 | AC1 | all API steps | `SELECT COUNT(*), COUNT(DISTINCT sku) FROM products;` | `17|17` (10 seed + A2, A12, A13, A18, A19, A22, A23) |
| S12 | AC10, AC12 | U9 | `SELECT sku, name, category_id, is_active FROM products WHERE sku = 'SRV-R750-01';` | `SRV-R750-01|Rack Server R750, 2x Xeon Gold, 256 GB|1|1` (typed in lower case, stored upper case) |
| S13 | AC8, AC9 | U5, U7 | `SELECT COUNT(*) FROM products;` | `10` (nothing written by invalid or duplicate submits) |
| S14 | AC10 | U10 | `SELECT COUNT(*) FROM products WHERE sku = 'TST-CANCEL-01';` | `0` |

### UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC8 | Open `http://localhost:5173/catalog`, click "+ New product" | URL `/catalog/new`; panel "New product" with SKU, Name, Category = "Hardware", Active switch on; focus in SKU |
| U2 | AC5 | Open the Category select | 7 options: Accessories, Hardware, Networking, Power, Services, Software, Storage |
| U3 | AC12 | Type `srv-r750-01` in SKU, then move the caret after `srv` with the arrow keys and type `x`, then delete it again | The field shows `SRV-R750-01` while typing (each letter appears in upper case); the `X` appears right after `SRV` (caret not moved to the end); no error on Tab |
| U4 | AC8, AC12 | Clear SKU, type `srv r740`, press Tab | Field shows `SRV R740`; under SKU: "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups", rose 2 px border |
| U5 | AC8 | Leave Name empty, click "Save" | Banner "2 fields need fixing"; Name shows "Name is required"; focus is on SKU; DevTools Network: no `POST /api/products` |
| U6 | AC12 | Replace SKU with `ab--1`, press Tab; then `-abc`, Tab; then paste `abc-` (Ctrl+V), Tab | Field shows `AB--1`, `-ABC`, `ABC-` (upper-cased, hyphens kept) and each time the format error |
| U7 | AC9 | SKU `SRV-R740-01`, Name `Duplicate`, Category Hardware, Save | Under SKU "SKU SRV-R740-01 already exists"; banner "1 field needs fixing"; focus on SKU; table unchanged (10 products) |
| U8 | AC4 | Type 121 characters in Name, press Tab | "At most 120 characters" |
| U9 | AC10, AC12 | SKU type `srv-r750-01`, Name `Rack Server R750, 2x Xeon Gold, 256 GB`, Category Hardware, Active on, Save. DevTools Network: inspect the request body | Request body `"sku":"SRV-R750-01"`; banner "Product SRV-R750-01 created"; form reset (empty SKU/Name, Hardware, Active on); row `SRV-R750-01` right after `SRV-R740-01` with "Active"; count "11 products"; stepper "11 products" |
| U10 | AC10 | Type SKU `TST-CANCEL-01`, click "Cancel" | Panel closes, URL `/catalog`, focus on "+ New product", no new row |
| U11 | AC6 | Click "+ New product", SKU `SRV-OLD-01`, Name `Legacy Tower Server`, switch Active off, Save | Banner "Product SRV-OLD-01 created"; new row with "Inactive" badge; count "12 products" |
| U12 | AC8 | Open `http://localhost:5173/catalog/new` directly, press Escape | Panel opens from the URL; Escape closes it |
| U13 | AC11 | Stop API, `uv run python -m app.seed --reset --empty`, start API, open `/catalog` | Empty state "No products yet" now has a "+ New product" button; clicking it opens the form. Re-seed with `--reset` afterwards. |
| U14 | AC8 | Open the screen in the browser and run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | axe 0 violations with the form open, with errors shown, in dark and light |
| U15 | AC8 | On `/catalog`, type `lic` in the search box and click "+ New product" straight away (within a quarter of a second) | The panel opens and **stays** open; the table is filtered to 2 rows; URL `/catalog/new?q=lic` |
| U16 | AC10 | With the panel open, change the search to `srv` and click "Cancel" straight away | The panel closes and **stays** closed; URL `/catalog?q=srv`. Clear the search afterwards |
| U17 | AC12 | Click "+ New product", type `SRV-R750` in SKU, select only the first `R`, type `r` | Still `SRV-R750`, and the caret sits right after that `R`, not at the end |
| U18 | AC10 | DevTools › Network › throttle to "3G" (or slower). Fill in a valid new product, click "Save", and try to type, press Escape and click "Cancel" while it saves | Nothing changes until the save finishes; exactly one `POST`; then the success banner. Turn throttling off |
| U19 | AC9 | DevTools › Network › "Offline". Fill in a valid product and click "Save" | A red banner says the API is not reachable; what you typed is kept; Save works again once you are back online |
| U20 | AC8 | Make the window about 800 px wide, then use the theme and density buttons with the panel open | The panel moves below the table; the page does not scroll sideways; readable in dark, light, compact and comfortable |

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Any price or currency on the product: prices live only in price books (Price books epic; see `docs/backlog/price-books-notes.md`).
- Product description, images, units of measure, tax codes.
- Category management (create/rename/deactivate categories): slice 007. Until 007 is built the form uses the 7 seeded categories; 007 then hides inactive categories from this form.
- Options/add-ons attached to a product.
- Bulk import (CSV).
- Trimming or removing spaces from the SKU (the UI only upper-cases; everything else is reported as an error).

## Decisions (by the human)
1. **SKU rule tightened:** `^(?=.{3,20}$)[A-Z0-9]+(?:-[A-Z0-9]+)*$`: letters/digits in hyphen-separated groups, 3–20 characters in total, no leading, trailing or repeated hyphens (`---`, `-ABC`, `ABC-`, `AB--1` rejected; `SRV-R740-01` accepted). (AC2)
2. **Auto-uppercase while typing** in the UI (client-side transform). The API still validates strictly and rejects lower case with `422`; it never transforms the SKU. Both are tested (AC2 / A4, AC12 / U3, U9). (AC12)
3. **Categories get their own story slice (007)** in this epic, built right after this slice. This slice keeps working with the 7 seeded categories.
4. **Accepted default: product names are not unique** (only SKUs are).
5. **Prices live only in price books (option B):** no price fields on the product; `list_price` stays an unknown field (`422`, AC7).
6. **Control characters in names are rejected** (added during the build, accepted at UAT on 2026-12-03): PostgreSQL cannot store NUL, so such a name would give a `500` there. Checked after "Name is required" and before the length. (AC4, UAT A26)

## Open questions
None.
