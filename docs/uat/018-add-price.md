# UAT — Slice 018: Add a price to a price book

**Jira:** [PLAY-96](https://masterbarragan.atlassian.net/browse/PLAY-96) · **Spec:** [docs/slices/018-add-price.md](../slices/018-add-price.md)

**App:** http://localhost:5173/price-books/1 · **API docs:** http://localhost:8000/docs

## Setup

Claude migrates, seeds and starts both servers at Gate 2. To do it yourself:

```powershell
# terminal 1 (from backend/)
uv run alembic upgrade head
uv run python -m app.seed --reset
uv run uvicorn app.main:app --reload --port 8000
# terminal 2 (from frontend/)
npm run dev
```

- **Order:** API first, in order (the ids depend on it), with S1–S8 and S13–S15 at the step named in "After step". Then run `uv run python -m app.seed --reset` again and do the UI block with S9–S12 and S16. Re-seed at the end.
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`, one statement at a time. Results print as tuples.
- **Money in SQL:** compare the exact text. Don't use `printf('%.4f', …)`: SQLite turns it into an inexact float.

Mark each row ✅ or ❌, and add a note for anything that looks off.

**Run by Claude on 2026-12-26** on the local app, at the human's request: every row passed. The marks below are from that run and don't replace the human's approval.

## API

| # | AC | Request | Status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| A1 | AC1 | `POST /api/price-books/1/prices` `{"product_id":5,"currency":"GBP","list_price":"1050.5"}` | 201 | `id` 21, `product.sku` `SRV-R740-01`, `currency` `GBP`, `list_price` `"1050.5000"`, `is_active` true; `Location: /api/price-books/1/prices/21` | ✅ | |
| A2 | AC2 | `GET /api/price-books/1/prices/21` | 200 | same as A1 | ✅ | |
| A3 | AC1 | `GET /api/price-books/1/prices` and `GET /api/price-books/1` | 200 / 200 | `total` 12; `items[4..6]` = SRV-R740-01 `EUR`, `GBP`, `USD`; `price_count` 12 | ✅ | |
| A4 | AC2 | `GET /api/price-books/1/prices/99` | 404 | `{"detail":"Price 99 not found in price book 1"}` | ✅ | |
| A5 | AC2 | `GET /api/price-books/2/prices/21` | 404 | `{"detail":"Price 21 not found in price book 2"}` | ✅ | |
| A6 | AC3 | book 6, body without `list_price`: `{"product_id":1,"currency":"USD"}` | 422 | `loc` `["body","list_price"]`, "Price is required" | ✅ | |
| A7 | AC3 | book 6, `"list_price":""` | 422 | "Price is required" | ✅ | Also tried `null` |
| A8 | AC3 | book 6, `"list_price":1249.99` (JSON number) | 422 | `Price must be a string, e.g. "1249.99"` | ✅ | |
| A9 | AC3 | book 6, `"list_price":"-5.00"` | 422 | "Price cannot be negative" | ✅ | |
| A10 | AC3 | book 6, `"list_price":"1,249.99"`; then `"abc"`, `"1e3"`, `".5"`, `"5."`, `"+5"`, `"  12.50 "` (7 calls) | 422 ×7 | each "Enter a number, e.g. 1249.99" | ✅ | |
| A11 | AC3 | book 6, `"list_price":"12.34567"` | 422 | "At most 4 decimal places" | ✅ | |
| A12 | AC3 | book 6, `"list_price":"100000000000000"` | 422 | "At most 14 digits before the decimal point" | ✅ | |
| A13 | AC3 | book 6, `"list_price":"99999999999999.9999"` | 201 | `id` 22, `list_price` `"99999999999999.9999"` | ✅ | |
| A14 | AC3 | `POST /api/price-books/6/prices` `{"product_id":2,"currency":"USD","list_price":"0"}` | 201 | `id` 23, `"0.0000"` | ✅ | |
| A15 | AC3 | `POST /api/price-books/6/prices` `{"product_id":3,"currency":"USD","list_price":"12.3456"}` | 201 | `id` 24, `"12.3456"` | ✅ | |
| A16 | AC3 | `POST /api/price-books/6/prices` `{"product_id":6,"currency":"EUR","list_price":"007.50"}` | 201 | `id` 25, `"7.5000"` | ✅ | |
| A17 | AC4 | `POST /api/price-books/6/prices` `{"product_id":7,"currency":"XYZ","list_price":"1.00"}`; then `"usd"`, `"US"`, `""` | 422 ×4 | `loc` `["body","currency"]`, "Unsupported currency" | ✅ | |
| A18 | AC4 | `POST /api/price-books/6/prices` `{"product_id":7,"list_price":"1.00"}` | 422 | `loc` `["body","currency"]` (field required) | ✅ | |
| A19 | AC5 | `POST /api/price-books/6/prices` `{"product_id":999,"currency":"USD","list_price":"1.00"}` | 422 | `loc` `["body","product_id"]`, "Unknown product" | ✅ | |
| A20 | AC5 | `POST /api/price-books/6/prices` `{"product_id":4,"currency":"EUR","list_price":"745.25"}` | 422 | "Product is inactive" | ✅ | |
| A21 | AC5 | `POST /api/price-books/6/prices` `{"currency":"USD","list_price":"1.00"}` | 422 | `loc` `["body","product_id"]` (field required) | ✅ | |
| A22 | AC6 | `POST /api/price-books/1/prices` `{"product_id":5,"currency":"USD","list_price":"1.00"}` | 409 | `detail[0]` = `{"loc":["body","product_id"],"msg":"SRV-R740-01 already has a price in USD in this price book","type":"duplicate"}` | ✅ | |
| A23 | AC6 | `POST /api/price-books/1/prices` `{"product_id":5,"currency":"EUR","list_price":"1.00"}` | 409 | `msg` "SRV-R740-01 already has an inactive price in EUR in this price book. Reactivate it instead." | ✅ | |
| A24 | AC6 | `POST /api/price-books/6/prices` `{"product_id":5,"currency":"USD","list_price":"1250.00"}` | 201 | `id` 26 (same product + currency as Standard, other book) | ✅ | |
| A25 | AC7 | `POST /api/price-books/99/prices` `{"product_id":7,"currency":"USD","list_price":"1.00"}` | 404 | `{"detail":"Price book 99 not found"}` | ✅ | |
| A26 | AC7 | `POST /api/price-books/4/prices` `{"product_id":7,"currency":"USD","list_price":"450.00"}` (inactive book) | 201 | `id` 27, `price_book_id` 4 | ✅ | |
| A27 | AC7 | `POST /api/price-books/2/prices` `{"product_id":9,"currency":"USD","list_price":"1790.00"}` (expired book) | 201 | `id` 28, `price_book_id` 2 | ✅ | |
| A28 | AC8 | `POST /api/price-books/6/prices` `{"product_id":7,"currency":"USD","list_price":"1.00","is_active":false}` | 422 | `loc` `["body","is_active"]` (extra field) | ✅ | Also tried `price_book_id` and `id` |
| A29 | AC8 | `POST /api/price-books/6/prices` `{}` | 422 | 3 errors: `product_id`, `currency`, `list_price` | ✅ | |
| A30 | AC8 | `POST /api/price-books/1/prices` `{"product_id":5,"currency":"USD","list_price":"abc"}` (duplicate **and** invalid) | 422 | only the `list_price` error (validation before the duplicate check) | ✅ | |
| A31 | AC3 | `POST /api/price-books/6/prices` `{"product_id":7,"currency":"USD","list_price":"NaN"}`; then `"Infinity"`, `"١٢٣"` (Arabic-Indic digits) (3 calls) | 422 ×3 | each `detail[0]` = `{"type":"value_error","loc":["body","list_price"],"msg":"Enter a number, e.g. 1249.99",…}` (no "Value error, " prefix) | ✅ | |
| A32 | AC3 | `POST /api/price-books/6/prices` `{"product_id":7,"currency":"USD","list_price":"1299.99500"}` | 422 | "At most 4 decimal places" | ✅ | |
| A33 | AC3 | `POST /api/price-books/6/prices` `{"product_id":7,"currency":"USD","list_price":"-0"}` | 201 | `id` 29, `list_price` `"0.0000"` | ✅ | |
| A34 | AC3 | `POST /api/price-books/6/prices` `{"product_id":8,"currency":"JPY","list_price":"-0.00"}` | 201 | `id` 30, `list_price` `"0.0000"` | ✅ | |
| A35 | AC3 | `POST /api/price-books/6/prices` `{"product_id":9,"currency":"USD","list_price":"01299.995"}` | 201 | `id` 31, `list_price` `"1299.9950"` | ✅ | |
| A36 | AC3 | `POST /api/price-books/6/prices` `{"product_id":1,"currency":"EUR","list_price":"00000000000000001"}` (17 characters, 1 significant digit) | 201 | `id` 32, `list_price` `"1.0000"` | ✅ | |
| A37 | AC3 | Open http://localhost:8000/docs › `POST /api/price-books/{book_id}/prices` › Schema (or `GET /openapi.json`, request schema of the body) | 200 | `list_price`: `type` `string`, `pattern` `^[0-9]{1,14}(\.[0-9]{1,4})?$`, example `"1249.99"`; it is listed in `required`; "Try it out" pre-fills `"list_price": "1249.99"` (a string, not a number) | ✅ | |

## Backend / SQL

| # | AC | After step | Query | Expected | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| S1 | AC1 | A1 | `SELECT id, price_book_id, product_id, currency, list_price, is_active, deactivated_at IS NULL, created_at = updated_at FROM price_book_entries WHERE id = 21;` | `(21, 1, 5, 'GBP', '1050.5000', 1, 1, 1)` | ✅ | |
| S2 | AC3 | A13–A16 | `SELECT id, product_id, currency, list_price FROM price_book_entries WHERE id BETWEEN 22 AND 25 ORDER BY id;` | `(22, 1, 'USD', '99999999999999.9999')`, `(23, 2, 'USD', '0.0000')`, `(24, 3, 'USD', '12.3456')`, `(25, 6, 'EUR', '7.5000')` | ✅ | |
| S3 | AC3, AC4, AC5 | A6–A21 | `SELECT COUNT(*) FROM price_book_entries WHERE price_book_id = 6;` | `4` (only A13–A16 were written) | ✅ | |
| S4 | AC6 | A22, A23 | `SELECT id, currency, list_price, is_active FROM price_book_entries WHERE price_book_id = 1 AND product_id = 5 ORDER BY currency;` | `(11, 'EUR', '1150.0000', 0)`, `(21, 'GBP', '1050.5000', 1)`, `(5, 'USD', '1250.0000', 1)` (the 409s wrote and changed nothing) | ✅ | |
| S5 | AC6, AC7 | A24–A27 | `SELECT id, price_book_id, product_id, currency, list_price FROM price_book_entries WHERE id BETWEEN 26 AND 28 ORDER BY id;` | `(26, 6, 5, 'USD', '1250.0000')`, `(27, 4, 7, 'USD', '450.0000')`, `(28, 2, 9, 'USD', '1790.0000')` | ✅ | |
| S6 | AC1–AC8 | all API steps | `SELECT price_book_id, product_id, currency, COUNT(*) FROM price_book_entries GROUP BY 1, 2, 3 HAVING COUNT(*) > 1;` and `SELECT COUNT(*) FROM price_book_entries e LEFT JOIN currencies c ON c.code = e.currency LEFT JOIN products p ON p.id = e.product_id LEFT JOIN price_books b ON b.id = e.price_book_id WHERE c.code IS NULL OR p.id IS NULL OR b.id IS NULL;` | no rows and `0` | ✅ | |
| S7 | AC5 | all API steps | `SELECT COUNT(*) FROM price_book_entries e JOIN products p ON p.id = e.product_id WHERE p.is_active = 0 AND e.id > 20;` | `0` (no new price for an inactive product) | ✅ | |
| S8 | AC1–AC8 | all API steps | `SELECT COUNT(*) FROM price_book_entries;` and `SELECT COUNT(*) FROM price_book_entries WHERE id > 20 AND (is_active = 0 OR deactivated_at IS NOT NULL);` | `32` (`28` after A30, plus A33–A36) and `0` | ✅ | |
| S9 | AC12 | U8 | `SELECT id, product_id, currency, list_price, is_active FROM price_book_entries WHERE price_book_id = 1 AND currency = 'GBP' AND product_id = 5;` | `(21, 5, 'GBP', '1050.5000', 1)` | ✅ | |
| S10 | AC10, AC11 | U3–U7 | `SELECT COUNT(*) FROM price_book_entries;` | `20` (client-blocked and 409 submits wrote nothing) | ✅ | |
| S11 | AC13 | U10 | `SELECT list_price FROM price_book_entries WHERE price_book_id = 6 AND product_id = 1 AND currency = 'USD';` | `0.0050` (display rounding did not change the stored value) | ✅ | |
| S12 | AC9, AC14 | U1, U2, U13 | `SELECT COUNT(*) FROM price_book_entries;` | unchanged by opening the form and the selects | ✅ | |
| S13 | AC3 | A33–A36 | `SELECT id, product_id, currency, list_price, typeof(list_price) FROM price_book_entries WHERE id BETWEEN 29 AND 32 ORDER BY id;` | `(29, 7, 'USD', '0.0000', 'text')`, `(30, 8, 'JPY', '0.0000', 'text')`, `(31, 9, 'USD', '1299.9950', 'text')`, `(32, 1, 'EUR', '1.0000', 'text')` | ✅ | |
| S14 | AC3 | all API steps | `SELECT COUNT(*) FROM price_book_entries WHERE list_price LIKE '-%' OR (list_price LIKE '0_%' AND list_price NOT LIKE '0.%');` | `0` (no negative zero, no leading zeros stored) | ✅ | |
| S15 | AC3 | A31, A32 | `SELECT COUNT(*) FROM price_book_entries WHERE price_book_id = 6 AND product_id = 7;` (run before A31 and after A32) | `0` both times (the 422s wrote nothing) | ✅ | |
| S16 | AC10 | U15–U17 | `SELECT p.sku, e.currency, e.list_price, typeof(e.list_price) FROM price_book_entries e JOIN products p ON p.id = e.product_id WHERE e.price_book_id = 6 AND p.sku IN ('SUP-PRM-1Y', 'SW-ERP-ENT') AND e.currency IN ('USD', 'GBP') ORDER BY p.sku;` | `('SUP-PRM-1Y', 'USD', '0.0000', 'text')`, `('SW-ERP-ENT', 'GBP', '1.0000', 'text')`; and nothing was written by U16 | ✅ | |

## UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|
| U1 | AC9 | Open `http://localhost:5173/price-books/1`, click "+ Add price" | URL `/price-books/1/prices/new`; panel "Add price" with Product, Currency, List price (hint "Up to 4 decimals, e.g. 1249.99"); focus on Product | ✅ | |
| U2 | AC9 | Open the Product select, then the Currency select | Product: 8 options `CAB-CAT6A-50 — Cat6A Patch Cable, 50-pack`, `LIC-VPN-100 — …`, `NET-SW48-POE — …`, `SRV-R740-01 — …`, `STO-NAS-24T — …`, `SUP-PRM-1Y — …`, `SVC-INST-DAY — …`, `SW-ERP-ENT — …` (no SRV-EDGE-02, no UPS-3KVA-RM). Currency: `EUR — Euro`, `GBP — Pound sterling`, `JPY — Japanese yen`, `USD — US dollar` | ✅ | |
| U3 | AC10 | Click "Save" with everything empty | Banner "3 fields need fixing"; messages under all three fields; focus on Product; DevTools Network: no `POST` | ✅ | |
| U4 | AC10 | In List price type `1,249.99`, Tab; then `12.34567`, Tab; then `-5`, Tab; then clear it, Tab | "Enter a number, e.g. 1249.99"; "At most 4 decimal places"; "Price cannot be negative"; "Price is required" | ✅ | |
| U5 | AC10 | Type `100000000000000`, Tab | "At most 14 digits before the decimal point" | ✅ | |
| U6 | AC9 | Choose Currency "GBP — Pound sterling" | "GBP" appears after the List price field | ✅ | |
| U7 | AC11 | Product `SRV-R740-01 — …`, Currency `USD — US dollar`, List price `1.00`, Save | Under Product "SRV-R740-01 already has a price in USD in this price book"; banner "1 field needs fixing"; focus on Product; still "11 prices" | ✅ | |
| U8 | AC12 | Change Currency to `GBP — Pound sterling`, List price `1050.5`, Save | Banner "Price for SRV-R740-01 in GBP added"; form reset; new row `SRV-R740-01`, `1,050.50`, `GBP`, "Active" between the EUR and USD rows of SRV-R740-01; "12 prices" | ✅ | |
| U9 | AC12 | Type List price `9`, click "Cancel"; then click "← Price books" | Panel closes, focus on "+ Add price", nothing added; list shows Standard PRICES 12 | ✅ | |
| U10 | AC13 | Open `/price-books/6`, click the "+ Add price" in the empty state; `CAB-CAT6A-50`, `USD`, `0.005`, Save | Banner "Price for CAB-CAT6A-50 in USD added"; row `0.01 USD` with a dotted underline; hover or focus: "0.0050 USD exact"; the count reads "1 price" | ✅ | |
| U11 | AC10 | On `/price-books/6` add `LIC-VPN-100`, `EUR`, typed as `  12.50 ` (spaces around) | Saved as `12.50 EUR` (the UI trimmed the spaces); DevTools: request body `"list_price":"12.50"` | ✅ | |
| U12 | AC12 | DevTools › Network › "3G": add `SUP-PRM-1Y`, `EUR`, `450`, Save, try Escape while it saves | Exactly one `POST`; then the success banner. Turn throttling off | ✅ | Checked with a 4-second delay on the POST instead of the 3G profile |
| U13 | AC14 | Open the panel, show errors (U3), run **axe DevTools** in dark and light (automated: `vitest-axe`) | 0 violations | ✅ | axe-core run in the page |
| U14 | AC9 | Keyboard only: Tab to "+ Add price", Enter; in Product press Enter, arrow down to `NET-SW48-POE`, Enter | Selection works by keyboard; the selected option is shown in the trigger | ✅ | |
| U15 | AC10, AC3 | On `/price-books/6`, "+ Add price": `SUP-PRM-1Y`, `USD — US dollar`, List price `-0.00`, Tab, Save | No error under List price; banner "Price for SUP-PRM-1Y in USD added"; DevTools: request body `"list_price":"-0.00"`, response `"list_price":"0.0000"`; new row `0.00 USD`, no dotted underline | ✅ | |
| U16 | AC10 | In the Add price panel type List price `١٢٣` (paste it), Tab; then `NaN`, Tab; then `Infinity`, Tab; then `1299.99500`, Tab | "Enter a number, e.g. 1249.99" three times; then "At most 4 decimal places"; DevTools Network: no `POST` | ✅ | |
| U17 | AC10, AC3 | `SW-ERP-ENT`, `GBP — Pound sterling`, List price `00000000000000001`, Save | No error; banner "Price for SW-ERP-ENT in GBP added"; new row `1.00 GBP`, no dotted underline | ✅ | |
| U18 | AC11 | Repeat U7 (`SRV-R740-01`, `USD — US dollar`, `1.00`, Save), then change only Currency to `JPY — Japanese yen`; don't save | After Save: the "already has a price in USD" error and the banner. After changing Currency: both are gone, because the error is about USD. Cancel | ✅ | Added in the build (review finding) |
| U19 | AC9 | On `/price-books/1` with the panel open, look at `SRV-EDGE-02` and `UPS-3KVA-RM` in the table | Each still shows the start of its product name, with "· inactive product" below it | ✅ | Found and fixed during this run |
