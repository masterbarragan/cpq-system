---
id: 014
type: spike
epic: Price books
title: "Spike: How do we store, return and display Numeric(18, 4) money exactly, on SQLite and on Postgres?"
status: committed
approved_on: 2026-12-17
jira: PLAY-92
jira_epic: PLAY-91
timebox: 4h
---

> **Build order (Price books epic):** **014 (spike)** → 015 → 016 → 017 → 018 → 019 → 020 → 021 → 022 → 023. 015 and 016 store no money, so they can be built while this spike runs. 017 is the first slice that stores and shows a price, and it needs this spike's recommendation.

## Background: what's already decided (not re-evaluated here)

- **Prices live only in price books** (002 Decision 3). The catalog tables have no money column today, so nothing has ever stored a price in this app.
- CLAUDE.md: money is never a float. Python `Decimal`, DB `Numeric(18, 4)`, API string-encoded decimals, the UI only formats. Rounding to the currency's minor units happens once, at the final line total, in the pricing engine (Pricing epic). Stored prices are never rounded.
- Local dev and QA run on SQLite (`backend/cpq.db`); staging runs on Supabase Postgres 17 through psycopg 3 (slices 010–012). Migrations must stay portable.
- Slice 010 ships `test_money_type_guard` (`backend/tests/test_db_config.py`): it fails on any `Float` column and on any `Numeric` that is not `Numeric(18, 4)`. Slice 010 also ships a Postgres drift test with `compare_type=True` and no ignore list.
- The display rules from `docs/backlog/price-books-notes.md`: format the API **string** with `Intl.NumberFormat('en-US', { minimumFractionDigits: n, maximumFractionDigits: n })`, `n` = the currency's minor units (2, or 0 for JPY); dotted underline + tooltip "`<exact> <currency> exact`" only when the display differs from the exact value.

## Question to answer

1. **SQLite round trip.** Does a plain `sa.Numeric(18, 4)` column round-trip these values exactly through SQLAlchemy 2.0 + pysqlite? Record what is stored (`typeof(col)` and the raw value) and what comes back (`Decimal` repr) for each:
   `0.0000`, `0.0049`, `0.0050`, `7.5000`, `12.3456`, `129.9000`, `1234.5000`, `3150.4950`, `150000.0000`, `99999999999999.9999`.
   Expected (to confirm or refute): SQLAlchemy warns that pysqlite has no native Decimal and binds a `float`, and SQLite's NUMERIC affinity stores REAL, so `99999999999999.9999` comes back as `100000000000000` (18 significant digits do not fit a double).
