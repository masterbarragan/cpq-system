---
id: 018
type: story
epic: Price books
title: Add a price to a price book
status: committed
approved_on: 2026-12-26
jira: PLAY-96
jira_epic: PLAY-91
depends_on: [001, 002, 014, 015, 017]
---

> **Build order (Price books epic):** 014 (spike) → 015 → 016 → 017 → **018** → 019 → 020 → 021 → 022 → 023. The decimal input rules are implemented once here (one shared validator, backend and client) and reused by 019.

## User story
As a **pricing manager**, I want to add a product's list price in a given currency to a price book, entered as an exact decimal, so that the book holds the prices we will charge, without any rounding or float errors.

## Acceptance criteria
- **AC1 (add):** Given the seeded DB, When I `POST /api/price-books/1/prices {"product_id": 5, "currency": "GBP", "list_price": "1050.5"}`, Then I get `201` with `id` 21, `price_book_id` 1, product `SRV-R740-01`, `currency` `"GBP"`, `list_price` `"1050.5000"`, `is_active` true, `deactivated_at` null, header `Location: /api/price-books/1/prices/21`. `GET /api/price-books/1/prices` now has `total: 12` with the SRV-R740-01 rows in the order EUR, GBP, USD; Standard's `price_count` is 12.
- **AC2 (read one):** `GET /api/price-books/1/prices/21` → `200` (same shape as a list item). A price id that doesn't exist or belongs to another book → `404 {"detail": "Price 99 not found in price book 1"}` (resp. `"Price 21 not found in price book 2"`).
- **AC3 (price input rules, checked in this order, `loc ["body","list_price"]`):**

  | Input `list_price` | Result |
  |---|---|
  | missing, `null` or `""` | 422 "Price is required" |
  | JSON number `1249.99` | 422 "Price must be a string, e.g. \"1249.99\"" |
  | `"-5.00"` | 422 "Price cannot be negative" |
  | `"1,249.99"`, `"abc"`, `"1e3"`, `".5"`, `"5."`, `"+5"`, `"  12.50 "`, `"NaN"`, `"Infinity"`, `"١٢٣"` (non-ASCII digits; only `0`–`9` are digits) | 422 "Enter a number, e.g. 1249.99" |
  | `"12.34567"`, `"1299.99500"` | 422 "At most 4 decimal places" |
  | `"100000000000000"` (15 digits before the point) | 422 "At most 14 digits before the decimal point" |
  | `"99999999999999.9999"` | 201, stored and returned `"99999999999999.9999"` |
  | `"0"` | 201, `"0.0000"` (zero allowed; see Open questions) |
  | `"-0"`, `"-0.00"` | 201, `"0.0000"` (negative zero is accepted as zero, never stored as `-0.0000`) |
  | `"12.3456"` | 201, `"12.3456"` |
  | `"007.50"`, `"01299.995"`, `"00000000000000001"` | 201, `"7.5000"`, `"1299.9950"`, `"1.0000"` (leading zeros are accepted and dropped; they don't count toward the 14 digits) |

  The value is never rounded or trimmed by the API; it is stored and returned with exactly 4 decimals. "Price cannot be negative" applies to a negative value other than zero.
- **AC4 (currency):** `currency` missing → `422` (field required); not one of the 4 seeded codes, exactly as written (`"XYZ"`, `"usd"`, `"US"`, `""`) → `422` "Unsupported currency" on `loc ["body","currency"]`. No conversion ever.
- **AC5 (product):** `product_id` missing → `422` (field required); unknown (`999`) → `422` "Unknown product"; inactive (`4`, `SRV-EDGE-02`) → `422` "Product is inactive", both on `loc ["body","product_id"]`. Existing prices of inactive products stay as they are (017).
- **AC6 (one price per product and currency per book):** In book 1, product 5 already has an active USD price: `{"product_id": 5, "currency": "USD", "list_price": "1.00"}` → `409` `"SRV-R740-01 already has a price in USD in this price book"`; it has an **inactive** EUR price (id 11): `{"product_id": 5, "currency": "EUR", …}` → `409` `"SRV-R740-01 already has an inactive price in EUR in this price book. Reactivate it instead."` Both in the `detail[]` shape on `loc ["body","product_id"]`, `type` `"duplicate"`. The same product and currency in **another** book is fine (book 6, product 5, USD → `201`).
- **AC7 (book):** Unknown book (`POST /api/price-books/99/prices`) → `404 {"detail": "Price book 99 not found"}`. Inactive, expired and upcoming books accept new prices: book 4 (Partner (retired), inactive) and book 2 (List 2025, expired) → `201` (see Open questions).
- **AC8 (strict body):** Unknown fields (`is_active`, `price_book_id`, `id`) → `422`. Body `{}` → 3 errors: `product_id`, `currency`, `list_price`. Validation errors are reported together; the duplicate check (409) runs only when the body is valid.
- **AC9 (form opens):** On `/price-books/1`, "+ Add price" opens a side panel "Add price" at `/price-books/1/prices/new` with: Product (select of the 8 **active** products labelled "SKU — Name", sorted by SKU; no `SRV-EDGE-02`, no `UPS-3KVA-RM`), Currency (select of the 4 currencies labelled "USD — US dollar", sorted by code), List price (DM Mono, right-aligned, `inputMode="decimal"`, hint "Up to 4 decimals, e.g. 1249.99", the selected currency code shown after the field). All empty, focus on Product.
- **AC10 (client validation):** The List price field uses the AC3 rules and messages, as a string check (never `parseFloat`); the UI trims surrounding spaces before checking and sending. Empty field → "Price is required". Product or Currency not chosen → "Product is required" / "Currency is required" (client only; the API answers Pydantic's "field required"). Errors show after blur. Pressing "Save" with everything empty → no request, banner "3 fields need fixing", focus on Product.
- **AC11 (server errors in the form):** Saving SRV-R740-01 + USD shows "SRV-R740-01 already has a price in USD in this price book" under Product, the banner "1 field needs fixing" and focus on Product; any 422 is mapped to its field the same way.
- **AC12 (success):** Saving SRV-R740-01, GBP, `1050.5` shows the banner "Price for SRV-R740-01 in GBP added" (`role="status"`), resets the form, and the table shows the new row `1,050.50 GBP` "Active" between the SRV-R740-01 EUR and USD rows; the count reads "12 prices" and the list's PRICES column for Standard 12. "Cancel"/Escape closes the panel without saving and puts focus on "+ Add price".
- **AC13 (empty-state CTA and rounding display of a new price):** On `/price-books/6` (Distributor, empty), the empty state shows a primary "+ Add price". Adding CAB-CAT6A-50, USD, `0.005` shows the row `0.01 USD` with a dotted underline and the tooltip "0.0050 USD exact" (the stored value is `0.0050`, display rounds half-up).
- **AC14 (accessibility):** axe reports 0 violations with the panel open and with errors shown, in dark and light; selects are RAC `Select` (keyboard: Enter/Space opens, arrows move, typing jumps).

## Pricing examples
No pricing step runs; these are stored values and their display (017 rules).

| Case | Inputs (`list_price`, currency) | Expected breakdown | Net (shown in the table) |
|---|---|---|---|
| Trailing zero padding | `"1050.5"` GBP | stored `1050.5000`, no marker | `1,050.50` GBP |
| Half-up display edge | `"0.005"` USD | stored `0.0050`, marker, tooltip `0.0050 USD exact` | `0.01` USD |
| Max precision | `"99999999999999.9999"` USD | stored exactly, marker, tooltip `99,999,999,999,999.9999 USD exact` | `100,000,000,000,000.00` USD |
| Zero | `"0"` USD | stored `0.0000`, no marker | `0.00` USD |
| 4 decimals kept | `"12.3456"` USD | stored `12.3456`, marker, tooltip `12.3456 USD exact` | `12.35` USD |
| Leading zeros | `"007.50"` EUR | stored `7.5000`, no marker | `7.50` EUR |
| Negative zero | `"-0.00"` USD | stored `0.0000` (not `-0.0000`), no marker | `0.00` USD |
| Leading zeros, 4 decimals | `"01299.995"` USD | stored `1299.9950`, marker, tooltip `1,299.9950 USD exact` | `1,300.00` USD |

## Data model changes
None (tables from 017). `created_at` = `updated_at` = now (UTC). Uniqueness via `ux_price_book_entries_book_product_currency` (checked by the service first; a race is translated to the same `409`).

## API contract

`POST /api/price-books/{book_id}/prices`
```json
{ "product_id": 5, "currency": "GBP", "list_price": "1050.5" }
```
→ `201`, header `Location: /api/price-books/1/prices/21`
```json
{ "id": 21, "price_book_id": 1,
  "product": { "id": 5, "sku": "SRV-R740-01", "name": "Rack Server R740, 2x Xeon Silver, 128 GB", "is_active": true },
  "currency": "GBP", "list_price": "1050.5000", "is_active": true,
  "created_at": "2026-12-17T10:00:00Z", "updated_at": "2026-12-17T10:00:00Z", "deactivated_at": null }
```
`GET /api/price-books/{book_id}/prices/{price_id}` → `200` same shape, or `404 {"detail": "Price 99 not found in price book 1"}`; unknown book → `404 {"detail": "Price book 99 not found"}`.

| Case | Status | Body |
|---|---|---|
| price rules (AC3) | 422 | `{"detail":[{"loc":["body","list_price"],"msg":"At most 4 decimal places","type":"value_error"}]}` |
| currency | 422 | `{"detail":[{"loc":["body","currency"],"msg":"Unsupported currency","type":"value_error"}]}` |
| product | 422 | `{"detail":[{"loc":["body","product_id"],"msg":"Product is inactive","type":"value_error"}]}` / "Unknown product" |
| duplicate | 409 | `{"detail":[{"loc":["body","product_id"],"msg":"SRV-R740-01 already has a price in USD in this price book","type":"duplicate"}]}` |
| unknown book | 404 | `{"detail":"Price book 99 not found"}` |

- `extra="forbid"`. `list_price` uses spike 014's types from `backend/app/schemas_money.py`: `PriceIn` in the request (a `BeforeValidator` `parse_price`: string only, the AC3 order and messages, regex with `[0-9]` never `\d`, quantised to 4 decimals without rounding because more than 4 decimals is rejected, never `-0`) and `MoneyOut` in every response. Errors are raised as `PydanticCustomError("value_error", "<message>")`, so `type` is `"value_error"` and `msg` is the message exactly, with no "Value error, " prefix; the item keys are `loc`, `msg`, `type` (the app's 422 handler leaves out `input`). The same validator is used by 019.
- A **missing** `list_price` key is answered by a `mode="before"` model validator on the request base that inserts `None`, so the answer is "Price is required" (otherwise Pydantic returns "Field required", type `missing`).
- OpenAPI / Swagger: `WithJsonSchema` pins the request field to `{"type": "string", "pattern": "^[0-9]{1,14}(\\.[0-9]{1,4})?$", "examples": ["1249.99"]}` (without it Swagger offers a number); the response field is `{"type": "string"}`. `list_price` stays in `required`.
- Services and tests pass `Decimal` to the ORM, never `str`/`float`; the service validates through the schema first (the `Money` type's own errors are developer errors, not user errors). The DB CHECK `ck_price_book_entries_list_price_nonneg` (017) is the last safety net behind the API's "Price cannot be negative".
- Messages are part of the contract and shared by backend and UI.

## UI
```
| ← Price books                                                       | Add price                      |
| Standard (Active)  Valid 2026-01-01 → open-ended · Current  [+ Add price] | ┌ 1 field needs fixing ┐ |
| SKU ↑        | PRODUCT                   |   LIST PRICE | CUR | STATUS  | Product *  [SRV-R740-01 — R… ▾] |
| ...                                                                   | SRV-R740-01 already has a price |
|                                                                       | in USD in this price book       |
|                                                                       | Currency * [USD — US dollar ▾]  |
|                                                                       | List price * [     1.00 ] USD  |
|                                                                       | Up to 4 decimals, e.g. 1249.99  |
|                                                                       |         [Cancel] [Save]         |
```
- "+ Add price" primary toolbar button (`data-testid="add-price"`) in the detail header, and `data-testid="empty-add-price"` in the empty state. Panel `price-form`, H2 "Add price", route `/price-books/:id/prices/new`, shared `FormPanel`.
- Product: RAC `Select` (`field-product`) from `GET /api/products?status=active` (slice 003), option label "SKU — Name". Currency: RAC `Select` (`field-currency`) from `GET /api/currencies`. List price: `field-list-price`, string state, client rules = AC3 (shared `priceRules.ts`: regex with `[0-9]`, never `\d`; `"-0"` / `"-0.00"` and leading zeros pass and are sent as typed, the API normalises them), trims before validating and sending. Table values are formatted by 017's `frontend/src/lib/money.ts`.
- Banner texts: "Price for {SKU} in {currency} added". The list price is never echoed formatted in a banner.
- On success: invalidate the book's prices, the book and the list (for `price_count`).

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
App: http://localhost:5173/price-books/1 · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. Run the API block in order (ids depend on it); re-seed with `--reset` before the UI block. Most input-rule calls use the empty book 6 (Distributor) with product 1 (`CAB-CAT6A-50`) and `USD`: `POST /api/price-books/6/prices {"product_id":1,"currency":"USD","list_price":<value>}`. SQL uses spike 014's idiom: `SELECT list_price` (with `typeof(list_price)` where shown) returns the exact 4-decimal text; never `printf('%.4f', …)`. On Postgres use `pg_typeof` (`numeric`) instead of `typeof` (`text`).

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `POST /api/price-books/1/prices` `{"product_id":5,"currency":"GBP","list_price":"1050.5"}` | 201 | `id` 21, `product.sku` `SRV-R740-01`, `currency` `GBP`, `list_price` `"1050.5000"`, `is_active` true; `Location: /api/price-books/1/prices/21` |
| A2 | AC2 | `GET /api/price-books/1/prices/21` | 200 | same as A1 |
| A3 | AC1 | `GET /api/price-books/1/prices` and `GET /api/price-books/1` | 200 / 200 | `total` 12; `items[4..6]` = SRV-R740-01 `EUR`, `GBP`, `USD`; `price_count` 12 |
| A4 | AC2 | `GET /api/price-books/1/prices/99` | 404 | `{"detail":"Price 99 not found in price book 1"}` |
| A5 | AC2 | `GET /api/price-books/2/prices/21` | 404 | `{"detail":"Price 21 not found in price book 2"}` |
| A6 | AC3 | book 6, body without `list_price`: `{"product_id":1,"currency":"USD"}` | 422 | `loc` `["body","list_price"]`, "Price is required" |
| A7 | AC3 | book 6, `"list_price":""` | 422 | "Price is required" |
| A8 | AC3 | book 6, `"list_price":1249.99` (JSON number) | 422 | `Price must be a string, e.g. "1249.99"` |
| A9 | AC3 | book 6, `"list_price":"-5.00"` | 422 | "Price cannot be negative" |
| A10 | AC3 | book 6, `"list_price":"1,249.99"`; then `"abc"`, `"1e3"`, `".5"`, `"5."`, `"+5"`, `"  12.50 "` (7 calls) | 422 ×7 | each "Enter a number, e.g. 1249.99" |
| A11 | AC3 | book 6, `"list_price":"12.34567"` | 422 | "At most 4 decimal places" |
| A12 | AC3 | book 6, `"list_price":"100000000000000"` | 422 | "At most 14 digits before the decimal point" |
| A13 | AC3 | book 6, `"list_price":"99999999999999.9999"` | 201 | `id` 22, `list_price` `"99999999999999.9999"` |
| A14 | AC3 | `POST /api/price-books/6/prices` `{"product_id":2,"currency":"USD","list_price":"0"}` | 201 | `id` 23, `"0.0000"` |
| A15 | AC3 | `POST /api/price-books/6/prices` `{"product_id":3,"currency":"USD","list_price":"12.3456"}` | 201 | `id` 24, `"12.3456"` |
| A16 | AC3 | `POST /api/price-books/6/prices` `{"product_id":6,"currency":"EUR","list_price":"007.50"}` | 201 | `id` 25, `"7.5000"` |
| A17 | AC4 | `POST /api/price-books/6/prices` `{"product_id":7,"currency":"XYZ","list_price":"1.00"}`; then `"usd"`, `"US"`, `""` | 422 ×4 | `loc` `["body","currency"]`, "Unsupported currency" |
| A18 | AC4 | `POST /api/price-books/6/prices` `{"product_id":7,"list_price":"1.00"}` | 422 | `loc` `["body","currency"]` (field required) |
| A19 | AC5 | `POST /api/price-books/6/prices` `{"product_id":999,"currency":"USD","list_price":"1.00"}` | 422 | `loc` `["body","product_id"]`, "Unknown product" |
| A20 | AC5 | `POST /api/price-books/6/prices` `{"product_id":4,"currency":"EUR","list_price":"745.25"}` | 422 | "Product is inactive" |
| A21 | AC5 | `POST /api/price-books/6/prices` `{"currency":"USD","list_price":"1.00"}` | 422 | `loc` `["body","product_id"]` (field required) |
| A22 | AC6 | `POST /api/price-books/1/prices` `{"product_id":5,"currency":"USD","list_price":"1.00"}` | 409 | `detail[0]` = `{"loc":["body","product_id"],"msg":"SRV-R740-01 already has a price in USD in this price book","type":"duplicate"}` |
| A23 | AC6 | `POST /api/price-books/1/prices` `{"product_id":5,"currency":"EUR","list_price":"1.00"}` | 409 | `msg` "SRV-R740-01 already has an inactive price in EUR in this price book. Reactivate it instead." |
| A24 | AC6 | `POST /api/price-books/6/prices` `{"product_id":5,"currency":"USD","list_price":"1250.00"}` | 201 | `id` 26 (same product + currency as Standard, other book) |
| A25 | AC7 | `POST /api/price-books/99/prices` `{"product_id":7,"currency":"USD","list_price":"1.00"}` | 404 | `{"detail":"Price book 99 not found"}` |
| A26 | AC7 | `POST /api/price-books/4/prices` `{"product_id":7,"currency":"USD","list_price":"450.00"}` (inactive book) | 201 | `id` 27, `price_book_id` 4 |
| A27 | AC7 | `POST /api/price-books/2/prices` `{"product_id":9,"currency":"USD","list_price":"1790.00"}` (expired book) | 201 | `id` 28, `price_book_id` 2 |
| A28 | AC8 | `POST /api/price-books/6/prices` `{"product_id":7,"currency":"USD","list_price":"1.00","is_active":false}` | 422 | `loc` `["body","is_active"]` (extra field) |
| A29 | AC8 | `POST /api/price-books/6/prices` `{}` | 422 | 3 errors: `product_id`, `currency`, `list_price` |
| A30 | AC8 | `POST /api/price-books/1/prices` `{"product_id":5,"currency":"USD","list_price":"abc"}` (duplicate **and** invalid) | 422 | only the `list_price` error (validation before the duplicate check) |
| A31 | AC3 | `POST /api/price-books/6/prices` `{"product_id":7,"currency":"USD","list_price":"NaN"}`; then `"Infinity"`, `"١٢٣"` (Arabic-Indic digits) (3 calls) | 422 ×3 | each `detail[0]` = `{"type":"value_error","loc":["body","list_price"],"msg":"Enter a number, e.g. 1249.99",…}` (no "Value error, " prefix) |
| A32 | AC3 | `POST /api/price-books/6/prices` `{"product_id":7,"currency":"USD","list_price":"1299.99500"}` | 422 | "At most 4 decimal places" |
| A33 | AC3 | `POST /api/price-books/6/prices` `{"product_id":7,"currency":"USD","list_price":"-0"}` | 201 | `id` 29, `list_price` `"0.0000"` |
| A34 | AC3 | `POST /api/price-books/6/prices` `{"product_id":8,"currency":"JPY","list_price":"-0.00"}` | 201 | `id` 30, `list_price` `"0.0000"` |
| A35 | AC3 | `POST /api/price-books/6/prices` `{"product_id":9,"currency":"USD","list_price":"01299.995"}` | 201 | `id` 31, `list_price` `"1299.9950"` |
| A36 | AC3 | `POST /api/price-books/6/prices` `{"product_id":1,"currency":"EUR","list_price":"00000000000000001"}` (17 characters, 1 significant digit) | 201 | `id` 32, `list_price` `"1.0000"` |
| A37 | AC3 | Open http://localhost:8000/docs › `POST /api/price-books/{book_id}/prices` › Schema (or `GET /openapi.json`, request schema of the body) | 200 | `list_price`: `type` `string`, `pattern` `^[0-9]{1,14}(\.[0-9]{1,4})?$`, example `"1249.99"`; it is listed in `required`; "Try it out" pre-fills `"list_price": "1249.99"` (a string, not a number) |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC1 | A1 | `SELECT id, price_book_id, product_id, currency, list_price, is_active, deactivated_at IS NULL, created_at = updated_at FROM price_book_entries WHERE id = 21;` | `21|1|5|GBP|1050.5000|1|1|1` |
| S2 | AC3 | A13–A16 | `SELECT id, product_id, currency, list_price FROM price_book_entries WHERE id BETWEEN 22 AND 25 ORDER BY id;` | `22|1|USD|99999999999999.9999`, `23|2|USD|0.0000`, `24|3|USD|12.3456`, `25|6|EUR|7.5000` |
| S3 | AC3, AC4, AC5 | A6–A21 | `SELECT COUNT(*) FROM price_book_entries WHERE price_book_id = 6;` | `4` (only A13–A16 were written) |
| S4 | AC6 | A22, A23 | `SELECT id, currency, list_price, is_active FROM price_book_entries WHERE price_book_id = 1 AND product_id = 5 ORDER BY currency;` | `11|EUR|1150.0000|0`, `21|GBP|1050.5000|1`, `5|USD|1250.0000|1` (the 409s wrote and changed nothing) |
| S5 | AC6, AC7 | A24–A27 | `SELECT id, price_book_id, product_id, currency, list_price FROM price_book_entries WHERE id BETWEEN 26 AND 28 ORDER BY id;` | `26|6|5|USD|1250.0000`, `27|4|7|USD|450.0000`, `28|2|9|USD|1790.0000` |
| S6 | AC1–AC8 | all API steps | `SELECT price_book_id, product_id, currency, COUNT(*) FROM price_book_entries GROUP BY 1, 2, 3 HAVING COUNT(*) > 1;` and `SELECT COUNT(*) FROM price_book_entries e LEFT JOIN currencies c ON c.code = e.currency LEFT JOIN products p ON p.id = e.product_id LEFT JOIN price_books b ON b.id = e.price_book_id WHERE c.code IS NULL OR p.id IS NULL OR b.id IS NULL;` | no rows and `0` |
| S7 | AC5 | all API steps | `SELECT COUNT(*) FROM price_book_entries e JOIN products p ON p.id = e.product_id WHERE p.is_active = 0 AND e.id > 20;` | `0` (no new price for an inactive product) |
| S8 | AC1–AC8 | all API steps | `SELECT COUNT(*) FROM price_book_entries;` and `SELECT COUNT(*) FROM price_book_entries WHERE id > 20 AND (is_active = 0 OR deactivated_at IS NOT NULL);` | `32` (`28` after A30, plus A33–A36) and `0` |
| S9 | AC12 | U8 | `SELECT id, product_id, currency, list_price, is_active FROM price_book_entries WHERE price_book_id = 1 AND currency = 'GBP' AND product_id = 5;` | `21|5|GBP|1050.5000|1` |
| S10 | AC10, AC11 | U3–U7 | `SELECT COUNT(*) FROM price_book_entries;` | `20` (client-blocked and 409 submits wrote nothing) |
| S11 | AC13 | U10 | `SELECT list_price FROM price_book_entries WHERE price_book_id = 6 AND product_id = 1 AND currency = 'USD';` | `0.0050` (display rounding did not change the stored value) |
| S12 | AC9, AC14 | U1, U2, U13 | `SELECT COUNT(*) FROM price_book_entries;` | unchanged by opening the form and the selects |
| S13 | AC3 | A33–A36 | `SELECT id, product_id, currency, list_price, typeof(list_price) FROM price_book_entries WHERE id BETWEEN 29 AND 32 ORDER BY id;` | `29|7|USD|0.0000|text`, `30|8|JPY|0.0000|text`, `31|9|USD|1299.9950|text`, `32|1|EUR|1.0000|text` |
| S14 | AC3 | all API steps | `SELECT COUNT(*) FROM price_book_entries WHERE list_price LIKE '-%' OR (list_price LIKE '0_%' AND list_price NOT LIKE '0.%');` | `0` (no negative zero, no leading zeros stored) |
| S15 | AC3 | A31, A32 | `SELECT COUNT(*) FROM price_book_entries WHERE price_book_id = 6 AND product_id = 7;` (run before A31 and after A32) | `0` both times (the 422s wrote nothing) |
| S16 | AC10 | U15–U17 | `SELECT p.sku, e.currency, e.list_price, typeof(e.list_price) FROM price_book_entries e JOIN products p ON p.id = e.product_id WHERE e.price_book_id = 6 AND p.sku IN ('SUP-PRM-1Y', 'SW-ERP-ENT') AND e.currency IN ('USD', 'GBP') ORDER BY p.sku;` | `SUP-PRM-1Y|USD|0.0000|text`, `SW-ERP-ENT|GBP|1.0000|text`; and nothing was written by U16 |

### UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC9 | Open `http://localhost:5173/price-books/1`, click "+ Add price" | URL `/price-books/1/prices/new`; panel "Add price" with Product, Currency, List price (hint "Up to 4 decimals, e.g. 1249.99"); focus on Product |
| U2 | AC9 | Open the Product select, then the Currency select | Product: 8 options `CAB-CAT6A-50 — Cat6A Patch Cable, 50-pack`, `LIC-VPN-100 — …`, `NET-SW48-POE — …`, `SRV-R740-01 — …`, `STO-NAS-24T — …`, `SUP-PRM-1Y — …`, `SVC-INST-DAY — …`, `SW-ERP-ENT — …` (no SRV-EDGE-02, no UPS-3KVA-RM). Currency: `EUR — Euro`, `GBP — Pound sterling`, `JPY — Japanese yen`, `USD — US dollar` |
| U3 | AC10 | Click "Save" with everything empty | Banner "3 fields need fixing"; messages under all three fields; focus on Product; DevTools Network: no `POST` |
| U4 | AC10 | In List price type `1,249.99`, Tab; then `12.34567`, Tab; then `-5`, Tab; then clear it, Tab | "Enter a number, e.g. 1249.99"; "At most 4 decimal places"; "Price cannot be negative"; "Price is required" |
| U5 | AC10 | Type `100000000000000`, Tab | "At most 14 digits before the decimal point" |
| U6 | AC9 | Choose Currency "GBP — Pound sterling" | "GBP" appears after the List price field |
| U7 | AC11 | Product `SRV-R740-01 — …`, Currency `USD — US dollar`, List price `1.00`, Save | Under Product "SRV-R740-01 already has a price in USD in this price book"; banner "1 field needs fixing"; focus on Product; still "11 prices" |
| U8 | AC12 | Change Currency to `GBP — Pound sterling`, List price `1050.5`, Save | Banner "Price for SRV-R740-01 in GBP added"; form reset; new row `SRV-R740-01 | … | 1,050.50 | GBP | Active` between the EUR and USD rows of SRV-R740-01; "12 prices" |
| U9 | AC12 | Type List price `9`, click "Cancel"; then click "← Price books" | Panel closes, focus on "+ Add price", nothing added; list shows Standard PRICES 12 |
| U10 | AC13 | Open `/price-books/6`, click the "+ Add price" in the empty state; `CAB-CAT6A-50`, `USD`, `0.005`, Save | Banner "Price for CAB-CAT6A-50 in USD added"; row `0.01 USD` with a dotted underline; hover or focus: "0.0050 USD exact"; the count reads "1 price" |
| U11 | AC10 | On `/price-books/6` add `LIC-VPN-100`, `EUR`, typed as `  12.50 ` (spaces around) | Saved as `12.50 EUR` (the UI trimmed the spaces); DevTools: request body `"list_price":"12.50"` |
| U12 | AC12 | DevTools › Network › "3G": add `SUP-PRM-1Y`, `EUR`, `450`, Save, try Escape while it saves | Exactly one `POST`; then the success banner. Turn throttling off |
| U13 | AC14 | Open the panel, show errors (U3), run **axe DevTools** in dark and light (automated: `vitest-axe`) | 0 violations |
| U14 | AC9 | Keyboard only: Tab to "+ Add price", Enter; in Product press Enter, arrow down to `NET-SW48-POE`, Enter | Selection works by keyboard; the selected option is shown in the trigger |
| U15 | AC10, AC3 | On `/price-books/6`, "+ Add price": `SUP-PRM-1Y`, `USD — US dollar`, List price `-0.00`, Tab, Save | No error under List price; banner "Price for SUP-PRM-1Y in USD added"; DevTools: request body `"list_price":"-0.00"`, response `"list_price":"0.0000"`; new row `0.00 USD`, no dotted underline |
| U16 | AC10 | In the Add price panel type List price `١٢٣` (paste it), Tab; then `NaN`, Tab; then `Infinity`, Tab; then `1299.99500`, Tab | "Enter a number, e.g. 1249.99" three times; then "At most 4 decimal places"; DevTools Network: no `POST` |
| U17 | AC10, AC3 | `SW-ERP-ENT`, `GBP — Pound sterling`, List price `00000000000000001`, Save | No error; banner "Price for SW-ERP-ENT in GBP added"; new row `1.00 GBP`, no dotted underline |
| U18 | AC11 | Repeat U7 (`SRV-R740-01`, `USD — US dollar`, `1.00`, Save), then change only Currency to `JPY — Japanese yen`; don't save | After Save: the "already has a price in USD" error and the banner. After changing Currency: both are gone, because the error is about USD. Cancel |
| U19 | AC9 | On `/price-books/1` with the panel open, look at `SRV-EDGE-02` and `UPS-3KVA-RM` in the table | Each still shows the start of its product name, with "· inactive product" below it |

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Changing a price (019); deactivating/reactivating a price (020).
- Bulk add, CSV import, copying prices from another book, "add this product in every currency".
- Prices for options/add-ons; volume tiers or quantity breaks (Pricing epic).
- Searchable product picker (see Open questions).

## Open questions
Proposed defaults in bold. Nothing is decided until Gate 1.
1. **Inactive, expired and upcoming books accept new prices** (so a book can be prepared before it is activated or starts), like inactive products stay editable in 005. Alternative: inactive books are read-only. Default: **accept**.
2. **No new price for an inactive product**; its existing prices stay. Default: **yes**.
3. **One price per product and currency per book, counting inactive prices**: a retired price is reactivated (020), not duplicated. Default: **yes**.
4. **Zero allowed** (`"0"` → `0.0000`). Default: **yes** (see 017 question 2).
5. **Empty string → "Price is required"** (the backlog draft said "Enter a number" for `""`); the UI shows the same message for an empty field. Default: **"Price is required"**.
6. **The API rejects surrounding spaces** in `list_price` (strict, like SKUs); the UI trims before sending. Default: **strict API, trimming UI**.
7. **Product picker** as a plain `Select` (fine for the seeded 8 and up to a few hundred products). Alternative: a searchable RAC `ComboBox`. Default: **Select now**, ComboBox when the catalog grows.
8. **Decided (spike 014, human 2026-12-17):** `"-0"` / `"-0.00"` are accepted as zero and stored `0.0000`; leading zeros are accepted and normalised (`"007.50"` → `7.5000`, `"01299.995"` → `1299.9950`, `"00000000000000001"` → `1.0000`); the non-negative rule is enforced by the API and by the CHECK `ck_price_book_entries_list_price_nonneg` in the model and the migration (017).
9. **OpenAPI pattern vs accepted input** (raised while applying spike 014): the documented request pattern `^[0-9]{1,14}(\.[0-9]{1,4})?$` (spike Q7) is stricter than what the API accepts (`"-0"`, `"-0.00"`, more than 14 characters of leading zeros). It is documentation only: `WithJsonSchema` changes the schema, not the validation (`parse_price` decides). Default: **keep the spike's pattern** (it describes the canonical form) and let the AC3 table be the contract. Alternative: widen it to `^-?[0-9]+(\.[0-9]{1,4})?$`.
