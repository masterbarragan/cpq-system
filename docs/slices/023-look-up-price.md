---
id: 023
type: story
epic: Price books
title: Look up the list price of a product in a price book on a date
status: spec-approved
jira: PLAY-101
jira_epic: PLAY-91
depends_on: [001, 002, 014, 015, 017]
---

> **Build order (Price books epic):** 014 (spike) → 015 → 016 → 017 → 018 → 019 → 020 → 021 → 022 → **023**. Last slice of the epic. It only needs 017's data (the seed already holds an inactive book, an inactive price, an inactive product and expired/upcoming books), so it can be built right after 017 if the Pricing epic needs it earlier; it is placed last so that QA can also combine it with 020 and 022.

## Why this slice belongs to the Price books epic (and not to Pricing)
The pricing engine's first "List" step needs one thing from price books: **the list price of product P in currency C from book B on date D, or the reason there is none**. Deciding that answer is a price-book rule (book active, inside its validity dates, product active, an active price for that currency); it involves no adjustment, no tier, no rounding and no `PriceBreakdown`. Specifying it here:
- gives the Pricing epic a stable, tested contract (a service function plus this endpoint) instead of re-deriving validity rules there;
- makes the validity dates and active flags of 015–022 visible and testable in one place;
- keeps the engine pure: the pricing service will call this lookup to load data, then pass the `list_price` to `backend/app/pricing/`.

It is a read-only lookup. It returns the stored value **unrounded** (4 decimals): the stored `Decimal` read through the `Money` type and serialised by spike 014's `MoneyOut` (always plain notation with 4 decimals); rounding stays the engine's single final step.

## User story
As a **pricing manager**, I want to check which list price a product would get from a price book in a currency on a given date, and why there is none when there isn't, so that I can verify a book before the pricing engine and quotes rely on it.

## Acceptance criteria
- **AC1 (found):** `GET /api/price-books/1/price-lookup?product_id=5&currency=USD&on=2026-12-17` → `200` with `found` true, `reason` null, `message` null, `price_book {id: 1, name: "Standard"}`, `product {id: 5, sku: "SRV-R740-01", name: …}`, `currency` `"USD"`, `on` `"2026-12-17"`, `price_id` 5, `list_price` `"1250.0000"`.
- **AC2 (exact, unrounded):** The value is the stored one with 4 decimals, never rounded: Standard `STO-NAS-24T` EUR → `"3150.4950"`; Standard `SVC-INST-DAY` JPY → `"150000.0000"`; QA display cases `NET-SW48-POE` JPY → `"1234.5000"`; QA display cases `SRV-R740-01` USD → `"99999999999999.9999"`.
- **AC3 (rules and reasons):** When there is no price, the answer is `200` with `found` false, `price_id` and `list_price` null, and the **first** failing rule in this order:

  | Order | Rule | `reason` | `message` (example) |
  |---|---|---|---|
  | 1 | book is active | `price_book_inactive` | "Price book Partner (retired) is inactive" |
  | 2 | `valid_from` ≤ `on` ≤ `valid_to` (inclusive; open end if null) | `outside_validity` | "Price book List 2025 is not valid on 2026-12-17 (valid 2025-01-01 to 2025-12-31)"; open-ended: "Price book List 2030 is not valid on 2029-12-31 (valid from 2030-01-01)" |
  | 3 | product is active | `product_inactive` | "Product SRV-EDGE-02 is inactive" |
  | 4 | an **active** price exists for the product and currency in this book | `no_price` | "No EUR price for SRV-R740-01 in price book Standard" |

  Examples with `on=2026-12-17`: Standard + SRV-R740-01 + EUR → `no_price` (its EUR price 11 is inactive); + GBP → `no_price` (none); Standard + SRV-EDGE-02 + EUR → `product_inactive` (although an active price exists); List 2025 + SRV-R740-01 + USD → `outside_validity`; Partner (retired) + SRV-R740-01 + USD → `price_book_inactive`; Partner (retired) + SRV-EDGE-02 + EUR → `price_book_inactive` (rule 1 wins); Distributor + SRV-R740-01 + USD → `no_price`.