2. **Portable exact type.** Which column type gives an exact round trip on **both** dialects, keeps `numeric(18,4)` on Postgres, and keeps Alembic portable? Compare the options below and pick one.
3. **Postgres side.** With the chosen type, on a local `postgres:17` (010's setup): is the column `numeric | 18 | 4` in `information_schema.columns`; does psycopg 3 return `Decimal` with the exact value; is the 010 drift test (`compare_type=True`) still clean; does the migration emit the right DDL on both dialects?
4. **Money-type guard.** How must `test_money_type_guard` change so that it accepts the chosen type (e.g. a `TypeDecorator` whose `impl` is `Numeric(18, 4)`) and still rejects `Float`, `REAL`, `DOUBLE` and any other `Numeric` precision? Write the new guard and a test proving it still catches a `Float` and a `Numeric(10, 2)`.
5. **Constraints.** Is a DB-level `CHECK (list_price >= 0)` portable with the chosen type (on SQLite a TEXT value compares as text)? Recommend: a portable CHECK, a Postgres-only CHECK, or API validation only.
6. **Sorting and sums.** No slice in this epic sorts or sums prices in SQL (the price table has a fixed order; see 017). Still document, for the Pricing epic, how to order or compare the chosen type on SQLite without precision loss (lexicographic TEXT order is wrong; `CAST(… AS REAL)` is lossy at 18 digits) and on Postgres.
7. **API encoding.** Pydantic v2: how do we (a) accept the price only as a JSON string and run the input rules of slice 018 in that order with those messages, and (b) always serialise a `Decimal` as a plain 4-decimal string (`"129.9000"`, `"0.0000"`, `"99999999999999.9999"`, never `"0E-4"`, `"1.299E+2"` or a JSON number)? One reusable type/validator for request and response models.
8. **QA SQL idiom.** Which exact `SELECT` lets QA read the stored value unambiguously in `sqlite3 backend/cpq.db` (and `psql` on Postgres)? The backlog notes propose `printf('%.4f', col)`; verify whether `printf` goes through a double and is therefore lossy for `99999999999999.9999`, and reject it if so. The slices 017–023 are written assuming `SELECT list_price …` returns the exact 4-decimal text (e.g. `3150.4950`) and `typeof(list_price)` is `text`; confirm or give the replacement.
9. **Frontend formatting without float.** Does `new Intl.NumberFormat('en-US', { minimumFractionDigits: n, maximumFractionDigits: n }).format("<string>")` format the **string** exactly (no double conversion) and round half-up, in current Chrome, Edge, Firefox and Safari **and** in the Node/jsdom version used by Vitest? Cases:

   | Input string | Currency (n) | Expected |
   |---|---|---|
   | `3150.4950` | EUR (2) | `3,150.50` |
   | `0.0050` | USD (2) | `0.01` |
   | `0.0049` | USD (2) | `0.00` |
   | `1234.5000` | JPY (0) | `1,235` |
   | `99999999999999.9999` | USD (2) | `100,000,000,000,000.00` |
   | `150000.0000` | JPY (0) | `150,000` |
   | `0.0000` | GBP (2) | `0.00` |

   Also: the exact-value tooltip text with grouping (`3,150.4950`, `99,999,999,999,999.9999`) built from the string without float; how the UI decides "display differs from exact" without arithmetic (proposal: any non-zero digit after the first `n` decimals of the exact string); and whether `n` should come from `GET /api/currencies` (`minor_units`, the same source the pricing engine will round with) or from `Intl` `resolvedOptions()` (style guide §4.6). If a browser fails, recommend a small string-based formatter.
10. **Seed.** With the chosen type, does the seed insert the 017 seed prices exactly on both dialects (incl. `99999999999999.9999`), and does `seed --reset` twice keep them exact?

## Why it blocks the slices

| Slice | Why |
|---|---|
| 017 View the prices of a price book | first money column (`price_book_entries.list_price`), first `Money` / `PrecisionValue` components, seed prices incl. `99999999999999.9999`, QA SQL rows that read exact values |
| 018 Add a price | decimal input rules and messages (Q7), exact storage of written values |
| 019 Change a price | same as 018, plus "numerically equal = no write" comparison on the stored type |
| 020 Deactivate / reactivate a price | builds on 017's table and QA SQL idiom |
| 023 Look up a price | returns the exact stored value as a 4-decimal string |

015 (list price books) and 016 (create a price book) store no money and do **not** depend on this spike.

## Options to evaluate

| Option | Description | To check |
|---|---|---|
| A | Plain `sa.Numeric(18, 4, asdecimal=True)` on both dialects | Q1 (expected to fail on SQLite for 18 significant digits) |
| B | `TypeDecorator` `Money`: `impl = Numeric(18, 4)`; `load_dialect_impl` returns `String`/TEXT on SQLite; binds `Decimal` → `str(value.quantize(Decimal("0.0001")))`, returns `Decimal(text)`; `cache_ok = True` | Q2–Q10; the shape the backlog notes suggest |
| C | `Numeric(18, 4).with_variant(String(…), "sqlite")` plus explicit Decimal conversion in the schema layer | simpler than B? Does the drift test and the guard see it correctly? |
| D | `BigInteger` holding ten-thousandths (`99999999999999.9999` → `999999999999999999`, fits int64) | for comparison only: it contradicts CLAUDE.md "DB: `Numeric(18, 4)`"; recommend only if B and C both fail, and then flag the conflict for the human |

Method: a throwaway prototype under `spikes/014-money/` (a tiny SQLAlchemy model + Alembic migration + pytest run against SQLite and the local `postgres:17` from 010's QA setup, and a static HTML page or Node script for Q9). Nothing under `backend/` or `frontend/` changes.

## Expected output

`docs/spikes/014-exact-money.md` with:
1. Findings for Q1–Q10, each with the exact command or code run and the measured output (values, `typeof`, DDL, browser/Node versions).
2. A comparison table of options A–D (exactness on SQLite, exactness on Postgres, drift test, guard, Alembic portability, CHECK constraint, effort).
3. **Recommendation**: the column type (with its code), the guard change, the Pydantic type/validator, the frontend formatting approach and where `n` comes from, the CHECK constraint decision.
4. **QA SQL idiom** for SQLite and Postgres, with the expected output for `3150.4950` and `99999999999999.9999`.
5. **Impact on dependent specs**: the exact edits to 017–023 if the recommendation differs from what they assume (TEXT storage on SQLite, `SELECT list_price` returns `3150.4950`, `typeof` = `text`, Postgres `numeric(18,4)`, `n` from `GET /api/currencies`). The spike updates those specs' "Data model changes" and "Backend / SQL" rows before 017 goes to Gate 1, or lists the edits for the human.

## Out of scope
- Any production code in `backend/` or `frontend/` (the prototype stays in `spikes/014-money/` and is never imported).
- The pricing engine's rounding rule, adjustments and the `PriceBreakdown` (Pricing epic).
- Currency conversion (never, CLAUDE.md), currencies beyond EUR / GBP / JPY / USD.
- Price-book screens and endpoints (slices 015–023).

## Open questions
1. **Timebox 4h:** enough for Q1–Q10 on SQLite + local Postgres + four browsers? Proposed default: **yes**; if Safari isn't available on the team's machines, record it as "not verified" and rely on Chrome, Edge, Firefox and Node.
2. **Option D** (integer ten-thousandths) conflicts with CLAUDE.md. Proposed default: **evaluate for comparison only**, and recommend it only if B and C fail, with the conflict flagged for the human.
