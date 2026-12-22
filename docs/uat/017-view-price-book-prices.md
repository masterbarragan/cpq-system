# UAT — Slice 017: View the prices of a price book

**Jira:** [PLAY-95](https://masterbarragan.atlassian.net/browse/PLAY-95) · **Spec:** [docs/slices/017-view-price-book-prices.md](../slices/017-view-price-book-prices.md)

**App:** http://localhost:5173/price-books · **API docs:** http://localhost:8000/docs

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

- **Order:** UI first, then API, then SQL. Do A14 last in the API block and re-seed after it.
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`, one statement at a time. Results print as tuples.
- **Money in SQL:** compare the exact text, as in S3. Don't check with `printf('%.4f', …)`, `list_price + 0` or `SUM(…)`: SQLite turns those into inexact floats.
- **S15** needs Postgres; skip it on the local SQLite app. The automated tests cover it.

Mark each row ✅ or ❌, and add a note for anything that looks off.

**Run by Claude on 2026-12-22** on the local app, at the human's request: every row passed. The marks below are from that run and don't replace the human's approval.

## UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|
| U1 | AC5 | Open `http://localhost:5173/price-books` | New column PRICES, right-aligned: Distributor 0, List 2025 2, List 2030 1, Partner (retired) 1, QA display cases 5, Standard 11 | ✅ | |
| U2 | AC6 | Click the row "Standard" | URL `/price-books/1`; link "← Price books"; H1 "Standard", badge "Active"; "Valid 2026-01-01 → open-ended · Current"; "11 prices"; columns SKU, PRODUCT, LIST PRICE, CUR, STATUS; stepper 02 still current | ✅ | |
| U3 | AC7 | Read the LIST PRICE / CUR columns top to bottom | `129.90 USD`, `899.00 GBP`, `2,399.99 USD`, `745.25 EUR`, `1,150.00 EUR`, `1,250.00 USD`, `3,150.50 EUR`, `499.00 USD`, `150,000 JPY`, `1,890.00 USD`, `1,249.99 USD`; numbers right-aligned in the mono font | ✅ | |
| U4 | AC8 | Hover `3,150.50` (STO-NAS-24T) | Dotted underline; tooltip "3,150.4950 EUR exact"; no other Standard value has a dotted underline; hint "Dotted underline: hover or focus for the exact value" above the table | ✅ | |
| U5 | AC8 | Tab into the table, use the arrow keys to reach the `3,150.50` cell, then press Escape | The tooltip opens on focus (visible focus ring) and closes on Escape | ✅ | |
| U6 | AC9 | Look at SRV-EDGE-02, UPS-3KVA-RM and the SRV-R740-01 EUR row | Names end with "· inactive product" for SRV-EDGE-02 and UPS-3KVA-RM; SRV-R740-01 EUR has the badge "Inactive", all others "Active" | ✅ | |
| U7 | AC8 | Click "← Price books", open "QA display cases" | Rows: `0.01 USD`, `0.00 USD`, `1,235 JPY`, `100,000,000,000,000.00 USD`, `0.00 GBP`; the first four have a dotted underline, `0.00 GBP` has none; the long value is fully visible (not cut) | ✅ | |
| U8 | AC8 | Hover each of the four underlined values | Tooltips "0.0050 USD exact", "0.0049 USD exact", "1,234.5000 JPY exact", "99,999,999,999,999.9999 USD exact" | ✅ | |
| U9 | AC6 | On `/price-books`, Tab into the table, arrow down to "List 2025", press Enter | `/price-books/2`: "Valid 2025-01-01 → 2025-12-31 · Expired"; `2,299.00 USD`, `1,199.00 USD` | ✅ | |
| U10 | AC6 | Open `/price-books/3` and `/price-books/4` | "Valid 2030-01-01 → open-ended · Upcoming" with `1,299.00 USD`; "Partner (retired)" with badge "Inactive", "Current", `999.00 USD` | ✅ | |
| U11 | AC10 | Open `http://localhost:5173/price-books/6` | H1 "Distributor", "0 prices", empty state "No prices yet" / "Prices you add to this price book will appear here.", no button, no precision hint | ✅ | |
| U12 | AC11 | Open `/price-books/99`, then `/price-books/abc` | "Price book not found" with "Back to price books"; the button goes to `/price-books` | ✅ | |
| U13 | AC11 | Open `/price-books/1`, stop the API, reload | "Could not load prices" with "Retry"; start the API, "Retry" shows the 11 rows | ✅ | |
| U14 | AC13 | Run the **axe DevTools** extension on `/price-books/1`, `/price-books/5` (4 theme/density combinations) and `/price-books/6` (automated: `vitest-axe`) | 0 violations | ✅ | axe-core run directly, not the DevTools extension; all 4 combinations on all 3 pages |
| U15 | AC7 | In Catalog, edit `STO-NAS-24T`'s name to `NAS Appliance 24 TB, 4-bay, v2` (slice 005), then open `/price-books/1` | The STO-NAS-24T price row shows the new name (prices reference the product, not a copy). Re-seed afterwards | ✅ | |
| U16 | AC7 | Open DevTools › Network, reload `http://localhost:5173/price-books/1`, select the `currencies` request | One `GET /api/currencies` (200, `minor_units` JPY 0, others 2, as S2); the `SVC-INST-DAY` row shows `150,000` (0 decimals) and the USD/EUR/GBP rows 2 decimals, matching those `minor_units`. On the dev server each request also shows once as "(canceled)" (React StrictMode): ignore those | ✅ | Checked from the page instead of DevTools › Network |

Rows added during the build:

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|
| U17 | AC6 | On `/price-books`, Tab into the table, arrow down to "List 2025", press Enter, then press Tab | Focus is on the title "List 2025" when the page opens (visible focus ring), so Tab goes straight into the price table | ✅ | |
| U18 | AC6 | On `/price-books`, click "+ New price book", type `QA draft` in Name, click the row "Standard". Click "Keep editing", click the row again, click "Discard" | Dialog "Discard the new price book?" with the focus on "Keep editing". "Keep editing" keeps `QA draft` and the panel; "Discard" opens `/price-books/1`. With an empty form, a row click opens the book at once | ✅ | |
| U19 | AC11 | Open `/price-books/1.5`, `/price-books/-1` and `/price-books/0` with DevTools › Network open | "Price book not found" each time; no request to `/api/price-books/…` for that id | ✅ | Requests checked from the page instead of DevTools › Network |

For automated tests: the tooltip library ignores a hover when it is the first mouse event on the page. Move the mouse somewhere else first, then hover the value.

## API
## API
| # | AC | Request | Expected status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| A1 | AC1 | `GET /api/currencies` | 200 | `total` 4; `[{"code":"EUR","name":"Euro","minor_units":2},{"code":"GBP","name":"Pound sterling","minor_units":2},{"code":"JPY","name":"Japanese yen","minor_units":0},{"code":"USD","name":"US dollar","minor_units":2}]` | ✅ | |
| A2 | AC2 | `GET /api/price-books/1/prices` | 200 | `total` 11; `(product.sku, currency)` in order `CAB-CAT6A-50 USD, LIC-VPN-100 GBP, NET-SW48-POE USD, SRV-EDGE-02 EUR, SRV-R740-01 EUR, SRV-R740-01 USD, STO-NAS-24T EUR, SUP-PRM-1Y USD, SVC-INST-DAY JPY, SW-ERP-ENT USD, UPS-3KVA-RM USD` | ✅ | |
| A3 | AC2, AC3 | same, inspect `items[6]` | 200 | `{"id":6,"price_book_id":1,"product":{"id":6,"sku":"STO-NAS-24T","name":"NAS Appliance 24 TB, 4-bay","is_active":true},"currency":"EUR","list_price":"3150.4950","is_active":true,"deactivated_at":null}` | ✅ | |
| A4 | AC2, AC9 | same, inspect `items[4]` and `items[3]` | 200 | `items[4]`: `id` 11, `SRV-R740-01`, `EUR`, `"1150.0000"`, `is_active` false, `deactivated_at` not null. `items[3]`: `SRV-EDGE-02`, `product.is_active` false, price `is_active` true, `"745.2500"` | ✅ | |
| A5 | AC3 | same, inspect `items[8]` | 200 | `SVC-INST-DAY`, `JPY`, `"150000.0000"` | ✅ | |
| A6 | AC3 | `GET /api/price-books/5/prices` | 200 | `total` 5; `list_price` in order `"0.0050"` (CAB-CAT6A-50 USD), `"0.0049"` (LIC-VPN-100 USD), `"1234.5000"` (NET-SW48-POE JPY), `"99999999999999.9999"` (SRV-R740-01 USD), `"0.0000"` (SUP-PRM-1Y GBP); in the raw response text every `list_price` value is in double quotes | ✅ | |
| A7 | AC4 | `GET /api/price-books/99/prices` | 404 | `{"detail":"Price book 99 not found"}` | ✅ | |
| A8 | AC4 | `GET /api/price-books/6/prices` | 200 | `{"items":[],"total":0}` | ✅ | |
| A9 | AC4 | `GET /api/price-books/abc/prices` | 422 | `detail[0].loc` `["path","id"]` | ✅ | |
| A10 | AC5 | `GET /api/price-books` | 200 | `price_count` by name: Distributor 0, List 2025 2, List 2030 1, Partner (retired) 1, QA display cases 5, Standard 11 | ✅ | |
| A11 | AC5 | `GET /api/price-books/1` | 200 | `price_count` 11 | ✅ | |
| A12 | AC2 | `GET /api/price-books/2/prices`, `/3/prices`, `/4/prices` | 200 ×3 | book 2: `NET-SW48-POE USD "2299.0000"`, `SRV-R740-01 USD "1199.0000"`; book 3: `SRV-R740-01 USD "1299.0000"`; book 4: `SRV-R740-01 USD "999.0000"` | ✅ | |
| A13 | AC12 | `uv run python -m app.seed --reset` twice, then A2 and A6 | 200 | same as A2 and A6 (no duplicates, values still exact) | ✅ | |

A row added during the build:

| # | AC | Request | Expected status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| A14 | AC5 | `POST /api/price-books` with `{"name":"QA count","valid_from":"2027-01-01"}` | 201 | `price_count` 0. Re-seed with `--reset` afterwards | ✅ | |

## Backend / SQL
| # | AC | After step | Query | Expected | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| S1 | AC12 | Setup | `SELECT version_num FROM alembic_version;` | 1 row: `0006` (or the revision this slice created) | ✅ | |
| S2 | AC1 | Setup | `SELECT code, name, minor_units FROM currencies ORDER BY code;` | `('EUR', 'Euro', 2)`, `('GBP', 'Pound sterling', 2)`, `('JPY', 'Japanese yen', 0)`, `('USD', 'US dollar', 2)` | ✅ | |
| S3 | AC3, AC12 | Setup | `SELECT id, currency, list_price, typeof(list_price) FROM price_book_entries WHERE id IN (6, 8, 12, 13, 14, 15, 16) ORDER BY id;` | `(6, 'EUR', '3150.4950', 'text')`, `(8, 'JPY', '150000.0000', 'text')`, `(12, 'USD', '0.0050', 'text')`, `(13, 'USD', '0.0049', 'text')`, `(14, 'JPY', '1234.5000', 'text')`, `(15, 'USD', '99999999999999.9999', 'text')`, `(16, 'GBP', '0.0000', 'text')` (storage type per spike 014) | ✅ | |
| S4 | AC2, AC12 | Setup | `SELECT e.id, b.name, p.sku, e.currency, e.list_price, e.is_active FROM price_book_entries e JOIN price_books b ON b.id = e.price_book_id JOIN products p ON p.id = e.product_id WHERE e.price_book_id = 1 ORDER BY p.sku, e.currency;` | 11 rows matching the seed table; row 5 `(11, 'Standard', 'SRV-R740-01', 'EUR', '1150.0000', 0)` | ✅ | |
| S5 | AC5, AC12 | Setup | `SELECT b.name, COUNT(e.id) FROM price_books b LEFT JOIN price_book_entries e ON e.price_book_id = b.id GROUP BY b.id ORDER BY lower(b.name);` | `('Distributor', 0)`, `('List 2025', 2)`, `('List 2030', 1)`, `('Partner (retired)', 1)`, `('QA display cases', 5)`, `('Standard', 11)` (same as A10) | ✅ | |
| S6 | AC12 | A13 | `SELECT COUNT(*) FROM price_book_entries;` and `SELECT price_book_id, product_id, currency, COUNT(*) FROM price_book_entries GROUP BY 1, 2, 3 HAVING COUNT(*) > 1;` | `20` and no rows | ✅ | |
| S7 | AC12 | A13 | `SELECT COUNT(*) FROM price_book_entries e LEFT JOIN price_books b ON b.id = e.price_book_id LEFT JOIN products p ON p.id = e.product_id LEFT JOIN currencies c ON c.code = e.currency WHERE b.id IS NULL OR p.id IS NULL OR c.code IS NULL;` | `0` (no orphans) | ✅ | |
| S8 | AC9, AC12 | Setup | `SELECT COUNT(*) FROM price_book_entries WHERE (is_active = 1 AND deactivated_at IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL);` and `SELECT id FROM price_book_entries WHERE is_active = 0;` | `0` and `11` | ✅ | |
| S9 | AC12 | Setup | `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'price_book_entries' AND name = 'ux_price_book_entries_book_product_currency';` | 1 row | ✅ | |
| S10 | AC12 | Setup | `INSERT INTO price_book_entries (price_book_id, product_id, currency, list_price, is_active, created_at, updated_at) VALUES (1, 5, 'USD', '1.0000', 1, datetime('now'), datetime('now'));` then `SELECT COUNT(*) FROM price_book_entries;` | `UNIQUE constraint failed` error; count `20` | ✅ | |
| S11 | AC12 | A13 | `uv run python -m app.seed --reset --empty`, then `SELECT (SELECT COUNT(*) FROM price_book_entries), (SELECT COUNT(*) FROM price_books), (SELECT COUNT(*) FROM currencies);` | `(0, 0, 4)`. Then re-run `uv run python -m app.seed --reset` | ✅ | |
| S12 | AC6–AC8, AC10, AC11, AC13 | after the UI steps | `SELECT COUNT(*), MAX(updated_at) FROM price_book_entries;` | `20` and the same `MAX(updated_at)` as after Setup (the screens only read; display rounding never changes stored values: S3 still exact) | ✅ | Run after the UI rows, before the rename in U15 |
| S13 | AC12 | Setup | `INSERT INTO price_book_entries (price_book_id, product_id, currency, list_price, is_active, created_at, updated_at) VALUES (6, 1, 'USD', '-1.0000', 1, datetime('now'), datetime('now'));` then `SELECT COUNT(*) FROM price_book_entries;` | `CHECK constraint failed: ck_price_book_entries_list_price_nonneg` error; count `20` | ✅ | |
| S14 | AC3, AC12 | Setup | `SELECT type FROM pragma_table_info('price_book_entries') WHERE name = 'list_price';` and `SELECT sql LIKE '%ck_price_book_entries_list_price_nonneg%CHECK (list_price >= 0)%' FROM sqlite_master WHERE type = 'table' AND name = 'price_book_entries';` and `SELECT COUNT(*) FROM price_book_entries WHERE typeof(list_price) <> 'text' OR list_price LIKE '-%';` | `VARCHAR(24)`, `1` and `0` | ✅ | |
| S15 | AC3, AC12 | Setup, **Postgres run only** (psql, setup as in slice 010) | `SELECT table_name, column_name, data_type, numeric_precision, numeric_scale FROM information_schema.columns WHERE table_schema = 'public' AND data_type IN ('numeric','real','double precision') ORDER BY 1, 2;` then `SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_price_book_entries_list_price_nonneg';` then `SELECT id, list_price, pg_typeof(list_price) FROM price_book_entries WHERE id IN (6, 15) ORDER BY id;` | 1 row: `price_book_entries`, `list_price`, `numeric`, 18, 4; then `CHECK ((list_price >= (0)::numeric))`; then 6, `3150.4950`, `numeric` and 15, `99999999999999.9999`, `numeric` | ✅ | Run on a temporary Postgres 17 container, since removed |