- **AC4 (validity boundaries):** List 2025 (2025-01-01 to 2025-12-31) + SRV-R740-01 + USD: `on=2025-01-01` → found `"1199.0000"`; `on=2025-12-31` → found `"1199.0000"`; `on=2024-12-31` and `on=2026-01-01` → `outside_validity`. List 2030 (from 2030-01-01): `on=2029-12-31` → `outside_validity` "(valid from 2030-01-01)"; `on=2030-01-01` → found `"1299.0000"`. Standard `on=2025-12-31` → `outside_validity` "(valid from 2026-01-01)".
- **AC5 (default date):** Without `on`, the lookup uses today's UTC date and echoes it in `on`.
- **AC6 (bad input):** `currency` missing → `422`; not one of the 4 codes exactly (`usd`, `XYZ`) → `422` "Unsupported currency" (`loc ["query","currency"]`); `on` not a real `YYYY-MM-DD` date (`2026-02-30`, `17/12/2026`) → `422` "Enter a date as YYYY-MM-DD" (`loc ["query","on"]`); `product_id` missing or not an integer → `422`. Unknown book → `404 {"detail": "Price book 99 not found"}`; unknown product → `404 {"detail": "Product 999 not found"}`.
- **AC7 (read-only):** The lookup never writes: price books, prices and products are unchanged after any number of lookups. Only `GET` is allowed (`POST` → `405`).
- **AC8 (Check a price: panel):** On `/price-books/1`, the header button "Check a price" opens the side panel "Check a price" at `/price-books/1/check` with Product (select of all 10 products "SKU — Name", inactive ones suffixed " (inactive)"), Currency (4 currencies), Date (`YYYY-MM-DD` text field, prefilled with today's UTC date) and a primary button "Check".
- **AC9 (Check a price: found):** Choosing `SRV-R740-01`, `USD`, `2026-12-17` and pressing "Check" shows in the result area (`role="status"`): "List price" `1,250.00` `USD` and the line "From Standard on 2026-12-17". For `STO-NAS-24T`, `EUR` the result shows `3,150.50` `EUR` with a dotted underline and the tooltip "3,150.4950 EUR exact" (hover and focus).
- **AC10 (Check a price: not found):** A lookup without a price shows "No price" and the API `message` (e.g. on `/price-books/2/check`, `SRV-R740-01`, `USD`, `2026-12-17` → "Price book List 2025 is not valid on 2026-12-17 (valid 2025-01-01 to 2025-12-31)"). This is a normal result (not the red error banner). Input errors show under the field and send no request: empty Date → "Date is required" (client only), `2026-02-30` → "Enter a date as YYYY-MM-DD"; Product or Currency not chosen → "Product is required" / "Currency is required".
- **AC11 (accessibility):** axe 0 violations with the panel open, with a found and a not-found result, dark and light; the result is announced (`role="status"`); every control is keyboard operable.

## Pricing examples
The lookup returns stored values; rounding to minor units happens only in the Pricing epic's final line total. Display here follows 017.

| Case | Inputs (book, product, currency, on) | Expected breakdown | Net |
|---|---|---|---|
| Plain | Standard, SRV-R740-01, USD, 2026-12-17 | found, `list_price` `"1250.0000"` | API `1250.0000` USD; UI `1,250.00` USD |
| Hidden precision (rounding edge) | Standard, STO-NAS-24T, EUR, 2026-12-17 | found, `"3150.4950"` (not rounded by the lookup) | API `3150.4950` EUR; UI `3,150.50` EUR, tooltip `3,150.4950 EUR exact` |
| JPY half-up display | QA display cases, NET-SW48-POE, JPY, 2026-12-17 | found, `"1234.5000"` | API `1234.5000` JPY; UI `1,235` JPY, tooltip `1,234.5000 JPY exact` |
| Max precision | QA display cases, SRV-R740-01, USD, 2026-12-17 | found, `"99999999999999.9999"` | UI `100,000,000,000,000.00` USD, tooltip `99,999,999,999,999.9999 USD exact` |
| Last valid day | List 2025, SRV-R740-01, USD, 2025-12-31 | found, `"1199.0000"` | `1,199.00` USD |
| Day after | List 2025, SRV-R740-01, USD, 2026-01-01 | `outside_validity` | no price |
| Inactive price | Standard, SRV-R740-01, EUR, 2026-12-17 | `no_price` | no price |

## Data model changes
None. The lookup reads `price_books`, `price_book_entries`, `products`, `currencies`. The service function (e.g. `catalog`/`price_books` service `lookup_list_price(book_id, product_id, currency, on) -> LookupResult`) is the one the Pricing epic will call. It selects one row by book, product and currency (`=` only) and never filters, orders or aggregates `list_price` in SQL (`>`/`<`/`MAX`/`ORDER BY` are wrong on SQLite's text storage, spike 014 Q6); `LookupResult.list_price` is a `Decimal`.

## API contract

`GET /api/price-books/{id}/price-lookup?product_id=5&currency=USD&on=2026-12-17`

| Param | Type | Required | Rules |
|---|---|---|---|
| `product_id` | integer | yes | unknown → 404 |
| `currency` | string | yes | one of `EUR`, `GBP`, `JPY`, `USD`, exactly |
| `on` | string `YYYY-MM-DD` | no | default today (UTC) |

→ `200` found
```json
{ "found": true, "reason": null, "message": null,
  "price_book": { "id": 1, "name": "Standard" },
  "product": { "id": 5, "sku": "SRV-R740-01", "name": "Rack Server R740, 2x Xeon Silver, 128 GB" },
  "currency": "USD", "on": "2026-12-17",
  "price_id": 5, "list_price": "1250.0000" }
```
→ `200` not found
```json
{ "found": false, "reason": "outside_validity",
  "message": "Price book List 2025 is not valid on 2026-12-17 (valid 2025-01-01 to 2025-12-31)",
  "price_book": { "id": 2, "name": "List 2025" },
  "product": { "id": 5, "sku": "SRV-R740-01", "name": "Rack Server R740, 2x Xeon Silver, 128 GB" },
  "currency": "USD", "on": "2026-12-17",
  "price_id": null, "list_price": null }
```
`reason` ∈ `price_book_inactive`, `outside_validity`, `product_inactive`, `no_price` (AC3 order). `list_price` is a `MoneyOut` string (or null), never a JSON number.

| Case | Status | Body |
|---|---|---|
| unknown book | 404 | `{"detail":"Price book 99 not found"}` |
| unknown product | 404 | `{"detail":"Product 999 not found"}` |
| bad currency | 422 | `{"detail":[{"loc":["query","currency"],"msg":"Unsupported currency","type":"value_error"}]}` |
| bad date | 422 | `{"detail":[{"loc":["query","on"],"msg":"Enter a date as YYYY-MM-DD","type":"value_error"}]}` |
| missing / non-integer `product_id` | 422 | FastAPI default, `loc ["query","product_id"]` |
| `POST` | 405 | `{"detail":"Method Not Allowed"}` |

## UI
```
| ← Price books                                                       | Check a price                       |
| Standard (Active)  Valid 2026-01-01 → open-ended · Current          | Product *  [STO-NAS-24T — NAS A… ▾] |
|               [Check a price] [Edit details] [+ Add price]          | Currency * [EUR — Euro ▾]           |
| SKU ↑        | PRODUCT          |  LIST PRICE | CUR | STATUS         | Date *     [2026-12-17  ]           |
| ...                                                                 |                         [Check]     |
|                                                                     | ── Result ──────────────────────    |
|                                                                     | List price      3,150.50 EUR        |
|                                                                     |                 ┈┈┈┈┈┈┈┈            |
|                                                                     | From Standard on 2026-12-17         |
```
- "Check a price" secondary button (`data-testid="check-price"`) → `/price-books/:id/check`; panel `lookup-form`, H2 "Check a price". Product select from `GET /api/products` (all, SKU order; inactive with " (inactive)"), Currency from `GET /api/currencies`, Date `field-on` (same date field as 016). Primary "Check" (`lookup-submit`); "Close" secondary / Escape closes.
- Result area `lookup-result` (`role="status"`, always mounted): found → "List price" + `Money`/`PrecisionValue` (formatted by 017's string-only `frontend/src/lib/money.ts`, minor units from `GET /api/currencies`) + currency + "From {book} on {date}"; not found → "No price" (h3) + `message` text in `text` colour (it is information, not an error). 404 / network errors use the error banner (`error-banner`).
- The result is cleared when any input changes. Nothing is cached across books.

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
App: http://localhost:5173/price-books/1 · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. Base URL below: `L = /api/price-books/{id}/price-lookup`. All calls pass `on` explicitly except A16, so results don't depend on today's date. SQL uses spike 014's idiom: `SELECT list_price` returns the exact 4-decimal text (never `printf('%.4f', …)`); to check the storage type add `typeof(list_price)` (`text`), or on Postgres `pg_typeof(list_price)` (`numeric`), e.g. id 6 → `3150.4950|text` / `3150.4950 | numeric`.

Before the API block note `SELECT (SELECT MAX(updated_at) FROM price_books), (SELECT MAX(updated_at) FROM price_book_entries), (SELECT MAX(updated_at) FROM products);` (T0).

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `GET /api/price-books/1/price-lookup?product_id=5&currency=USD&on=2026-12-17` | 200 | `found` true, `reason` null, `price_book.name` `Standard`, `product.sku` `SRV-R740-01`, `currency` `USD`, `on` `2026-12-17`, `price_id` 5, `list_price` `"1250.0000"` |
| A2 | AC2 | `…/1/price-lookup?product_id=6&currency=EUR&on=2026-12-17` | 200 | `found` true, `price_id` 6, `list_price` `"3150.4950"` |
| A3 | AC2 | `…/1/price-lookup?product_id=8&currency=JPY&on=2026-12-17` | 200 | `"150000.0000"` |
| A4 | AC2 | `…/5/price-lookup?product_id=3&currency=JPY&on=2026-12-17` | 200 | `price_id` 14, `"1234.5000"` |
| A5 | AC2 | `…/5/price-lookup?product_id=5&currency=USD&on=2026-12-17` | 200 | `price_id` 15, `"99999999999999.9999"` |
| A6 | AC3 | `…/1/price-lookup?product_id=5&currency=EUR&on=2026-12-17` | 200 | `found` false, `reason` `no_price`, `message` "No EUR price for SRV-R740-01 in price book Standard", `price_id` null, `list_price` null |
| A7 | AC3 | `…/1/price-lookup?product_id=5&currency=GBP&on=2026-12-17` | 200 | `no_price`, "No GBP price for SRV-R740-01 in price book Standard" |
| A8 | AC3 | `…/1/price-lookup?product_id=4&currency=EUR&on=2026-12-17` | 200 | `product_inactive`, "Product SRV-EDGE-02 is inactive" |
| A9 | AC3 | `…/2/price-lookup?product_id=5&currency=USD&on=2026-12-17` | 200 | `outside_validity`, "Price book List 2025 is not valid on 2026-12-17 (valid 2025-01-01 to 2025-12-31)" |
| A10 | AC3 | `…/4/price-lookup?product_id=5&currency=USD&on=2026-12-17` | 200 | `price_book_inactive`, "Price book Partner (retired) is inactive" |
| A11 | AC3 | `…/4/price-lookup?product_id=4&currency=EUR&on=2026-12-17` | 200 | `price_book_inactive` (book rule first) |
| A12 | AC3 | `…/6/price-lookup?product_id=5&currency=USD&on=2026-12-17` | 200 | `no_price`, "No USD price for SRV-R740-01 in price book Distributor" |
| A13 | AC4 | `…/2/price-lookup?product_id=5&currency=USD&on=2025-01-01`; then `on=2025-12-31` | 200, 200 | both `found` true, `price_id` 18, `"1199.0000"` |
| A14 | AC4 | `…/2/price-lookup?product_id=5&currency=USD&on=2024-12-31`; then `on=2026-01-01` | 200, 200 | both `outside_validity`; messages "… not valid on 2024-12-31 (valid 2025-01-01 to 2025-12-31)" / "… on 2026-01-01 (…)" |
| A15 | AC4 | `…/3/price-lookup?product_id=5&currency=USD&on=2029-12-31`; then `on=2030-01-01`; then `…/1/price-lookup?product_id=5&currency=USD&on=2025-12-31` | 200 ×3 | "Price book List 2030 is not valid on 2029-12-31 (valid from 2030-01-01)"; found `"1299.0000"` (`price_id` 19); "Price book Standard is not valid on 2025-12-31 (valid from 2026-01-01)" |
| A16 | AC5 | `…/1/price-lookup?product_id=5&currency=USD` (no `on`) | 200 | `on` = today's UTC date; `found` true, `"1250.0000"` |
| A17 | AC6 | `…/1/price-lookup?product_id=5&currency=usd&on=2026-12-17`; then `currency=XYZ` | 422, 422 | `loc` `["query","currency"]`, "Unsupported currency" |
| A18 | AC6 | `…/1/price-lookup?product_id=5&on=2026-12-17` (no currency) | 422 | `loc` `["query","currency"]` |
| A19 | AC6 | `…/1/price-lookup?product_id=5&currency=USD&on=2026-02-30`; then `on=17/12/2026` | 422, 422 | `loc` `["query","on"]`, "Enter a date as YYYY-MM-DD" |
| A20 | AC6 | `…/1/price-lookup?currency=USD&on=2026-12-17`; then `product_id=abc` | 422, 422 | `loc` `["query","product_id"]` |
| A21 | AC6 | `…/1/price-lookup?product_id=999&currency=USD&on=2026-12-17` | 404 | `{"detail":"Product 999 not found"}` |
| A22 | AC6 | `GET /api/price-books/99/price-lookup?product_id=5&currency=USD&on=2026-12-17` | 404 | `{"detail":"Price book 99 not found"}` |
| A23 | AC7 | `POST /api/price-books/1/price-lookup?product_id=5&currency=USD` (curl `-X POST`) | 405 | `{"detail":"Method Not Allowed"}` |

### Backend / SQL
Read-only slice: these queries show the data behind each answer and prove nothing is written.

| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC1, AC2 | A1–A5 | `SELECT id, price_book_id, product_id, currency, list_price, is_active FROM price_book_entries WHERE id IN (5, 6, 8, 14, 15) ORDER BY id;` | `5|1|5|USD|1250.0000|1`, `6|1|6|EUR|3150.4950|1`, `8|1|8|JPY|150000.0000|1`, `14|5|3|JPY|1234.5000|1`, `15|5|5|USD|99999999999999.9999|1` (same values the API returned) |
| S2 | AC3 | A6, A7 | `SELECT currency, is_active FROM price_book_entries WHERE price_book_id = 1 AND product_id = 5 ORDER BY currency;` | `EUR|0`, `USD|1` (no GBP row; the EUR one is inactive) |
| S3 | AC3 | A8 | `SELECT p.is_active, e.is_active FROM products p JOIN price_book_entries e ON e.product_id = p.id WHERE p.id = 4 AND e.price_book_id = 1;` | `0|1` (active price, inactive product) |
| S4 | AC3, AC4 | A9–A15 | `SELECT id, name, valid_from, valid_to, is_active FROM price_books WHERE id IN (1, 2, 3, 4, 6) ORDER BY id;` | `1|Standard|2026-01-01||1`, `2|List 2025|2025-01-01|2025-12-31|1`, `3|List 2030|2030-01-01||1`, `4|Partner (retired)|2024-01-01||0`, `6|Distributor|2026-01-01||1` |
| S5 | AC3 | A12 | `SELECT COUNT(*) FROM price_book_entries WHERE price_book_id = 6;` | `0` |
| S6 | AC7 | all API and UI steps | `SELECT (SELECT MAX(updated_at) FROM price_books), (SELECT MAX(updated_at) FROM price_book_entries), (SELECT MAX(updated_at) FROM products);` and `SELECT (SELECT COUNT(*) FROM price_books), (SELECT COUNT(*) FROM price_book_entries), (SELECT COUNT(*) FROM products);` | same as T0; `6|20|10` |
| S7 | AC5, AC6 | A16–A22 | `SELECT date('now');` | the same date A16 returned in `on` (both UTC) |
| S8 | AC8–AC11 | U1–U9 | same as S6 | unchanged (the panel only reads) |

### UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC8 | Open `http://localhost:5173/price-books/1`, click "Check a price" | URL `/price-books/1/check`; panel "Check a price": Product (10 options, `SRV-EDGE-02 — … (inactive)` and `UPS-3KVA-RM — … (inactive)` marked), Currency (4), Date prefilled with today's UTC date, "Check" |
| U2 | AC9 | Product `SRV-R740-01 — …`, Currency `USD — US dollar`, Date `2026-12-17`, "Check" | Result: "List price" `1,250.00` `USD`; "From Standard on 2026-12-17" |
| U3 | AC9 | Product `STO-NAS-24T — …`, Currency `EUR — Euro`, "Check"; hover the value; then Tab to it | `3,150.50 EUR` with a dotted underline; tooltip "3,150.4950 EUR exact" on hover and on focus |
| U4 | AC10 | Product `SRV-R740-01 — …`, Currency `EUR — Euro`, "Check" | "No price" and "No EUR price for SRV-R740-01 in price book Standard" (normal text, no red banner) |
| U5 | AC10 | Product `SRV-EDGE-02 — … (inactive)`, Currency `EUR — Euro`, "Check" | "No price"; "Product SRV-EDGE-02 is inactive" |
| U6 | AC10 | Open `/price-books/2/check`; `SRV-R740-01`, `USD`, Date `2026-12-17`, "Check"; then Date `2025-12-31`, "Check" | First: "Price book List 2025 is not valid on 2026-12-17 (valid 2025-01-01 to 2025-12-31)"; then `1,199.00 USD`, "From List 2025 on 2025-12-31" |
| U7 | AC10 | Open `/price-books/4/check`; `SRV-R740-01`, `USD`, `2026-12-17`, "Check" | "Price book Partner (retired) is inactive" |
| U8 | AC10 | Clear Date, click "Check"; then type `2026-02-30`, press Tab | "Date is required" under Date; then "Enter a date as YYYY-MM-DD"; DevTools Network: no `price-lookup` request |
| U9 | AC9 | Open `/price-books/5/check`; `SRV-R740-01`, `USD`, `2026-12-17`, "Check" | `100,000,000,000,000.00 USD` with tooltip "99,999,999,999,999.9999 USD exact"; nothing truncated |
| U10 | AC11 | With a found and then a not-found result, run **axe DevTools** dark and light (automated: `vitest-axe`); use only the keyboard to fill and submit | 0 violations; result announced (`role="status"`); all controls reachable |

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Choosing a book automatically (by customer, channel, currency or date precedence): the caller names the book.
- Quantity, adjustments, volume tiers, rounding, the `PriceBreakdown` (Pricing epic).
- Currency conversion or fallback to another currency (never).
- Looking up several products at once; caching.

## Open questions
Proposed defaults in bold. Nothing is decided until Gate 1.
1. **Keep the lookup in this epic** (justified above) rather than in the Pricing epic. Default: **here**.
2. **"No price" is a `200` with `found: false` and a `reason` code** (the UI and the engine branch on `reason`), while unknown ids are `404` and bad input `422`. Alternative: `404`/`409` per reason. Default: **200 with reason**.
3. **Rule order** book inactive → outside validity → product inactive → no active price (only the first failing reason is returned). Default: **yes**.
4. **Date field prefilled with today's UTC date** in the panel. Default: **yes**.
5. **Inactive products are listed** in the panel's Product select (suffixed " (inactive)") so the reason can be checked. Default: **yes**.
