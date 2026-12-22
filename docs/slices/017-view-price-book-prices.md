---
id: 017
type: story
epic: Price books
title: View the prices of a price book (currencies, Money and exact-value display)
status: committed
approved_on: 2026-12-22
jira: PLAY-95
jira_epic: PLAY-91
depends_on: [001, 002, 014, 015]
---

> **Build order (Price books epic):** 014 (spike) → 015 → 016 → **017** → 018 → 019 → 020 → 021 → 022 → 023. First slice that stores and shows money: it applies spike 014's recommendation (`docs/spikes/014-exact-money.md`: column type, Pydantic money type, QA SQL idiom, formatting). The spike confirmed this spec's assumptions (TEXT storage on SQLite, `SELECT list_price` returns e.g. `3150.4950`, minor units from `GET /api/currencies`); its "Impact on dependent specs" and the human's decisions of 2026-12-17 are applied below.

## User story
As a **pricing manager**, I want to open a price book and see each product's list price with its currency, displayed with the currency's decimals and the exact stored value on hover or keyboard focus, so that I can check what we charge before anything is priced or quoted.

## Acceptance criteria
- **AC1 (currencies API):** `GET /api/currencies` → `200 {"items": [...], "total": 4}` sorted by code: `EUR` "Euro" 2, `GBP` "Pound sterling" 2, `JPY` "Japanese yen" 0, `USD` "US dollar" 2 (`code`, `name`, `minor_units`).
- **AC2 (prices API):** `GET /api/price-books/1/prices` → `200` with `total: 11` and the Standard prices ordered by product SKU, then currency code: `CAB-CAT6A-50 USD`, `LIC-VPN-100 GBP`, `NET-SW48-POE USD`, `SRV-EDGE-02 EUR`, `SRV-R740-01 EUR`, `SRV-R740-01 USD`, `STO-NAS-24T EUR`, `SUP-PRM-1Y USD`, `SVC-INST-DAY JPY`, `SW-ERP-ENT USD`, `UPS-3KVA-RM USD`. Each item has `id`, `price_book_id`, `product {id, sku, name, is_active}`, `currency`, `list_price` (string, always 4 decimals), `is_active`, `created_at`, `updated_at`, `deactivated_at`. Inactive prices (`SRV-R740-01 EUR`, id 11) are included.
- **AC3 (exact values, never rounded):** `list_price` is returned exactly as stored, with 4 decimals: Standard `STO-NAS-24T EUR` = `"3150.4950"`, `SVC-INST-DAY JPY` = `"150000.0000"`; QA display cases (book 5) = `"0.0050"`, `"0.0049"`, `"1234.5000"`, `"99999999999999.9999"`, `"0.0000"`. No JSON number appears anywhere in the response for a price.
- **AC4 (404 / empty):** `GET /api/price-books/99/prices` → `404 {"detail": "Price book 99 not found"}`; `GET /api/price-books/6/prices` (Distributor) → `200 {"items": [], "total": 0}`.
- **AC5 (price count):** `GET /api/price-books` and `GET /api/price-books/{id}` gain `price_count` (all prices of the book, active and inactive): Standard 11, QA display cases 5, List 2025 2, List 2030 1, Partner (retired) 1, Distributor 0. The list screen gains a right-aligned column PRICES with these numbers.
- **AC6 (open a book):** Given `/price-books`, When I click the row "Standard" (or focus it with the arrow keys and press Enter), Then `/price-books/1` opens with a link "← Price books", the H1 "Standard", the status badge "Active", the line "Valid 2026-01-01 → open-ended · Current", the count "11 prices" and a table labelled "Prices" with columns SKU, PRODUCT, LIST PRICE, CUR, STATUS in the AC2 order. The stepper keeps "02 Price books" as current.
- **AC7 (money display):** LIST PRICE is right-aligned, DM Mono, tabular figures, formatted with the currency's minor units from `GET /api/currencies` (2 decimals, 0 for JPY), rounded half-up **for display only**; CUR shows the ISO code. The Standard rows display exactly as in Pricing examples table 1 (e.g. `3,150.50` EUR, `150,000` JPY, `1,249.99` USD).
- **AC8 (hidden precision):** When the exact value has more digits than the display shows (any non-zero digit after the currency's minor units), the value has a dotted underline and a tooltip "`<exact, grouped> <currency> exact`" that opens on **hover and on keyboard focus** (arrow keys inside the table), closes on Escape, and is also exposed to screen readers in a visually-hidden text. Values whose display equals the exact value have no underline and no tooltip. The page shows the hint "Dotted underline: hover or focus for the exact value" only when at least one marker is present. QA display cases (book 5) display exactly as in Pricing examples table 2.
- **AC9 (inactive product, inactive price):** Rows of an inactive product (`SRV-EDGE-02`, `UPS-3KVA-RM`) show the product name followed by the text "· inactive product" (muted, text not colour only). An inactive price (`SRV-R740-01 EUR`) shows the status badge "Inactive"; active prices show "Active".
- **AC10 (empty book):** `/price-books/6` (Distributor) shows the H1 "Distributor", "0 prices" and the empty state "No prices yet" with the sentence "Prices you add to this price book will appear here." (no button in this slice; "+ Add price" arrives in 018).
- **AC11 (not found):** `/price-books/99` and `/price-books/abc` show the error state "Price book not found" with a button "Back to price books" (→ `/price-books`). A failed load shows "Could not load prices" with "Retry" (`role="alert"`).
- **AC12 (seed integrity):** After `seed --reset` (twice): 4 currencies, 20 prices with the ids, books, products, currencies, values and flags of the seed table, every value stored **exactly** (incl. `99999999999999.9999`), no orphan price (book, product, currency all exist), no duplicate `(price_book_id, product_id, currency)`. The database rejects a negative `list_price` (CHECK `ck_price_book_entries_list_price_nonneg`).
- **AC13 (accessibility):** axe reports 0 violations on `/price-books/1` and `/price-books/5` in the 4 theme/density combinations and on the empty `/price-books/6`; the price table is one Tab stop; every precision tooltip is reachable with the arrow keys and has a visible focus ring; precision triggers are at least 24 px high.

## Pricing examples
Display formatting of **stored** list prices (no pricing step runs here; the pricing engine's single rounding at the final line total is the Pricing epic).

**Table 1: Standard (book 1)**
| Case | Inputs (stored `list_price`, currency) | Expected breakdown (display rule) | Net (shown) |
|---|---|---|---|
| Exact at 2 dp | `129.9000` USD | 2 decimals, no marker | `129.90` USD |
| Grouping | `2399.9900` USD | 2 decimals, thousands separator, no marker | `2,399.99` USD |
| Hidden precision, half-up | `3150.4950` EUR | 3150.4950 → 3150.50 (half-up), marker, tooltip `3,150.4950 EUR exact` | `3,150.50` EUR |
| Zero-decimal currency | `150000.0000` JPY | 0 decimals, no marker | `150,000` JPY |
| Inactive price | `1150.0000` EUR | same rules; badge Inactive | `1,150.00` EUR |

**Table 2: QA display cases (book 5): rounding edge cases**
| Case | Inputs | Expected breakdown | Net (shown) |
|---|---|---|---|
| Half-up edge | `0.0050` USD | 0.0050 → 0.01, marker, tooltip `0.0050 USD exact` | `0.01` USD |
| Round-down edge | `0.0049` USD | 0.0049 → 0.00, marker, tooltip `0.0049 USD exact` | `0.00` USD |
| JPY half-up | `1234.5000` JPY | 1234.5 → 1235, marker, tooltip `1,234.5000 JPY exact` | `1,235` JPY |
| Max precision (proves no float) | `99999999999999.9999` USD | → 100000000000000.00, marker, tooltip `99,999,999,999,999.9999 USD exact` | `100,000,000,000,000.00` USD |
| Zero | `0.0000` GBP | 2 decimals, no marker | `0.00` GBP |

## Data model changes
Migration `0006_price_book_entries` (next free revision at build time). Both tables get row level security on Postgres (010 guard).

`currencies` (reference data, seeded; no API to change it)
| Column | Type | Notes |
|---|---|---|
| `code` | CHAR(3) PK | ISO 4217, upper case |
| `name` | VARCHAR(40) NOT NULL | |
| `minor_units` | SMALLINT NOT NULL | `CHECK (minor_units BETWEEN 0 AND 4)`; 2 for EUR/GBP/USD, 0 for JPY. Used for display now and by the pricing engine's final rounding later |

`price_book_entries` (a "price")
| Column | Type | Notes |
|---|---|---|
| `id` | INTEGER PK | |
| `price_book_id` | INTEGER NOT NULL FK → `price_books.id` | indexed |
| `product_id` | INTEGER NOT NULL FK → `products.id` | |
| `currency` | CHAR(3) NOT NULL FK → `currencies.code` | |
| `list_price` | `Money` type (`backend/app/money.py`, spike 014): `NUMERIC(18, 4)` on Postgres, `VARCHAR(24)` canonical text (`ddd.dddd`) on SQLite | NOT NULL; `CHECK (list_price >= 0)` named `ck_price_book_entries_list_price_nonneg`, in the model (`__table_args__`) **and** the migration, plus API validation (018); never rounded on write; negative zero is written as `0.0000` |
| `is_active` | BOOLEAN NOT NULL DEFAULT true | soft delete (slice 020) |
| `created_at` / `updated_at` | DATETIME NOT NULL | UTC |
| `deactivated_at` | DATETIME NULL | current state only |

- Unique `ux_price_book_entries_book_product_currency` on `(price_book_id, product_id, currency)`, across active **and** inactive prices (a retired price is reactivated, not duplicated; see 018/020).
- The money-type guard (`test_money_type_guard`) is replaced by the spike's `money_type_problems`: it unwraps `TypeDecorator`s and `with_variant` alternatives, rejects Float/REAL/DOUBLE, any `Numeric` other than (18, 4), and any `Numeric` that is not `Money`; plus unit tests of the guard itself on a synthetic `MetaData` (Float and `Numeric(10, 2)` caught).
- **Migration is hand-edited** after autogenerate (which renders `money.Money(precision=18, scale=4)` without an import) to the frozen form `sa.Column("list_price", sa.Numeric(precision=18, scale=4).with_variant(sa.String(length=24), "sqlite"), nullable=False)` plus `sa.CheckConstraint("list_price >= 0", name="ck_price_book_entries_list_price_nonneg")`. It never imports `app.money`; a pytest fails if any migration file contains `app.money` or `money.Money(`.
- **Postgres test update (spike 014 Q4):** `backend/tests/test_postgres.py::test_head_and_functional_index` asserts head `"0004"` and zero `numeric` columns today. This slice updates it: the head becomes this slice's revision, and the assertion becomes "only `price_book_entries.list_price` is `numeric` with `numeric_precision` 18 and `numeric_scale` 4; no `real` / `double precision` column". The same change applies to slice 010's QA step S7 (expected: 1 row `price_book_entries | list_price | numeric | 18 | 4`); the build updates that step's expected result.
- SQL on `list_price` (spike 014 Q6): only `=` is safe on SQLite (text semantics); never filter with `>`/`<`, order or aggregate (`MAX`, `SUM`) `list_price` in SQL. This slice orders by SKU and currency only.
- Entries reference the product **id**: after a SKU or name change (005) the price shows the new SKU/name.

### Seed additions (`backend/app/seed.py`)
- Currencies: `EUR Euro 2`, `GBP Pound sterling 2`, `JPY Japanese yen 0`, `USD US dollar 2` (upserted, never deleted by `--reset`).
- Prices (fixed ids; `--reset` deletes prices before price books; `--empty` loads none; Postgres `_fix_sequences` also covers `price_book_entries`). Inactive rows get `deactivated_at` = seed time. Prices are inserted as `Decimal("…")`, never strings or floats (the `Money` type rejects anything else).

| id | book | product (id, SKU) | currency | list_price | is_active |
|---|---|---|---|---|---|
| 1 | 1 Standard | 1 CAB-CAT6A-50 | USD | 129.9000 | yes |
| 2 | 1 Standard | 2 LIC-VPN-100 | GBP | 899.0000 | yes |
| 3 | 1 Standard | 3 NET-SW48-POE | USD | 2399.9900 | yes |
| 4 | 1 Standard | 4 SRV-EDGE-02 (inactive product) | EUR | 745.2500 | yes |
| 5 | 1 Standard | 5 SRV-R740-01 | USD | 1250.0000 | yes |
| 6 | 1 Standard | 6 STO-NAS-24T | EUR | 3150.4950 | yes |
| 7 | 1 Standard | 7 SUP-PRM-1Y | USD | 499.0000 | yes |
| 8 | 1 Standard | 8 SVC-INST-DAY | JPY | 150000.0000 | yes |
| 9 | 1 Standard | 9 SW-ERP-ENT | USD | 1890.0000 | yes |
| 10 | 1 Standard | 10 UPS-3KVA-RM (inactive product) | USD | 1249.9900 | yes |
| 11 | 1 Standard | 5 SRV-R740-01 | EUR | 1150.0000 | **no** |
| 12 | 5 QA display cases | 1 CAB-CAT6A-50 | USD | 0.0050 | yes |
| 13 | 5 QA display cases | 2 LIC-VPN-100 | USD | 0.0049 | yes |
| 14 | 5 QA display cases | 3 NET-SW48-POE | JPY | 1234.5000 | yes |
| 15 | 5 QA display cases | 5 SRV-R740-01 | USD | 99999999999999.9999 | yes |
| 16 | 5 QA display cases | 7 SUP-PRM-1Y | GBP | 0.0000 | yes |
| 17 | 2 List 2025 | 3 NET-SW48-POE | USD | 2299.0000 | yes |
| 18 | 2 List 2025 | 5 SRV-R740-01 | USD | 1199.0000 | yes |
| 19 | 3 List 2030 | 5 SRV-R740-01 | USD | 1299.0000 | yes |
| 20 | 4 Partner (retired) | 5 SRV-R740-01 | USD | 999.0000 | yes |

Distributor (book 6) has no prices.

## API contract

`GET /api/currencies` → `200`
```json
{ "items": [ { "code": "EUR", "name": "Euro", "minor_units": 2 }, { "code": "GBP", "name": "Pound sterling", "minor_units": 2 },
             { "code": "JPY", "name": "Japanese yen", "minor_units": 0 }, { "code": "USD", "name": "US dollar", "minor_units": 2 } ],
  "total": 4 }
```

`GET /api/price-books/{id}/prices` → `200`
```json
{
  "items": [
    { "id": 6, "price_book_id": 1,
      "product": { "id": 6, "sku": "STO-NAS-24T", "name": "NAS Appliance 24 TB, 4-bay", "is_active": true },
      "currency": "EUR", "list_price": "3150.4950", "is_active": true,
      "created_at": "2026-12-17T09:00:00Z", "updated_at": "2026-12-17T09:00:00Z", "deactivated_at": null }
  ],
  "total": 11
}
```
- `list_price` is serialised by spike 014's `MoneyOut` (`PlainSerializer`, always plain notation with 4 decimals, e.g. `Decimal(150000)` → `"150000.0000"`, never `"1E+3"` or `-0.0000`, never a JSON number).
- Order: `products.sku` asc, then `currency` asc. No query parameters (no sorting by price; see Open questions).
- Unknown book → `404 {"detail": "Price book 99 not found"}`; non-integer id → `422`.
- `GET /api/price-books` and `GET /api/price-books/{id}` items gain `"price_count": 11` (additive).

## UI

```
| ( 01 Catalog )--( 02 Price books / 6 price books )- -( 03 Pricing )                                  |
| ← Price books                                                                                         |
| Standard (Active)   Valid 2026-01-01 → open-ended · Current      11 prices                           |
| Dotted underline: hover or focus for the exact value                                                 |
| SKU ↑         | PRODUCT                                        |      LIST PRICE | CUR | STATUS     |   |
| CAB-CAT6A-50  | Cat6A Patch Cable, 50-pack                     |          129.90 | USD | (Active)   |   |
| SRV-EDGE-02   | Edge Compute Node, fanless · inactive product  |          745.25 | EUR | (Active)   |   |
| SRV-R740-01   | Rack Server R740, 2x Xeon Silver, 128 GB       |        1,150.00 | EUR | (Inactive) |   |
| STO-NAS-24T   | NAS Appliance 24 TB, 4-bay                     |        3,150.50 | EUR | (Active)   |   |
|               |                                                       ┈┈┈┈┈┈┈ [3,150.4950 EUR exact]      |
```
- Route `/price-books/:id`; the list rows become actionable (RAC `onRowAction`, click or Enter). Back link "← Price books" (`data-testid="back-to-price-books"`, React Router `Link`). Header: H1 = book name, status badge, validity line (`data-testid="validity-line"`: "Valid <from> → <to or 'open-ended'> · <Current|Upcoming|Expired>"), count `price-count`.
- Price table per style guide §4.3, fixed order (static "↑" on SKU, `aria-sort="ascending"`, no sorting): `aria-label="Prices"`, `data-testid="price-table"`, rows `price-row-<id>`, SKU row header (mono), PRODUCT (truncate with `title`), LIST PRICE (`Money`), CUR (mono 11px `textMuted`), STATUS badge. Column order per §4.3 (identifier, name, money, currency, status). LIST PRICE must show `100,000,000,000,000.00` without truncation at 1280 px: frontend-dev adds the needed width token (e.g. `size.colPriceWide`) to style guide §3.8.
- **New shared components** (style guide §4.6, first built here): `Money` (props: API string + currency + minor units; formats, never parses to a number) and `PrecisionValue` (RAC `TooltipTrigger delay=0 closeDelay=0` + `Focusable`, `data-testid="precision-trigger"`, visually-hidden ", exact value 3,150.4950 EUR"). Minor units come from `GET /api/currencies` (one cached query), never from `Intl` `resolvedOptions()`.
- **Formatting (spike 014, decided):** `Money` and `PrecisionValue` call one string-only formatter module `frontend/src/lib/money.ts` (port of the spike's `fmt.mjs` to strict TS): `formatMoney(exact, n)` (half-up on the first dropped digit with carry, `en-US` grouping), `formatExact(exact)` (tooltip text, e.g. `3,150.4950`) and `hasHiddenPrecision(exact, n)` (the AC8 marker rule: any non-zero digit after the first `n` decimals). No `Number()`, `parseFloat` or `Intl` for money in app code. `Intl.NumberFormat` is used only as a **test oracle**: a Vitest test compares `formatMoney` with `Intl.NumberFormat("en-US", {minimumFractionDigits: n, maximumFractionDigits: n}).format(<string>)` in Node on the Pricing examples cases plus a generated table. Style guide §4.6 already records this.
- Hint line `data-testid="precision-hint"` only when a marker is on the page.
- States: loading skeleton ("Loading prices"), error "Could not load prices" + Retry, not found "Price book not found" + "Back to price books", empty "No prices yet".
- List screen (015) gains PRICES (right-aligned mono count, `size.colCount`).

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
App: http://localhost:5173/price-books · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. The SQL rows use spike 014's QA SQL idiom: `SELECT list_price, typeof(list_price)` returns the exact 4-decimal text and `text` (e.g. `3150.4950|text`). **Do not use** `printf('%.4f', list_price)` (it goes through a float and prints `100000000000000.0000` for `99999999999999.9999`) or arithmetic such as `list_price + 0` / `SUM(list_price)` as a check. On Postgres (`psql`, setup as in slice 010) use `pg_typeof(list_price)` instead of `typeof(list_price)`: the same values with `numeric` in place of `text` (e.g. `3150.4950 | numeric`).

Without the `sqlite3` tool, run each query from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`, one statement at a time. The expected results below are written the way it prints them, as tuples (one row per line).

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `GET /api/currencies` | 200 | `total` 4; `[{"code":"EUR","name":"Euro","minor_units":2},{"code":"GBP","name":"Pound sterling","minor_units":2},{"code":"JPY","name":"Japanese yen","minor_units":0},{"code":"USD","name":"US dollar","minor_units":2}]` |
| A2 | AC2 | `GET /api/price-books/1/prices` | 200 | `total` 11; `(product.sku, currency)` in order `CAB-CAT6A-50 USD, LIC-VPN-100 GBP, NET-SW48-POE USD, SRV-EDGE-02 EUR, SRV-R740-01 EUR, SRV-R740-01 USD, STO-NAS-24T EUR, SUP-PRM-1Y USD, SVC-INST-DAY JPY, SW-ERP-ENT USD, UPS-3KVA-RM USD` |
| A3 | AC2, AC3 | same, inspect `items[6]` | 200 | `{"id":6,"price_book_id":1,"product":{"id":6,"sku":"STO-NAS-24T","name":"NAS Appliance 24 TB, 4-bay","is_active":true},"currency":"EUR","list_price":"3150.4950","is_active":true,"deactivated_at":null}` |
| A4 | AC2, AC9 | same, inspect `items[4]` and `items[3]` | 200 | `items[4]`: `id` 11, `SRV-R740-01`, `EUR`, `"1150.0000"`, `is_active` false, `deactivated_at` not null. `items[3]`: `SRV-EDGE-02`, `product.is_active` false, price `is_active` true, `"745.2500"` |
| A5 | AC3 | same, inspect `items[8]` | 200 | `SVC-INST-DAY`, `JPY`, `"150000.0000"` |
| A6 | AC3 | `GET /api/price-books/5/prices` | 200 | `total` 5; `list_price` in order `"0.0050"` (CAB-CAT6A-50 USD), `"0.0049"` (LIC-VPN-100 USD), `"1234.5000"` (NET-SW48-POE JPY), `"99999999999999.9999"` (SRV-R740-01 USD), `"0.0000"` (SUP-PRM-1Y GBP); in the raw response text every `list_price` value is in double quotes |
| A7 | AC4 | `GET /api/price-books/99/prices` | 404 | `{"detail":"Price book 99 not found"}` |
| A8 | AC4 | `GET /api/price-books/6/prices` | 200 | `{"items":[],"total":0}` |
| A9 | AC4 | `GET /api/price-books/abc/prices` | 422 | `detail[0].loc` `["path","id"]` |
| A10 | AC5 | `GET /api/price-books` | 200 | `price_count` by name: Distributor 0, List 2025 2, List 2030 1, Partner (retired) 1, QA display cases 5, Standard 11 |
| A11 | AC5 | `GET /api/price-books/1` | 200 | `price_count` 11 |
| A12 | AC2 | `GET /api/price-books/2/prices`, `/3/prices`, `/4/prices` | 200 ×3 | book 2: `NET-SW48-POE USD "2299.0000"`, `SRV-R740-01 USD "1199.0000"`; book 3: `SRV-R740-01 USD "1299.0000"`; book 4: `SRV-R740-01 USD "999.0000"` |
| A13 | AC12 | `uv run python -m app.seed --reset` twice, then A2 and A6 | 200 | same as A2 and A6 (no duplicates, values still exact) |

A row added during the build:

| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A14 | AC5 | `POST /api/price-books` with `{"name":"QA count","valid_from":"2027-01-01"}` | 201 | `price_count` 0. Re-seed with `--reset` afterwards |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC12 | Setup | `SELECT version_num FROM alembic_version;` | 1 row: `0006` (or the revision this slice created) |
| S2 | AC1 | Setup | `SELECT code, name, minor_units FROM currencies ORDER BY code;` | `('EUR', 'Euro', 2)`, `('GBP', 'Pound sterling', 2)`, `('JPY', 'Japanese yen', 0)`, `('USD', 'US dollar', 2)` |
| S3 | AC3, AC12 | Setup | `SELECT id, currency, list_price, typeof(list_price) FROM price_book_entries WHERE id IN (6, 8, 12, 13, 14, 15, 16) ORDER BY id;` | `(6, 'EUR', '3150.4950', 'text')`, `(8, 'JPY', '150000.0000', 'text')`, `(12, 'USD', '0.0050', 'text')`, `(13, 'USD', '0.0049', 'text')`, `(14, 'JPY', '1234.5000', 'text')`, `(15, 'USD', '99999999999999.9999', 'text')`, `(16, 'GBP', '0.0000', 'text')` (storage type per spike 014) |
| S4 | AC2, AC12 | Setup | `SELECT e.id, b.name, p.sku, e.currency, e.list_price, e.is_active FROM price_book_entries e JOIN price_books b ON b.id = e.price_book_id JOIN products p ON p.id = e.product_id WHERE e.price_book_id = 1 ORDER BY p.sku, e.currency;` | 11 rows matching the seed table; row 5 `(11, 'Standard', 'SRV-R740-01', 'EUR', '1150.0000', 0)` |
| S5 | AC5, AC12 | Setup | `SELECT b.name, COUNT(e.id) FROM price_books b LEFT JOIN price_book_entries e ON e.price_book_id = b.id GROUP BY b.id ORDER BY lower(b.name);` | `('Distributor', 0)`, `('List 2025', 2)`, `('List 2030', 1)`, `('Partner (retired)', 1)`, `('QA display cases', 5)`, `('Standard', 11)` (same as A10) |
| S6 | AC12 | A13 | `SELECT COUNT(*) FROM price_book_entries;` and `SELECT price_book_id, product_id, currency, COUNT(*) FROM price_book_entries GROUP BY 1, 2, 3 HAVING COUNT(*) > 1;` | `20` and no rows |
| S7 | AC12 | A13 | `SELECT COUNT(*) FROM price_book_entries e LEFT JOIN price_books b ON b.id = e.price_book_id LEFT JOIN products p ON p.id = e.product_id LEFT JOIN currencies c ON c.code = e.currency WHERE b.id IS NULL OR p.id IS NULL OR c.code IS NULL;` | `0` (no orphans) |
| S8 | AC9, AC12 | Setup | `SELECT COUNT(*) FROM price_book_entries WHERE (is_active = 1 AND deactivated_at IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL);` and `SELECT id FROM price_book_entries WHERE is_active = 0;` | `0` and `11` |
| S9 | AC12 | Setup | `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'price_book_entries' AND name = 'ux_price_book_entries_book_product_currency';` | 1 row |
| S10 | AC12 | Setup | `INSERT INTO price_book_entries (price_book_id, product_id, currency, list_price, is_active, created_at, updated_at) VALUES (1, 5, 'USD', '1.0000', 1, datetime('now'), datetime('now'));` then `SELECT COUNT(*) FROM price_book_entries;` | `UNIQUE constraint failed` error; count `20` |
| S11 | AC12 | A13 | `uv run python -m app.seed --reset --empty`, then `SELECT (SELECT COUNT(*) FROM price_book_entries), (SELECT COUNT(*) FROM price_books), (SELECT COUNT(*) FROM currencies);` | `(0, 0, 4)`. Then re-run `uv run python -m app.seed --reset` |
| S12 | AC6–AC8, AC10, AC11, AC13 | after the UI steps | `SELECT COUNT(*), MAX(updated_at) FROM price_book_entries;` | `20` and the same `MAX(updated_at)` as after Setup (the screens only read; display rounding never changes stored values: S3 still exact) |
| S13 | AC12 | Setup | `INSERT INTO price_book_entries (price_book_id, product_id, currency, list_price, is_active, created_at, updated_at) VALUES (6, 1, 'USD', '-1.0000', 1, datetime('now'), datetime('now'));` then `SELECT COUNT(*) FROM price_book_entries;` | `CHECK constraint failed: ck_price_book_entries_list_price_nonneg` error; count `20` |
| S14 | AC3, AC12 | Setup | `SELECT type FROM pragma_table_info('price_book_entries') WHERE name = 'list_price';` and `SELECT sql LIKE '%ck_price_book_entries_list_price_nonneg%CHECK (list_price >= 0)%' FROM sqlite_master WHERE type = 'table' AND name = 'price_book_entries';` and `SELECT COUNT(*) FROM price_book_entries WHERE typeof(list_price) <> 'text' OR list_price LIKE '-%';` | `VARCHAR(24)`, `1` and `0` |
| S15 | AC3, AC12 | Setup, **Postgres run only** (psql, setup as in slice 010) | `SELECT table_name, column_name, data_type, numeric_precision, numeric_scale FROM information_schema.columns WHERE table_schema = 'public' AND data_type IN ('numeric','real','double precision') ORDER BY 1, 2;` then `SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_price_book_entries_list_price_nonneg';` then `SELECT id, list_price, pg_typeof(list_price) FROM price_book_entries WHERE id IN (6, 15) ORDER BY id;` | 1 row: `price_book_entries`, `list_price`, `numeric`, 18, 4; then `CHECK ((list_price >= (0)::numeric))`; then 6, `3150.4950`, `numeric` and 15, `99999999999999.9999`, `numeric` |

### UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC5 | Open `http://localhost:5173/price-books` | New column PRICES, right-aligned: Distributor 0, List 2025 2, List 2030 1, Partner (retired) 1, QA display cases 5, Standard 11 |
| U2 | AC6 | Click the row "Standard" | URL `/price-books/1`; link "← Price books"; H1 "Standard", badge "Active"; "Valid 2026-01-01 → open-ended · Current"; "11 prices"; columns SKU, PRODUCT, LIST PRICE, CUR, STATUS; stepper 02 still current |
| U3 | AC7 | Read the LIST PRICE / CUR columns top to bottom | `129.90 USD`, `899.00 GBP`, `2,399.99 USD`, `745.25 EUR`, `1,150.00 EUR`, `1,250.00 USD`, `3,150.50 EUR`, `499.00 USD`, `150,000 JPY`, `1,890.00 USD`, `1,249.99 USD`; numbers right-aligned in the mono font |
| U4 | AC8 | Hover `3,150.50` (STO-NAS-24T) | Dotted underline; tooltip "3,150.4950 EUR exact"; no other Standard value has a dotted underline; hint "Dotted underline: hover or focus for the exact value" above the table |
| U5 | AC8 | Tab into the table, use the arrow keys to reach the `3,150.50` cell, then press Escape | The tooltip opens on focus (visible focus ring) and closes on Escape |
| U6 | AC9 | Look at SRV-EDGE-02, UPS-3KVA-RM and the SRV-R740-01 EUR row | Names end with "· inactive product" for SRV-EDGE-02 and UPS-3KVA-RM; SRV-R740-01 EUR has the badge "Inactive", all others "Active" |
| U7 | AC8 | Click "← Price books", open "QA display cases" | Rows: `0.01 USD`, `0.00 USD`, `1,235 JPY`, `100,000,000,000,000.00 USD`, `0.00 GBP`; the first four have a dotted underline, `0.00 GBP` has none; the long value is fully visible (not cut) |
| U8 | AC8 | Hover each of the four underlined values | Tooltips "0.0050 USD exact", "0.0049 USD exact", "1,234.5000 JPY exact", "99,999,999,999,999.9999 USD exact" |
| U9 | AC6 | On `/price-books`, Tab into the table, arrow down to "List 2025", press Enter | `/price-books/2`: "Valid 2025-01-01 → 2025-12-31 · Expired"; `2,299.00 USD`, `1,199.00 USD` |
| U10 | AC6 | Open `/price-books/3` and `/price-books/4` | "Valid 2030-01-01 → open-ended · Upcoming" with `1,299.00 USD`; "Partner (retired)" with badge "Inactive", "Current", `999.00 USD` |
| U11 | AC10 | Open `http://localhost:5173/price-books/6` | H1 "Distributor", "0 prices", empty state "No prices yet" / "Prices you add to this price book will appear here.", no button, no precision hint |
| U12 | AC11 | Open `/price-books/99`, then `/price-books/abc` | "Price book not found" with "Back to price books"; the button goes to `/price-books` |
| U13 | AC11 | Open `/price-books/1`, stop the API, reload | "Could not load prices" with "Retry"; start the API, "Retry" shows the 11 rows |
| U14 | AC13 | Run the **axe DevTools** extension on `/price-books/1`, `/price-books/5` (4 theme/density combinations) and `/price-books/6` (automated: `vitest-axe`) | 0 violations |
| U15 | AC7 | In Catalog, edit `STO-NAS-24T`'s name to `NAS Appliance 24 TB, 4-bay, v2` (slice 005), then open `/price-books/1` | The STO-NAS-24T price row shows the new name (prices reference the product, not a copy). Re-seed afterwards |
| U16 | AC7 | Open DevTools › Network, reload `http://localhost:5173/price-books/1`, select the `currencies` request | One `GET /api/currencies` (200, `minor_units` JPY 0, others 2, as S2); the `SVC-INST-DAY` row shows `150,000` (0 decimals) and the USD/EUR/GBP rows 2 decimals, matching those `minor_units`. On the dev server each request also shows once as "(canceled)" (React StrictMode): ignore those |

Rows added during the build:

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U17 | AC6 | On `/price-books`, Tab into the table, arrow down to "List 2025", press Enter, then press Tab | Focus is on the title "List 2025" when the page opens (visible focus ring), so Tab goes straight into the price table |
| U18 | AC6 | On `/price-books`, click "+ New price book", type `QA draft` in Name, click the row "Standard". Click "Keep editing", click the row again, click "Discard" | Dialog "Discard the new price book?" with the focus on "Keep editing". "Keep editing" keeps `QA draft` and the panel; "Discard" opens `/price-books/1`. With an empty form, a row click opens the book at once |
| U19 | AC11 | Open `/price-books/1.5`, `/price-books/-1` and `/price-books/0` with DevTools › Network open | "Price book not found" each time; no request to `/api/price-books/…` for that id |

For automated tests: the tooltip library ignores a hover when it is the first mouse event on the page. Move the mouse somewhere else first, then hover the value.

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] Spike 014 pieces in place: `backend/app/money.py` (`Money`, incl. a unit test that negative zero is written as `0.0000`), `MoneyOut`, the new money-type guard with its own unit tests, the hand-edited frozen migration with the CHECK, the "no migration imports `app.money`" test, and `frontend/src/lib/money.ts` with its Vitest `Intl` oracle test
- [ ] `backend/tests/test_postgres.py::test_head_and_functional_index` updated (new head; exactly `price_book_entries.list_price` is `numeric(18, 4)`, no `real` / `double precision`) and green against Postgres; slice 010's QA step S7 expected result updated to match
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Adding (018), changing (019), deactivating/reactivating (020) prices; looking up a price for a date (023).
- Sorting, searching or filtering prices; sorting by price across currencies (backlog note question 1).
- Currency management screens; currency conversion (never).
- Volume tiers, discounts, markups, the `PriceBreakdown` waterfall (Pricing epic).
- Any price column in the catalog.

## Open questions
Proposed defaults in bold. Nothing is decided until Gate 1.
1. **Currency list for the MVP:** EUR, GBP, JPY, USD only (backlog note question 3). Default: **these four**, seeded, no UI to manage them.
2. **Zero prices allowed** (backlog note question 2; seed row 16 `0.0000 GBP` assumes yes). Default: **yes** (free items, e.g. bundled cables). If no, row 16 is dropped and 018 rejects `"0"`.
3. **Sorting prices** (backlog note question 1): the table has a fixed order (SKU, then currency), so sorting across currencies doesn't arise yet. Default: **fixed order in this epic**; decide numeric-only vs currency-then-amount when a sort is requested.
4. **The "QA display cases" book is also seeded on staging** (by `staging reseed`), so its unrealistic values (e.g. `99,999,999,999,999.9999 USD`) are visible there. Default: **yes**, it makes the display rules testable online too.
5. **Minor units come from `GET /api/currencies`** (the DB, same source as the pricing engine's rounding), not from `Intl` `resolvedOptions()`. **Decided (spike 014, 2026-12-17):** currencies API; formatting by the string-only formatter `frontend/src/lib/money.ts`, `Intl` only as a test oracle. Style guide §4.6 updated.
6. **Inactive product marker** as the text "· inactive product" after the name (no new badge colour). Default: **yes**.
