# Price books epic: input notes (not a slice)

> Not a spec and not a slice. These are notes carried over from the retired draft `docs/slices/007-product-list-price.md`
> (Product catalog epic) to feed the future **Price books** epic. Nothing here is approved; `/spec` for the Price
> books epic must turn it into real slices and spikes.

## Decision that produced this note (by the human, Product catalog Gate 1 review)

**Prices live only in price books (option B).** Products carry **no** price, list price or currency. The catalog
(slices 002–008) shows no prices. The pricing engine's "List" step will read the list price from a price-book entry,
not from the product.

Consequences to keep in mind when specifying the Price books epic:
- The approved design artboard (`GraphiteBlue`) shows PRICE / CUR columns in the catalog table. That is now a
  deviation: the catalog has no price columns until (and unless) a price-book view adds them. Decide in the Price
  books epic whether the catalog ever shows a "standard" price-book price.
- The pricing engine needs price books (or a test fixture) before it can price anything; plan the epic order
  accordingly.
- Style-guide size tokens `size.colPrice`, `size.colCurrency`, `size.currencyField` already exist (style guide
  §3.8) and can be reused by the price-book entry table and form.
- `Money` + `PrecisionValue` (style guide §4.6) were going to be built in the old 007. They are now first needed by
  the Price books epic; build them in its first slice that shows money.

## Idea: `currencies` reference table

| Column | Type | Notes |
|---|---|---|
| `code` | CHAR(3) PK | ISO 4217, upper case |
| `name` | VARCHAR(40) NOT NULL | |
| `minor_units` | SMALLINT NOT NULL | 2 for EUR/GBP/USD, 0 for JPY; used by the pricing engine for the single final rounding |

Proposed rows: `EUR Euro 2`, `GBP Pound sterling 2`, `JPY Japanese yen 0`, `USD US dollar 2`.
Proposed endpoint: `GET /api/currencies` → items sorted by code. Unknown / lower-case code (`"XYZ"`, `"usd"`) →
`422` "Unsupported currency". No conversion ever (CLAUDE.md).

## Sample prices from the design-spike mock data

Useful as seed for a "Standard" price book (one currency per entry, as in the mock):

| SKU | Price | Currency |
|---|---|---|
| CAB-CAT6A-50 | 129.9000 | USD |
| LIC-VPN-100 | 899.0000 | GBP |
| NET-SW48-POE | 2399.9900 | USD |
| SRV-EDGE-02 | 745.2500 | EUR |
| SRV-R740-01 | 1250.0000 | USD |
| STO-NAS-24T | 3150.4950 | EUR |
| SUP-PRM-1Y | 499.0000 | USD |
| SVC-INST-DAY | 150000.0000 | JPY |
| SW-ERP-ENT | 1890.0000 | USD |
| UPS-3KVA-RM | 1249.9900 | USD |

## Decimal input rules (draft, reuse for price-book entry amounts)

API: string-encoded decimals, stored `Numeric(18, 4)`, never rounded on write, always returned with 4 decimals.

| Input | Result |
|---|---|
| missing | 422 "Price is required" |
| JSON number `1249.99` | 422 "Price must be a string, e.g. \"1249.99\"" |
| `"12.34567"` | 422 "At most 4 decimal places" |
| `"1,249.99"`, `"abc"`, `"1e3"`, `""` | 422 "Enter a number, e.g. 1249.99" |
| `"-5.00"` | 422 "Price cannot be negative" |
| `"100000000000000"` (15 integer digits) | 422 "At most 14 digits before the decimal point" |
| `"0"` | accepted, stored `0.0000` (if zero prices are allowed, see questions) |
| `"12.3456"`, `"99999999999999.9999"` | accepted, stored exactly |

Client validation: regex on the string (`^\d+(\.\d{1,4})?$`), never `parseFloat`; `inputMode="decimal"`.

## Display and rounding edge cases (display only; the stored value is never rounded)

Display rounds ROUND_HALF_UP to the currency's minor units, formatting the API **string** with
`Intl.NumberFormat('en-US', { minimumFractionDigits: n, maximumFractionDigits: n })` (superseded by spike 014: a
string-only formatter `frontend/src/lib/money.ts`, `n` from `GET /api/currencies`). A dotted underline + tooltip
"`<exact> <currency> exact`" (hover **and** keyboard focus, never `title`) appears only when the display differs from
the exact value.

| Case | Stored | Displayed | Marker / tooltip |
|---|---|---|---|
| Hidden precision, EUR | 3150.4950 EUR | 3,150.50 | yes, "3,150.4950 EUR exact" |
| Zero-decimal currency | 150000.0000 JPY | 150,000 | no |
| Exact at 2 dp | 1249.9900 USD | 1,249.99 | no |
| Half-up rounding edge | 0.0050 USD | 0.01 | yes, "0.0050 USD exact" |
| Round-down edge | 0.0049 USD | 0.00 | yes, "0.0049 USD exact" |
| JPY half-up | 1234.5000 JPY | 1,235 | yes, "1,234.5000 JPY exact" |
| Max precision (proves no float) | 99999999999999.9999 USD | 100,000,000,000,000.00 | yes, "99,999,999,999,999.9999 USD exact" |
| Zero | 0.0000 GBP | 0.00 | no |

Note: this is display rounding of a stored price. The pricing engine's rounding rule (CLAUDE.md: once, at the final
line total) is separate and must be specified with its own examples.

## Technical concern: exact decimals on SQLite (candidate spike)

SQLAlchemy `Numeric` on SQLite may store values as REAL, which cannot hold `99999999999999.9999` exactly.
Requirement: values must round-trip exactly on SQLite and stay `Numeric(18, 4)` on PostgreSQL (e.g. a
`TypeDecorator` that stores TEXT on SQLite and sorts with a numeric cast). If backend-dev finds this
non-trivial, it should be a short spike at the start of the Price books epic.

**Resolved by spike 014** (`docs/spikes/014-exact-money.md`): `Money` TypeDecorator (`VARCHAR(24)` text on SQLite,
`NUMERIC(18, 4)` on Postgres). QA SQL checks use the plain column, `SELECT list_price, typeof(list_price)`
(e.g. `3150.4950|text`; on Postgres `pg_typeof`, `numeric`). **Do not use `printf('%.4f', col)`**: it goes through a
float and prints `100000000000000.0000` for `99999999999999.9999`.

## Open questions carried over (unanswered)

1. **Sorting by price across currencies:** sort by numeric amount only (150,000 JPY above 3,150.50 EUR), or by
   currency then amount?
2. **Zero price allowed?** Draft proposal: yes (free items, e.g. bundled cables).
3. **Currency list:** EUR, GBP, JPY, USD (from the design mock). Any others for the MVP?
4. **Does the catalog ever show a price** (e.g. from a "Standard" price book), or only price-book screens?
