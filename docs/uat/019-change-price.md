# UAT — Slice 019: Change a price in a price book

**Jira:** [PLAY-97](https://masterbarragan.atlassian.net/browse/PLAY-97) · **Spec:** [docs/slices/019-change-price.md](../slices/019-change-price.md)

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

- **Order:** API first, in order, with S1–S6 and S12 at the step named in "After step". Then run `uv run python -m app.seed --reset` again and do the UI block with S7–S11 and S13. Re-seed at the end.
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`, one statement at a time. Results print as tuples.
- **Times to note:** before A1 run `SELECT created_at, updated_at FROM price_book_entries WHERE id = 5;` and note both (T_created, T_before). After A1 note `updated_at` again (T_A1).
- **Money in SQL:** compare the exact text. Don't use `printf('%.4f', …)`: SQLite turns it into an inexact float.

Mark each row ✅ or ❌, and add a note for anything that looks off.

**Run by Claude on 2026-12-26** on the local app, at the human's request: every row passed; U14 failed once, was fixed and passed on the re-run. The marks below are from that run and don't replace the human's approval.

## API

| # | AC | Request | Status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| A1 | AC1 | `PATCH /api/price-books/1/prices/5` `{"list_price":"1299.995"}` | 200 | `list_price` `"1299.9950"`, `currency` `USD`, `product.sku` `SRV-R740-01`, `is_active` true, `created_at` = T_created, `updated_at` > T_before | ✅ | |
| A2 | AC4 | `PATCH /api/price-books/1/prices/5` `{"list_price":"1299.9950"}` | 200 | `list_price` `"1299.9950"`; `updated_at` = T_A1 | ✅ | |
| A3 | AC4 | `PATCH /api/price-books/1/prices/5` `{"list_price":"01299.995"}` | 200 | unchanged; `updated_at` = T_A1 | ✅ | |
| A4 | AC2 | `PATCH /api/price-books/1/prices/5` `{}` | 422 | `loc` `["body","list_price"]`, "Price is required" | ✅ | |
| A5 | AC2 | `PATCH …/1/prices/5` `{"list_price":"1300.00","currency":"EUR"}` | 422 | an error with `loc` `["body","currency"]` (extra field) | ✅ | |
| A6 | AC2 | `PATCH …/1/prices/5` `{"list_price":"1300.00","product_id":6}` | 422 | `loc` `["body","product_id"]` (extra field) | ✅ | |
| A7 | AC3 | `PATCH …/1/prices/5` `{"list_price":"-1"}` | 422 | "Price cannot be negative" | ✅ | |
| A8 | AC3 | `PATCH …/1/prices/5` `{"list_price":1300}` | 422 | `Price must be a string, e.g. "1249.99"` | ✅ | |
| A9 | AC3 | `PATCH …/1/prices/5` `{"list_price":"12.34567"}` | 422 | "At most 4 decimal places" | ✅ | |
| A10 | AC5 | `PATCH /api/price-books/1/prices/8` `{"list_price":"149999.5"}` | 200 | `currency` `JPY`, `list_price` `"149999.5000"` | ✅ | |
| A11 | AC5 | `PATCH /api/price-books/1/prices/11` `{"list_price":"1175.00"}` | 200 | `list_price` `"1175.0000"`, `is_active` false, `deactivated_at` unchanged | ✅ | |
| A12 | AC5 | `PATCH /api/price-books/1/prices/4` `{"list_price":"700.00"}` (inactive product SRV-EDGE-02) | 200 | `list_price` `"700.0000"`, `product.is_active` false | ✅ | |
| A13 | AC5 | `PATCH /api/price-books/1/prices/7` `{"list_price":"0"}` | 200 | `"0.0000"` | ✅ | |
| A14 | AC5 | `PATCH /api/price-books/4/prices/20` `{"list_price":"989.00"}` (inactive book) | 200 | `"989.0000"` | ✅ | |
| A15 | AC6 | `PATCH /api/price-books/2/prices/5` `{"list_price":"1.00"}` | 404 | `{"detail":"Price 5 not found in price book 2"}` | ✅ | |
| A16 | AC6 | `PATCH /api/price-books/1/prices/999` `{"list_price":"1.00"}` | 404 | `{"detail":"Price 999 not found in price book 1"}` | ✅ | |
| A17 | AC6 | `PATCH /api/price-books/99/prices/5` `{"list_price":"1.00"}` | 404 | `{"detail":"Price book 99 not found"}` | ✅ | |
| A18 | AC6 | `GET /api/price-books/1/prices` | 200 | `total` 11 (no price created) | ✅ | |
| A19 | AC5, AC3 | `PATCH /api/price-books/1/prices/1` `{"list_price":"-0.00"}` | 200 | `list_price` `"0.0000"` (not `"-0.0000"`), `product.sku` `CAB-CAT6A-50`, `currency` `USD` | ✅ | |
| A20 | AC3 | `PATCH /api/price-books/1/prices/1` `{"list_price":"NaN"}`; then `"١٢٣"` (Arabic-Indic digits) | 422, 422 | each `type` `value_error`, `loc` `["body","list_price"]`, "Enter a number, e.g. 1249.99" | ✅ | |

## Backend / SQL

| # | AC | After step | Query | Expected | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| S1 | AC1 | A1 | `SELECT product_id, currency, list_price, is_active, created_at = '<T_created>', updated_at > '<T_before>' FROM price_book_entries WHERE id = 5;` | `(5, 'USD', '1299.9950', 1, 1, 1)` | ✅ | |
| S2 | AC4 | A2, A3 | `SELECT list_price, updated_at = '<T_A1>' FROM price_book_entries WHERE id = 5;` | `('1299.9950', 1)` (no write) | ✅ | |
| S3 | AC2, AC3 | A4–A9 | `SELECT product_id, currency, list_price, updated_at = '<T_A1>' FROM price_book_entries WHERE id = 5;` | `(5, 'USD', '1299.9950', 1)` | ✅ | |
| S4 | AC5 | A10–A14 | `SELECT id, list_price, is_active FROM price_book_entries WHERE id IN (4, 7, 8, 11, 20) ORDER BY id;` | `(4, '700.0000', 1)`, `(7, '0.0000', 1)`, `(8, '149999.5000', 1)`, `(11, '1175.0000', 0)`, `(20, '989.0000', 1)` | ✅ | |
| S5 | AC6 | A15–A18 | `SELECT COUNT(*) FROM price_book_entries;` and `SELECT list_price FROM price_book_entries WHERE id = 17;` | `20` and `2299.0000` (book 2's own prices untouched by A15) | ✅ | |
| S6 | AC1–AC6 | all API steps | `SELECT COUNT(*) FROM price_book_entries WHERE (is_active = 1 AND deactivated_at IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL);` and `SELECT price_book_id, product_id, currency, COUNT(*) FROM price_book_entries GROUP BY 1, 2, 3 HAVING COUNT(*) > 1;` | `0` and no rows | ✅ | |
| S7 | AC8 | U2 | `SELECT list_price FROM price_book_entries WHERE id = 5;` | `1299.9950` | ✅ | |
| S8 | AC9 | U3, U4 | same as S7 | `1299.9950` (client-blocked saves wrote nothing) | ✅ | |
| S9 | AC5 | U6, U7 | `SELECT id, list_price, is_active FROM price_book_entries WHERE id IN (8, 11) ORDER BY id;` | `(8, '149999.5000', 1)`, `(11, '1175.0000', 0)` | ✅ | |
| S10 | AC11 | U9 | `SELECT list_price FROM price_book_entries WHERE id = 9;` | `1795.0000` (tab B) | ✅ | |
| S11 | AC7, AC10, AC12 | U1, U8, U10 | `SELECT COUNT(*) FROM price_book_entries;` | `20` (opening panels writes nothing) | ✅ | |
| S12 | AC5, AC3 | A19, A20 | `SELECT list_price, typeof(list_price) FROM price_book_entries WHERE id = 1;` (on Postgres: `pg_typeof`, `numeric`) | `('0.0000', 'text')` after A19, still `('0.0000', 'text')` after A20 (the 422s wrote nothing) | ✅ | |
| S13 | AC5, AC8 | U12 | `SELECT list_price, typeof(list_price) FROM price_book_entries WHERE id = 1;` | `('0.0000', 'text')` (not `-0.0000`) | ✅ | |

## UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|
| U1 | AC7 | Open `http://localhost:5173/price-books/1`, click the row `SRV-R740-01` with currency `USD` | URL `/price-books/1/prices/5/edit`; panel "Edit price": Product `SRV-R740-01 — Rack Server R740, 2x Xeon Silver, 128 GB`, Currency `USD — US dollar` (both read-only text), List price `1250.0000` with "USD" after it, Status "Active"; "Save" disabled; the row is marked | ✅ | |
| U2 | AC8 | Replace List price with `1299.995`, click "Save" | Banner "Price for SRV-R740-01 in USD updated"; field shows `1299.9950`; "Save" disabled; the row shows `1,300.00` with a dotted underline; hover/focus: "1,299.9950 USD exact" | ✅ | |
| U3 | AC9 | Type `1299.99500`, press Tab, click "Save" | "At most 4 decimal places"; banner "1 field needs fixing"; DevTools Network: no `PATCH` | ✅ | |
| U4 | AC9 | Clear the field, click "Save" | "Price is required"; banner "1 field needs fixing"; focus in List price; no `PATCH` | ✅ | |
| U5 | AC12 | Press Escape | Panel closes, URL `/price-books/1`, focus back on the SRV-R740-01 USD row | ✅ | |
| U6 | AC5, AC8 | Open the `SVC-INST-DAY` row, List price `149999.5`, Save | Banner "Price for SVC-INST-DAY in JPY updated"; the row shows `150,000` with a dotted underline; tooltip "149,999.5000 JPY exact" | ✅ | |
| U7 | AC5 | Open the `SRV-R740-01` `EUR` row (badge "Inactive"), List price `1175`, Save | Banner "Price for SRV-R740-01 in EUR updated"; row `1,175.00 EUR`, still "Inactive" | ✅ | |
| U8 | AC10 | Open `http://localhost:5173/price-books/1/prices/999/edit`, then `/price-books/2/prices/5/edit` | Panel "Price not found" with "Back to price book"; it goes to `/price-books/1` (resp. `/price-books/2`); the table stays visible | ✅ | |
| U9 | AC11 | Open `/price-books/1/prices/9/edit` (`SW-ERP-ENT`) in two tabs. Tab A: `1790`, Save. Tab B (not reloaded): `1795`, Save | Both show "Price for SW-ERP-ENT in USD updated"; after reloading `/price-books/1` the row reads `1,795.00 USD` | ✅ | |
| U10 | AC12 | Open the panel, show errors (U4), run **axe DevTools** in dark and light (automated: `vitest-axe`) | 0 violations | ✅ | axe-core run in the page, contrast included |
| U11 | AC4 | Open the SRV-R740-01 USD row again (field `1299.9950`), type `1299.995`, Save | "Save" becomes enabled (the text differs); the save succeeds with the "updated" banner; `SELECT updated_at FROM price_book_entries WHERE id = 5;` shows the same value as right after U2 (no write) | ✅ | |
| U12 | AC5, AC8 | Open the `CAB-CAT6A-50` `USD` row (`/price-books/1/prices/1/edit`), List price `-0.00`, Tab, Save | No error under List price; banner "Price for CAB-CAT6A-50 in USD updated"; the field shows `0.0000`; the row shows `0.00 USD` with no dotted underline | ✅ | |
| U13 | AC7 | On `/price-books/1`, click exactly on the price digits of `STO-NAS-24T` (`3,150.50`, dotted underline), then press the browser's Back button once | The panel opens for `STO-NAS-24T`; one Back closes it (the row opens once, not twice). Hovering the price still shows the exact value | ✅ | Also checked with one Back after the click |
| U14 | AC8 | DevTools › Network › "3G": open the `SW-ERP-ENT` row, List price `1900`, Save, and press "+ Add price" and another row while it saves | Nothing switches until the save ends; exactly one `PATCH`; then the "updated" banner. Turn throttling off | ✅ | Failed at first: "+ Add price" pressed within about 5 ms of Save still switched the panel. Fixed in the Add and Edit forms, then passed. Slow network simulated in the page |
| U15 | AC9 | Open the `SW-ERP-ENT` row, turn on DevTools › Network › "Offline", type another price, Save; then type the original price back. Turn "Offline" off | After Save: a "Could not…" banner, and the typed text stays. With the original text back: the banner is gone and "Save" is disabled | ✅ | Offline simulated in the page |
