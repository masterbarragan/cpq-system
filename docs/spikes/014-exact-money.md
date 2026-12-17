---
id: 014
type: spike
title: "Spike: How do we store, return and display Numeric(18, 4) money exactly, on SQLite and on Postgres?"
status: awaiting-review
spec: docs/slices/014-spike-exact-money-storage.md
prototype: spikes/014-exact-money/
date: 2026-12-17
---

# Spike 014: exact money storage, API and display

Everything marked **measured** was run on this machine on 2026-12-17 and the script is in `spikes/014-exact-money/` (see its `README.md`). Everything marked **not measured** comes from documentation or memory and must be confirmed.

Environment: Windows 11, Python 3.12, SQLAlchemy 2.1.9 (the backend's lockfile), Pydantic 2.14.4, psycopg 3.3.9, Alembic 1.20.1, SQLite 3.53.1 (the one bundled with Python), **PostgreSQL 17 from `postgres:17` in Docker** (container `cpq-spike014-pg`, port 55432, stopped at the end), Node 24.22.1 (ICU 78.3, CLDR 48.0) and, for CI parity, Node 22.24.0 in `node:22-slim` (same ICU 78.3), Vitest 5.1.1.

Note on the folder name: the spec says `spikes/014-money/`; the prototype is in `spikes/014-exact-money/` (as the spike was launched). Nothing under `backend/` or `frontend/` was changed. The prototype only runs with the backend's venv; it imports nothing from `backend/app`.

## Summary

| Question | Answer |
|---|---|
| Does plain `Numeric(18, 4)` work on SQLite? | **No.** `99999999999999.9999` comes back `Decimal('100000000000000.0000')`. It also corrupts 17-digit values (`1234567890123.4567` returns `...4568`). Worse than the spec predicted. The "SQLAlchemy warns" part is **refuted**: SQLAlchemy 2.1.9 emits no warning. |
| Which type? | **Option B**: a `Money` `TypeDecorator` (Numeric(18, 4) on Postgres, `VARCHAR(24)` holding the canonical `ddd.dddd` text on SQLite), with a **frozen, hand-written migration** that uses `sa.Numeric(18, 4).with_variant(sa.String(24), "sqlite")`. Exact on both dialects for all 15 test values, drift clean on both. |
| Money-type guard | The current guard goes **blind** to a `TypeDecorator` (it is neither `Float` nor `Numeric`). New guard unwraps decorators and variants and also requires `Money` for any Numeric. Proven against 15 cases. |
| CHECK `>= 0` | **Portable as is** for values `Money` writes. Keep it, plus API validation. |
| Pydantic | One `PriceIn` / `MoneyOut` pair. Messages and `type: "value_error"` exactly as slice 018 wants, using `PydanticCustomError`. |
| QA SQL | `SELECT list_price` is exact on SQLite (text) and on Postgres (psql shows 4 decimals). **`printf('%.4f', col)` is lossy and must not be used.** |
| Display | `Intl.NumberFormat` with a string **is exact** in Node 22 and 24 (0 mismatches in 60,000 cases) but **browsers were not measured**. Recommend one small string-only formatter (0 mismatches in the same 60,000 cases) so no browser version can silently change money output. `n` from `GET /api/currencies`. |
| Surprise 1 | On SQLite, `>`, `<`, `MAX`, `SUM`, `ORDER BY` on a `Money` column through the ORM are **silently wrong** (text semantics). Only `=` is safe. |
| Surprise 2 | `test_postgres.py::test_head_and_functional_index` asserts `alembic_version == "0004"` and **zero** `numeric` columns in Postgres. The first money migration (017) breaks it, so 017 must update that test. |
| Surprise 3 | `alembic revision --autogenerate` renders the decorator as `money.Money(precision=18, scale=4)` with no import. The generated file must be hand-edited to the frozen form. |

## Q1. SQLite round trip with a plain `Numeric(18, 4)` (option A): measured

`spikes/014-exact-money/q1_plain_numeric.py`: `sa.Numeric(18, 4)` table, `sa.create_engine("sqlite://")`, insert `Decimal(v)`, read back with `typeof(v)` and the raw value, and through SQLAlchemy.

```text
python q1_plain_numeric.py
                0.0000 typeof=integer raw=0                  back=Decimal('0.0000')                exact=True
                0.0049 typeof=real    raw=0.0049             back=Decimal('0.0049')                exact=True
                0.0050 typeof=real    raw=0.005              back=Decimal('0.0050')                exact=True
                7.5000 typeof=real    raw=7.5                back=Decimal('7.5000')                exact=True
               12.3456 typeof=real    raw=12.3456            back=Decimal('12.3456')               exact=True
              129.9000 typeof=real    raw=129.9              back=Decimal('129.9000')              exact=True
             1234.5000 typeof=real    raw=1234.5             back=Decimal('1234.5000')             exact=True
             3150.4950 typeof=real    raw=3150.495           back=Decimal('3150.4950')             exact=True
           150000.0000 typeof=integer raw=150000             back=Decimal('150000.0000')           exact=True
   99999999999999.9999 typeof=integer raw=100000000000000    back=Decimal('100000000000000.0000')  exact=False
```

- **Confirmed:** `99999999999999.9999` is stored as the integer `100000000000000` and comes back as `Decimal('100000000000000.0000')`.
- **Refuted:** "SQLAlchemy warns that pysqlite has no native Decimal". `warnings.catch_warnings(record=True)` around both the inserts and the reads captured nothing, and `python -W always` shows nothing. The mechanism is still the one the spec describes: `Numeric.bind_processor` returns `processors.to_float` when `dialect.supports_native_decimal` is false (`sqlalchemy/sql/sqltypes.py` line 547), and the result processor rebuilds a `Decimal` from the float rounded to the scale. So the failure is **silent**, which is worse.
- **Beyond the spec:** the other nine required values are only exact because a double's shortest repr happens to round-trip at 4 decimals. Anything with 16+ significant digits breaks (`q2_options.py`, option A on SQLite):

  | Written | Read back |
  |---|---|
  | `1234567890123.4567` | `1234567890123.4568` |
  | `12345678901234.5678` | `12345678901234.5684` |
  | `99999999999999.9998` | `100000000000000.0000` |
  | `10000000000000.0001` | `10000000000000.0000` |

## Q2. Portable exact type: measured (comparison in the table below)

`q2_options.py` writes 15 values (the 10 above plus the four failures above and `0.1000`) with each option on SQLite (in memory) and on Postgres 17, reads them back through SQLAlchemy and compares `str(value)` with the input.

```text
[sqlite]   option A: stored typeof=integer mismatches=[5 values, see Q1]
[sqlite]   option B: stored typeof=text    mismatches=[]
[sqlite]   option C: error ProgrammingError: Error binding parameter 2: type 'decimal.Decimal' is not supported
[sqlite]   option D: stored typeof=integer mismatches=[]
[postgres] option A: stored typeof=numeric mismatches=[]
[postgres] option B: stored typeof=numeric mismatches=[]
[postgres] option C: stored typeof=numeric mismatches=[]
[postgres] option D: stored typeof=bigint  mismatches=[]
```

Option C needs explicit conversion everywhere. With strings passed in (`q2c_variant_with_str.py`) it returns **different Python types per dialect**, so every read site would need a conversion:

```text
sqlite   ["'99999999999999.9999'", "'3150.4950'"]                      <- str
postgres ["Decimal('99999999999999.9999')", "Decimal('3150.4950')"]    <- Decimal
```

A hidden trap that settles the migration style (`q5_check.py`): if the migration emitted plain `NUMERIC(18,4)` on SQLite, SQLite's NUMERIC affinity converts the text back to numbers even when we bind text:

```text
NUMERIC(18,4) DDL + text binds: [(3150.495, 'real'), (100000000000000, 'integer'), (150000, 'integer'), (0.005, 'real')]
```

So the **SQLite DDL must be a TEXT-affinity type** (`VARCHAR(24)`), and the 4-decimal text (`3150.4950`) is only preserved that way.

Prototype type (`spikes/014-exact-money/money.py`, option B), see the Recommendation for the final code.

## Q3. Postgres side with the chosen type: measured

Migration `alembic_proto/versions/0001_entries.py`, hand-edited from the autogenerate output (see Surprise 3 below), applied with a real `alembic upgrade head` on both databases (`q3_ddl_drift.py`):

```text
[sqlite]   DDL: CREATE TABLE price_book_entries ( id INTEGER NOT NULL, currency VARCHAR(3) NOT NULL,
                list_price VARCHAR(24) NOT NULL, PRIMARY KEY (id),
                CONSTRAINT ck_entries_price_nonneg CHECK (list_price >= 0) )
           drift (compare_type=True): []
[postgres] information_schema.columns: ('numeric', 18, 4)
           pg_get_constraintdef: [('ck_entries_price_nonneg', 'CHECK ((list_price >= (0)::numeric))')]
           drift (compare_type=True): []
```

- `information_schema.columns` shows `numeric | 18 | 4`. psycopg 3 returns `Decimal` and all 15 values compare equal by `str()` (Q2).
- The drift check from slice 010 (`MigrationContext.configure(conn, opts={"compare_type": True})` + `compare_metadata`, no ignore list) is clean on both dialects. The `upgrade` and `downgrade base` both worked on both.
- The drift check still **catches** wrong columns (`q3b_drift_negative.py`, model type `Money`): Postgres `numeric(10,2)` and `double precision` give `modify_type`, and SQLite `NUMERIC(18,4)` and `REAL` give `modify_type`. (The `modify_nullable` noise on `id` in that script comes from my hand-written DDL, not from the real migration.) Note that a SQLite `TEXT` column is also reported (VARCHAR(24) vs TEXT), which is the stricter behaviour we want.
- Autogenerate (Surprise 3): `alembic revision --autogenerate` rendered `sa.Column('list_price', money.Money(precision=18, scale=4), nullable=False)` with no import, which would crash and, if "fixed" by importing the app type, would couple an applied migration to code that can change ("never edit an applied migration"). Hand-edit to the frozen form `sa.Numeric(precision=18, scale=4).with_variant(sa.String(length=24), 'sqlite')`.
- DDL for the CHECK is emitted identically on both dialects (`CHECK (list_price >= 0)`).
- **Not measured:** Supabase Postgres (the spike must not touch staging). Postgres 17 in Docker is the same major version as staging (17.12 per spike 009).

## Q4. Money-type guard: measured

Why it must change (`test_guard.py::test_old_guard_is_blind_to_money`): for a `TypeDecorator`, `col.type` is the decorator. It is neither a `Float` nor a `Numeric`, so today's `isinstance` checks skip it. The guard would **pass for a column wrapping a Float** or a `Numeric(10, 2)`. It must unwrap `impl_instance` and every `with_variant` mapping.

New guard (`spikes/014-exact-money/guard.py`; in the app it replaces the body of `test_money_type_guard`, and `Money` comes from `app.money`):

```python
def _layers(t: TypeEngine) -> list[TypeEngine]:
    """The type, every TypeDecorator impl under it, and every with_variant() alternative."""
    seen, stack = [], [t]
    while stack:
        cur = stack.pop()
        seen.append(cur)
        if isinstance(cur, TypeDecorator):
            stack.append(cur.impl_instance)
        stack.extend(getattr(cur, "_variant_mapping", {}).values())
    return seen


def money_type_problems(metadata: MetaData) -> list[str]:
    bad: list[str] = []
    for table in metadata.tables.values():
        for col in table.columns:
            layers, where = _layers(col.type), f"{table.name}.{col.name}"
            for t in layers:
                if isinstance(t, Float):  # Float, REAL, DOUBLE, DOUBLE_PRECISION
                    bad.append(f"{where}: float type {t!r}")
                elif isinstance(t, Numeric) and (t.precision, t.scale) != (18, 4):
                    bad.append(f"{where}: Numeric({t.precision}, {t.scale})")
            # plain Numeric(18, 4) is lossy on SQLite: any Numeric must be reached through Money
            if any(isinstance(t, Numeric) for t in layers) and not isinstance(col.type, Money):
                bad.append(f"{where}: Numeric must be the Money type, got {col.type!r}")
    return bad
```

Result of `pytest test_guard.py` (**15 passed**): the real model passes; `Money()` passes; it **rejects** `Float`, `REAL`, `Double`, `DOUBLE_PRECISION`, `Numeric(10, 2)`, `DECIMAL(10, 2)`, a plain `Numeric(18, 4)` ("must be the Money type"), `Numeric(18,4).with_variant(String, "sqlite")`, a `String` with a `Float` variant, a decorator wrapping `Float` and a decorator wrapping `Numeric(10, 2)`; and ignores non-money columns. The two tests the spec asks for (Float and Numeric(10, 2) still caught) are `test_float_caught` and `test_numeric_10_2_caught`. The guard function should also get its own unit tests in `backend/tests/` (using an in-memory `MetaData`), and the real-metadata test just calls it.

Related: `backend/tests/test_postgres.py::test_head_and_functional_index` asserts `alembic_version == "0004"` and `COUNT(*) ... data_type IN ('numeric','real','double precision') == 0`. It will fail when 017's migration lands (head changes, and there is now one legitimate `numeric` column). It must become: exactly the allowed money columns are `numeric(18,4)` (`numeric_precision=18, numeric_scale=4`), and none is `real` / `double precision`. Same for 010's QA step S7.

## Q5. CHECK constraint: measured

`q5_check.py` (SQLite 3.53.1, `list_price VARCHAR(24)` with each CHECK, inserting text values):

| Value | `list_price >= 0` | `CAST(list_price AS NUMERIC) >= 0` | `list_price GLOB '[0-9]*'` |
|---|---|---|---|
| `-5.0000`, `-0.0001`, `-99999999999999.9999` | rejected | rejected | rejected |
| `0.0000`, `5.0000`, `99999999999999.9999` | ok | ok | ok |
| `-0.0000` | rejected | ok | rejected |
| `abc`, `1e3` | **ok** | ok | `abc` rejected, `1e3` ok |
| `""`, `-` | rejected | **ok** | rejected |

Why plain `>= 0` works on SQLite: the column has TEXT affinity and `0` has none, so SQLite compares text with `'0'`. Every well-formed negative starts with `-`, which sorts before `0`. It is an accident of the representation but it is **stable for the strings `Money` writes** (always `-?\d{1,14}\.\d{4}`). It does not validate shape (`abc` passes), which is not its job. On Postgres the same expression is a real numeric comparison (`CHECK ((list_price >= (0)::numeric))`).

`Money` also never writes `-0.0000` (the validator normalises negative zero, Q7), because SQLite would reject it while Postgres accepts it. Proven in Q10: with the CHECK, a raw `INSERT ... '-1.0000'` is rejected on both dialects (`IntegrityError`, Postgres `CheckViolation`).

**Recommendation: keep one portable `CHECK (list_price >= 0)`** (`ck_price_book_entries_list_price_nonneg`), in addition to API validation. No Postgres-only CHECK. Slice 017's "Data model" currently says "CHECK per spike 014 Q5, otherwise API-only": it can become definite.

## Q6. Sorting, comparing and summing for the Pricing epic: measured

On SQLite with TEXT (`q6_sort_sum.py`), values `9.0000, 10.0000, 129.9000, 99999999999999.9999, 99999999999999.9998, 0.0050, 1234.5000, 3150.4950`:

```text
lexicographic ORDER BY list_price : ['0.0050','10.0000','1234.5000','129.9000','3150.4950','9.0000','99999999999999.9998','99999999999999.9999']   WRONG
CAST AS REAL order (lossy)        : right order here, but cast('...9999' as real) = cast('...9998' as real) -> 1   (both 100000000000000.0)
exact order: ORDER BY instr(list_price,'.'), list_price      : ['0.0050','9.0000','10.0000','129.9000','1234.5000','3150.4950','...9998','...9999']   RIGHT
SUM(list_price)  (TEXT -> REAL)   : 200000000004533.9            WRONG (a float)
exact sum, integer ten-thousandths: sum(cast(replace(list_price,'.','') as integer)) = 2000000000045338997  (= 200000000004533.8997)
1000 rows of the maximum value    : OperationalError: integer overflow   (loud, not silent)
```

Postgres 17 (`q6_pg.py`): `ORDER BY list_price` is numerically correct, `sum()` returns `Decimal('200000000004533.8997')`, `numeric` type, equality finds `99999999999999.9999`.

Through the ORM with the `Money` type (`q6b_orm_compare.py`):

```text
sqlite   == Decimal('129.9') ids: [3] | > Decimal('100'): ['9.0000','129.9000','1234.5000'] | max: 9.0000 | sum: 1383.4
postgres == Decimal('129.9') ids: [3] | > Decimal('100'): ['129.9000','1234.5000']          | max: 1234.5000 | sum: 1383.4000
```

On SQLite only `=` is right (it binds the canonical text). `>`, `<`, `BETWEEN`, `MAX`, `MIN`, `SUM` and `ORDER BY` are wrong or lossy.

**Rules for the Pricing epic:**
1. Never filter, order or aggregate `list_price` in SQL on SQLite. Load the rows and compare/sort/sum `Decimal`s in Python (volumes are small: one price per product, per currency, per book).
2. If SQL ordering is ever needed on both dialects: Postgres `ORDER BY list_price`; SQLite `ORDER BY instr(list_price, '.'), list_price` (non-negative canonical values only), exact. Sums: SQLite `sum(CAST(replace(list_price, '.', '') AS INTEGER))` (exact ten-thousandths, overflows loudly above ~9.2e18), Postgres `sum(list_price)`.
3. A future tiered-pricing or sort-by-price slice must add a test that runs the same query on both dialects with `99999999999999.9998` vs `99999999999999.9999`.

## Q7. API encoding with Pydantic v2: measured

Prototype `spikes/014-exact-money/pyd_money.py` (code in the Recommendation), exercised through FastAPI's `TestClient` (`q7_api.py`).

**(a) Input.** One `BeforeValidator` that raises `PydanticCustomError("value_error", "<message>")`. Using a plain `ValueError` would give `"Value error, At most 4 decimal places"` (Pydantic adds the prefix); `PydanticCustomError` keeps the message exactly and `type` equal to `"value_error"`, as 018 expects. Checks in 018's order. A **missing** key is handled by a `mode="before"` model validator that inserts `None`, so the same validator answers "Price is required" (otherwise Pydantic says `Field required`, type `missing`).

Measured responses (`loc` is always `["body","list_price"]`):

| Body value | Result |
|---|---|
| key missing, `null`, `""` | 422 "Price is required" |
| `1249.99`, `5`, `true` (JSON number or boolean) | 422 `Price must be a string, e.g. "1249.99"` |
| `"-5.00"`, `"-12.34567"` | 422 "Price cannot be negative" |
| `"1,249.99"`, `"abc"`, `"1e3"`, `".5"`, `"5."`, `"+5"`, `"  12.50 "`, `"NaN"`, `"Infinity"`, `"-abc"`, `"١٢٣"` (Arabic-Indic digits) | 422 "Enter a number, e.g. 1249.99" |
| `"12.34567"`, `"1299.99500"`, `"100000000000000.12345"` | 422 "At most 4 decimal places" |
| `"100000000000000"` | 422 "At most 14 digits before the decimal point" |
| `"0"`, `"-0.00"` | 200, `"0.0000"` (negative zero is normalised, never stored as `-0.0000`) |
| `"12.3456"`, `"99999999999999.9999"`, `"7.5"`, `"01299.995"`, `"00000000000000001"` | 200, `"12.3456"`, `"99999999999999.9999"`, `"7.5000"`, `"1299.9950"`, `"1.0000"` |
| body `{}` | 3 errors: `product_id` Field required, `currency` Field required, `list_price` "Price is required" |
| extra field `is_active` | 422 `extra_forbidden` |

Pitfalls found: the regex must use `[0-9]`, not `\d` (Python's `\d` matches `"١٢٣"` and `Decimal("١٢٣")` accepts it). `"-0.00"` is not covered by 018's table: the prototype accepts it as zero (decision for the human, see Open decisions). Leading zeros are accepted and dropped; the 14-digit rule counts digits after stripping leading zeros (`"00000000000000001"` is accepted), which 018 should state. The 422 item has the keys `type`, `loc`, `msg`, `input` (no `ctx`).

OpenAPI: without help the request field is `anyOf: [number, string]` (Swagger would offer a number). `WithJsonSchema` pins it to `{"type":"string","pattern":"^[0-9]{1,14}(\\.[0-9]{1,4})?$","examples":["1249.99"]}`; the response field is `{"type":"string"}`. `required` still lists `list_price`.

**(b) Output.** `PlainSerializer(money_str, return_type=str, when_used="always")`, where `money_str` quantises to 4 decimals and formats with `format(d, "f")`. Measured against Pydantic's default `Decimal` JSON:

| Python value | Default JSON | `MoneyOut` over HTTP |
|---|---|---|
| `Decimal("129.9000")` | `"129.9000"` | `"129.9000"` |
| `Decimal("1.299E+2")` | `"129.9"` | `"129.9000"` |
| `Decimal(150000)` | `"150000"` | `"150000.0000"` |
| `Decimal("1E+3")` | `"1E+3"` | `"1000.0000"` |
| `Decimal("0E+2")` | `"0E+2"` | `"0.0000"` |
| `Decimal("-0.0000")` | `"-0.0000"` | `"0.0000"` |
| `Decimal("99999999999999.9999")` | same | `"99999999999999.9999"` |

So the default is only safe while every `Decimal` came from the database; the serializer makes it unconditional (also for computed values in the Pricing epic). Never a JSON number. Note `"0E-4"` does not appear in practice (`str(Decimal("0E-4"))` is `"0.0000"`), but `"1E+3"` and `"0E+2"` do.

## Q8. QA SQL idiom: measured

`q8_qa_sql.py` (SQLite 3.53.1) and `psql` inside `postgres:17`. Rows: `3150.4950`, `99999999999999.9999`, `0.0050`, `150000.0000`, `0.0000` stored as `Money`.

```text
SQLite
select list_price, typeof(list_price)  ->  3150.4950|text  99999999999999.9999|text  0.0050|text  150000.0000|text  0.0000|text
select printf('%.4f', list_price)       ->  3150.4950   100000000000000.0000   0.0050   150000.0000   0.0000      <- LOSSY
select printf('%s', list_price)         ->  3150.4950   99999999999999.9999    ...                                 (exact, but pointless)
select cast(list_price as text)         ->  exact
select list_price + 0                   ->  3150.495  100000000000000.0  0.005  150000.0  0.0                      <- float
PostgreSQL 17 (psql)
select list_price, pg_typeof(list_price) ->  3150.4950 | numeric ... 99999999999999.9999 | numeric
select list_price::text                  ->  3150.4950 ... 99999999999999.9999 ... 0.0050 ... 150000.0000 ... 0.0000
select to_char(list_price,'FM999999999999999990.0000') -> exact (also fine)
```

- **`printf('%.4f', col)` goes through a double and is rejected**: `99999999999999.9999` prints as `100000000000000.0000`. The backlog note's idiom must be dropped.
- 017–023 assumptions are **confirmed** for SQLite: `SELECT list_price …` returns the exact 4-decimal text and `typeof(list_price)` is `text`.
- The `sqlite3` CLI is **not installed on this machine** (only Python's bundled SQLite 3.53.1 was used). QA's own environment decides how they run it; the statements are plain SQL.

## Q9. Frontend formatting without float

**Measured (Node only, no browser):**

`q9_intl.mjs`, `node v24.22.1`, V8 13.6, ICU 78.3, Unicode 17.0, CLDR 48.0; and in `node:22-slim` (v22.24.0, ICU 78.3; CI uses Node 22). `new Intl.NumberFormat("en-US", { minimumFractionDigits: n, maximumFractionDigits: n }).format("<string>")`:

| Input string | Currency (n) | Expected | Node 24 and Node 22 |
|---|---|---|---|
| `3150.4950` | EUR (2) | `3,150.50` | `3,150.50` |
| `0.0050` | USD (2) | `0.01` | `0.01` |
| `0.0049` | USD (2) | `0.00` | `0.00` |
| `1234.5000` | JPY (0) | `1,235` | `1,235` |
| `99999999999999.9999` | USD (2) | `100,000,000,000,000.00` | `100,000,000,000,000.00` |
| `150000.0000` | JPY (0) | `150,000` | `150,000` |
| `0.0000` | GBP (2) | `0.00` | `0.00` |

All 18 cases of the script match (also `0.0150 -> 0.02`, `0.0250 -> 0.03`, `2.5000/JPY -> 3`, `99999999999999.9950 -> 100,000,000,000,000.00`). Default `roundingMode` is `halfExpand` (half away from zero, which is half-up for the non-negative prices).

Bulk (`gen_cases.py` + `q9_bulk.mjs`): 60,000 strings (0 to 14 integer digits, 4 decimals, 5,000 of them full of 9s and 5s, with n = 0, 2, 3), expected values from Python `Decimal.quantize(ROUND_HALF_UP)`:

```text
cases=60000 Intl(string) mismatches vs Python ROUND_HALF_UP=0; string-fallback mismatches=0; Intl(Number(s)) control mismatches=2862
```

So `Intl` **with a string input is exact** on these engines, and the control proves the test is able to fail: converting to `Number` first gives 2,862 wrong results. Same result inside **Vitest 5.1.1 with `// @vitest-environment jsdom`** (`q9_vitest.test.mjs`, run from `frontend/` with `--root ../spikes/014-exact-money`): 1 test passed, 0 bad cases. jsdom does not replace `Intl`.

`n` source: `Intl.NumberFormat("en-US",{style:"currency",currency:c}).resolvedOptions().maximumFractionDigits` gave EUR 2, GBP 2, JPY 0, USD 2 (matches the DB) but also KWD 3, CLF 4, i.e. it is ICU/CLDR data that moves with the browser version.

**Not measured:** Chrome, Edge, Firefox, Safari (no browser automation is available here, and the spike did not use the user's desktop). From documentation/memory only (**unverified**): string-decimal input to `Intl.NumberFormat` comes from the ES2023 "NumberFormat v3" proposal, shipped in Chrome/Edge 106, Firefox 116 and Safari 15.4. An older engine does not error: it converts the string to a `Number` first and silently loses digits (the control above shows what that looks like). So the exactness depends on every user's browser version, which we do not control and QA cannot easily see.

**String-based formatter** (`spikes/014-exact-money/fmt.mjs`, no `Number()`, no `parseFloat`, no `Intl`): measured 0 mismatches in the same 60,000 cases and the 7 spec cases (`3,150.50 | 0.01 | 0.00 | 1,235 | 100,000,000,000,000.00 | 150,000 | 0.00`). It rounds half-up on the first dropped digit with carry, and groups with a regex.

**Tooltip text without float**: `formatExact("3150.4950") = "3,150.4950"`, `formatExact("99999999999999.9999") = "99,999,999,999,999.9999"`, `formatExact("0.0050") = "0.0050"`, `formatExact("150000.0000") = "150,000.0000"`.

**"Display differs from exact" without arithmetic**: `hasHiddenPrecision(exact, n) = /[1-9]/.test(exact.split(".")[1].slice(n))`. Measured: `3150.4950/2 = true`, `150000.0000/0 = false`, `1249.9900/2 = false`, `0.0050/2 = true`, `0.0049/2 = true`, `1234.5000/0 = true`, `0.0000/2 = false`, `99999999999999.9999/2 = true`, `10.0000/0 = false`, `10.0100/0 = true`. This matches every row of the 017 display table.

## Q10. Seed: measured

`q10_seed.py`: an ORM seed with fixed ids, 20 rows (the 017 Standard prices, the QA display cases incl. `99999999999999.9999`, `0.0050`, `0.0049`, `1234.5000`, `0.0000`, plus `7.5000`, `12.3456`), run once, then `reset` (delete all + reinsert) twice, on SQLite and on Postgres 17, then Postgres's `setval(pg_get_serial_sequence(...), max(id))` like `_fix_sequences`:

```text
[sqlite]   rows=20 raw==expected: True orm==expected: True types=['text']    id15: ('text','99999999999999.9999')
[postgres] rows=20 raw==expected: True orm==expected: True types=['numeric'] id15: ('numeric','99999999999999.9999'); next id after seed: 21
```

Safety nets: with `Money`, writing a `float` (`1249.99`), a `str` (`"1.0000"`), a `Decimal("1.00001")` (needs rounding), `Decimal("100000000000000.0000")` (15 digits) or `Decimal("NaN")` is rejected before reaching the database (`TypeError` / `ValueError` wrapped in SQLAlchemy `StatementError`); `Decimal("-1.0000")` is rejected by the CHECK on both dialects (`CheckViolation` on Postgres). **The seed must pass `Decimal("…")` values**, never strings or floats; and services should validate before binding, because the `Money` errors are developer errors, not user errors.

## Comparison of options A to D

| | A. plain `Numeric(18, 4)` | B. `Money` TypeDecorator (+ frozen with_variant migration) | C. `with_variant` only, conversion in schema layer | D. `BigInteger` ten-thousandths |
|---|---|---|---|---|
| Exact on SQLite | **No** (`...9999` -> `100000000000000`; 13-digit values drift) | Yes, 15/15, `typeof` = text | Yes if every write passes `str`; Decimal bind crashes (`ProgrammingError`) | Yes, 15/15 (int64) |
| Exact on Postgres | Yes | Yes, `numeric(18,4)` | Yes | Yes, `bigint` |
| Python type returned | Decimal | Decimal on both | **str on SQLite, Decimal on Postgres** | int; every site converts |
| Drift test (`compare_type=True`) | clean, and clean on lossy REAL | **clean on both**; catches wrong types | clean | clean, but column is `bigint`, not `numeric(18,4)` |
| Money-type guard | passes, but should not | needs the new guard (old one is blind) | old guard works (Numeric visible) | blind: integers are not detectable as money |
| Alembic portability | trivial | autogenerate renders `money.Money(...)` without import; hand-edit to a frozen `with_variant` (one-off per money column) | same file as B | trivial |
| CHECK `>= 0` | works | works (Q5) | works | works, native integer compare |
| SQL ordering / sums | lossy (REAL) | wrong on SQLite except `=`; workarounds in Q6 | same as B | native, exact, on both |
| QA SQL | `printf` hides loss | `SELECT list_price` exact | same as B | shows `31504950`: needs `/ 10000.0` (float) or string work, unfriendly |
| Matches CLAUDE.md "DB: Numeric(18, 4)" | yes on paper, broken in practice | **yes** | yes | **no** (conflict, flag to the human) |
| Effort | none, fails | one small module + guard + hand-edited migration | many scattered conversions | converters in every layer |
| Verdict | reject | **recommend** | reject | not needed; B works |

## Recommendation

### 1. Column type: option B

New module `backend/app/money.py` (the app's `Money`; the spike's `money.py` is the tested prototype):

```python
"""Exact money: Numeric(18, 4) on Postgres, canonical 'ddd.dddd' text (VARCHAR(24)) on SQLite."""
from decimal import Decimal, localcontext
from typing import Any

import sqlalchemy as sa
from sqlalchemy.types import TypeDecorator

SCALE = Decimal("0.0001")
MAX_ABS = Decimal(10) ** 14  # 14 integer digits


class Money(TypeDecorator[Decimal]):
    impl = sa.Numeric(18, 4, asdecimal=True)
    cache_ok = True

    def load_dialect_impl(self, dialect: Any) -> Any:
        if dialect.name == "sqlite":
            return dialect.type_descriptor(sa.String(24))
        return dialect.type_descriptor(self.impl)

    def process_bind_param(self, value: Any, dialect: Any) -> Any:
        if value is None:
            return None
        if not isinstance(value, Decimal):  # never float / int / str
            raise TypeError(f"Money needs Decimal, got {type(value).__name__}")
        with localcontext() as ctx:
            ctx.prec = 40
            q = value.quantize(SCALE)
            if not value.is_finite() or q != value or abs(q) >= MAX_ABS:  # never round on write
                raise ValueError(f"not representable as Numeric(18, 4): {value}")
            if q == 0:
                q = abs(q)  # no negative zero
        return format(q, "f") if dialect.name == "sqlite" else q

    def process_result_value(self, value: Any, dialect: Any) -> Decimal | None:
        if value is None:
            return None
        return Decimal(value) if isinstance(value, str) else value
```

(The prototype did not yet normalise negative zero inside the type; the line `if q == 0: q = abs(q)` is the one-line change, and `pyd_money.py` already does it for the API. Verify it in the 017 unit tests.)

Model: `list_price: Mapped[Decimal] = mapped_column(Money(), nullable=False)` plus `sa.CheckConstraint("list_price >= 0", name="ck_price_book_entries_list_price_nonneg")` in `__table_args__`.

Migration (**frozen, hand-edited after autogenerate, never importing `app.money`**):

```python
sa.Column("list_price", sa.Numeric(precision=18, scale=4).with_variant(sa.String(length=24), "sqlite"), nullable=False),
sa.CheckConstraint("list_price >= 0", name="ck_price_book_entries_list_price_nonneg"),
```

Alembic stays portable; the same file produces `VARCHAR(24)` on SQLite and `NUMERIC(18, 4)` on Postgres (measured). No `render_item` hook is needed if the developer hand-edits the one line per money column. Add a unit test that fails if a migration file contains `app.money` or `money.Money(`.

### 2. Guard change
Replace the body of `test_money_type_guard` with the `money_type_problems(Base.metadata) == []` guard above, in a function that the guard's own unit tests can call with a synthetic `MetaData`. Update the Postgres information_schema assertion in `test_postgres.py` and 010's QA S7 (Q4).

### 3. Pydantic type and validator
In `backend/app/schemas_money.py` (or beside the price schemas), prototype tested in `pyd_money.py`:

```python
_FORMAT = re.compile(r"^(-?)([0-9]+)(?:\.([0-9]+))?$")   # [0-9], never \d

def parse_price(v: Any) -> Decimal:
    if v is None or v == "":
        raise _err("Price is required")
    if not isinstance(v, str):
        raise _err('Price must be a string, e.g. "1249.99"')
    m = _FORMAT.match(v)
    if v.startswith("-") and m is not None and Decimal(v) != 0:
        raise _err("Price cannot be negative")
    if m is None:
        raise _err("Enter a number, e.g. 1249.99")
    sign, int_part, frac = m.group(1), m.group(2), m.group(3) or ""
    if len(frac) > 4:
        raise _err("At most 4 decimal places")
    if len(int_part.lstrip("0")) > 14:
        raise _err("At most 14 digits before the decimal point")
    return (Decimal(int_part) + Decimal("0." + (frac or "0"))).quantize(SCALE)  # never -0

def _err(msg: str) -> PydanticCustomError:
    return PydanticCustomError("value_error", msg)   # no "Value error, " prefix

def money_str(d: Decimal) -> str:                    # always plain, always 4 decimals
    with localcontext() as ctx:
        ctx.prec = 40
        q = d.quantize(SCALE)
    return format(abs(q) if q == 0 else q, "f")

MoneyOut = Annotated[Decimal, PlainSerializer(money_str, return_type=str, when_used="always")]
PriceIn = Annotated[MoneyOut, BeforeValidator(parse_price),
                    WithJsonSchema({"type": "string", "pattern": r"^[0-9]{1,14}(\.[0-9]{1,4})?$", "examples": ["1249.99"]})]
```

`RequestBase` (`extra="forbid"`) carries the `mode="before"` model validator that turns a missing `list_price` into `None` so it answers "Price is required". Response models use `MoneyOut`. 018/019 request models use `PriceIn`. The prototype's negative handling in `parse_price` is a little redundant (a first branch plus one after the split); the final code should keep the version above. In the prototype's tested file the rule order is unchanged.

(`-0.00`: see Open decisions.)

### 4. Frontend formatting and the source of `n`
- **One formatter module** `frontend/src/lib/money.ts` with the string-only functions `formatMoney(exact, n)`, `formatExact(exact)`, `hasHiddenPrecision(exact, n)` (prototype `fmt.mjs`, to be ported to strict TypeScript). No `Number()`, no `parseFloat`, no `Intl` for money. `Money` and `PrecisionValue` call it.
- **Why not `Intl.NumberFormat(string)`** although it is exact in Node 22/24: exactness in browsers is **not measured** and depends on a minimum browser version (silent digit loss below it); the formatter is 25 lines and 0-mismatch against 60,000 cases. If the human prefers `Intl`, the alternative is to use it behind a one-time feature test (`format("0.0000000000000001")` must contain the last digit) and fall back to the string formatter.
- **Test oracle**: the Vitest unit test runs the string formatter against `Intl.NumberFormat` in Node (the 7 spec cases plus a generated table), so a regression in either is caught in CI (Node 22).
- **`n` comes from `GET /api/currencies` (`minor_units`)**, the same DB rows the pricing engine will round with. `Intl` `resolvedOptions()` is not used: it matched for EUR/GBP/JPY/USD but is browser-data dependent (KWD 3, CLF 4) and would be a second source of truth. Style guide §4.6 (line 328) must be updated accordingly; 017 already lists this as its Open decision 5.
- Locale is fixed at `en-US` grouping (`,` and `.`), as in the specs.

### 5. CHECK decision
One portable `CHECK (list_price >= 0)` with a name, in the model and in the migration, plus the API validation (Q5). No Postgres-only variant.

### 6. Rules for later slices
- Seed and services pass `Decimal`, never `str`/`float`; services call the schema validator first.
- Equality in SQL (`=`) and unique indexes are fine; ranges, `MAX`, `SUM`, `ORDER BY` on `list_price` are not on SQLite (Q6).
- A pytest that fails if any migration imports `app.money`.

## QA SQL idiom

Use the plain column; do not use `printf`.

| DB | Statement | `3150.4950` | `99999999999999.9999` |
|---|---|---|---|
| SQLite (`sqlite3 backend/cpq.db`) | `SELECT list_price, typeof(list_price) FROM price_book_entries WHERE id IN (6, 15);` | `3150.4950|text` | `99999999999999.9999|text` |
| Postgres (`psql`) | `SELECT list_price, pg_typeof(list_price) FROM price_book_entries WHERE id IN (6, 15);` | ` 3150.4950 | numeric` | ` 99999999999999.9999 | numeric` |

Portable text form (both): `SELECT CAST(list_price AS TEXT) …` (SQLite exact; Postgres `list_price::text` measured, `CAST` is the same expression). In `psql` the 4 decimals are always shown because the column is `numeric(18,4)`.

**Do not use** `printf('%.4f', list_price)` (SQLite): it prints `100000000000000.0000` for `99999999999999.9999`. **Do not use** arithmetic such as `list_price + 0` or `SUM(list_price)` as a QA check on SQLite (float).

Expected per slice 017 S3 (SQLite): `6|EUR|3150.4950|text`, `15|USD|99999999999999.9999|text`. On Postgres the last column is `numeric` instead of `text`.

## Impact on dependent specs (edits to list; not applied)

The recommendation **confirms** the assumptions in 017–023 (TEXT storage on SQLite, `SELECT list_price` returns `3150.4950`, `typeof` = `text`, Postgres `numeric(18,4)`, `n` from `GET /api/currencies`). The edits below are clarifications and four additions that the spec needs for the build to pass. Line numbers are those of the spec files today.

**017 View the prices of a price book**
1. Line 12 (build-order note) and line 70 (`list_price` row): replace "money type from spike 014 (`Numeric(18, 4)` on Postgres; exact TEXT on SQLite, assumed) … `>= 0` (CHECK per spike 014 Q5, otherwise API-only)" with: "`Money` type (`backend/app/money.py`, spike 014): `NUMERIC(18, 4)` on Postgres, `VARCHAR(24)` canonical text on SQLite; `CHECK (list_price >= 0)` named `ck_price_book_entries_list_price_nonneg`; never rounded on write."
2. Line 76 (guard): replace with "the money-type guard is replaced by the spike's `money_type_problems`: unwraps `TypeDecorator`/variants, rejects Float/REAL/DOUBLE, any `Numeric` other than (18, 4), and any `Numeric` that is not `Money`; plus a unit test of the guard itself (Float and `Numeric(10, 2)` caught)."
3. Add to the migration notes: the migration is hand-edited to the frozen `sa.Numeric(18, 4).with_variant(sa.String(24), "sqlite")`, never imports `app.money`; add a test that no migration references `app.money`.
4. **Add `backend/tests/test_postgres.py` to the changed files**: `test_head_and_functional_index` asserts head `"0004"` and zero `numeric` columns; update the head and assert instead "only `price_book_entries.list_price` is `numeric(18, 4)`, no `real`/`double precision`". Same for 010's QA step S7 if it is re-run.
5. Seed section (line 79 ff.): "prices are inserted as `Decimal("…")`, never strings or floats".
6. QA SQL: no change to S3/S4 (`typeof` text, exact). Add a note near line 165 that `printf('%.4f', …)` must not be used (lossy). Add a Postgres variant: `typeof(list_price)` becomes `pg_typeof(list_price)` (`numeric`).
7. Frontend: `Money`/`PrecisionValue` call the string formatter `frontend/src/lib/money.ts` (not `Intl.NumberFormat`) and keep a Vitest comparison against `Intl` in Node; `n` from `GET /api/currencies`, update style guide §4.6 (lines 328-329 say `resolvedOptions()` and "Intl with string supported by modern engines"). Open decision 5 (line 240) becomes "decided by spike 014: currencies API".
8. AC8 (line 25): the rule "any non-zero digit after the currency's minor units" is exactly `hasHiddenPrecision`; keep.

**018 Add a price**
1. Line 86: replace "uses spike 014's money type/validator" with the concrete names: `PriceIn` (request) from `backend/app/schemas_money.py`, `MoneyOut` for responses; custom error `type` is `"value_error"` with the message and no "Value error, " prefix.
2. AC3 (lines 20-35): add rows the spike measured: `"-0.00"` (decision, below), `"NaN"` and `"Infinity"` (format error), non-ASCII digits (`"١٢٣"`, format error), and state that the 14-digit rule ignores leading zeros (`"00000000000000001"` accepted, stored `1.0000`); `"1299.99500"` (5 decimals) is "At most 4 decimal places" (019 AC9 already assumes it).
3. A missing `list_price` is answered by a `mode="before"` model validator, otherwise Pydantic returns "Field required" (type `missing`): note it in the Backend section.
4. Note that the prototype's tests give the Swagger example: request schema must show `type: string`, example `"1249.99"` (otherwise Swagger offers a number).
5. QA SQL rows S2, S4, S5, S9, S11: no change.
6. Seed/test code: pass `Decimal`; services validate through the schema first.

**019 Change a price**
1. Line 66: "Equality for AC4 is a `Decimal` comparison of the quantised values in the service" stays correct: `Money` returns `Decimal` on both dialects; add "(never `Entry.list_price == x` in SQL for the no-op decision; the SQL `=` also works, but `>`/`<` do not on SQLite)".
2. AC3/AC4 inherit 018's rows above; AC4's `"01299.995"` is confirmed accepted and stored as `1299.9950`.
3. S1-S10: no change (exact text).

**020 Deactivate / reactivate a price**
1. No schema or QA change. Add one sentence to the Backend section: "`list_price` is not touched by deactivate/reactivate; the `Money` type guarantees the 4-decimal text is unchanged" (A12 and S1 already assert this).
2. Remove no steps. If a Postgres QA run is added, replace `typeof` by `pg_typeof` where used.

**021 Edit price book, 022 Deactivate/reactivate price book**
1. No money column; no edit needed. (Listed only because they depend on the epic order.) If either lists the money-type guard, align it with 017's item 2.

**023 Look up a price**
1. AC2/line 20: confirm "the lookup returns `MoneyOut` (always 4 decimals), reading the stored `Decimal` unrounded".
2. If the lookup ever filters or orders by price (it does not today: it selects one row by book/product/currency), it must not use `>`/`<`/`MAX` in SQL on SQLite (Q6).
3. QA SQL S1: no change; add the Postgres `pg_typeof` note as in 017.
4. U3, U9: formatting comes from the string formatter; expected values unchanged.

**Also (not a slice):** `docs/backlog/price-books-notes.md` lines 91-97 recommend `printf('%.4f', col)`; replace with the idiom above. `docs/design/style-guide.md` §4.6 (lines 328-329) and its note 10 (line 450): `n` from `GET /api/currencies`, formatting from the string formatter.

## Decisions (answered by the human, 2026-12-17)

1. **Formatter**: the string-only formatter everywhere (`frontend/src/lib/money.ts`); `Intl.NumberFormat` only as a test oracle.
2. **`"-0"` / `"-0.00"`**: accepted as zero, stored `0.0000`.
3. **Leading zeros** (`"007.50"`, `"01299.995"`): accepted and normalised (`7.5000`, `1299.9950`).
4. **CHECK**: `ck_price_book_entries_list_price_nonneg` goes in both the model and the migration, plus API validation.

## Not measured

- **Chrome, Edge, Firefox, Safari**: not measured at all. The Q9 claim about browser support is from documentation and memory.
- **Supabase Postgres** (staging): not used, by instruction. Postgres 17 was measured in a local Docker container, which is the same setup as slice 010.
- `sqlite3` CLI (not installed here), `psql` on the host (version 19 is installed on the host; the psql used was the one inside `postgres:17`).
- Running the real slice-010 test suite against the prototype: not done (it would require changing `backend/`). The equivalent drift check was run with the same Alembic calls against the prototype schema.

## Time

Roughly 1.5 hours of work, estimated (no clock was kept; well inside the 4-hour timebox). Most of the time was Q7 (message and ordering rules) and Q9 (60,000-case comparison).

## Files

All under `spikes/014-exact-money/` (throwaway, never imported): `README.md`, `money.py`, `models.py`, `guard.py`, `test_guard.py`, `pyd_money.py`, `fmt.mjs`, `gen_cases.py`, `alembic.ini`, `alembic_proto/` (env, template, hand-edited migration `0001_entries.py`), and one script per question: `q1_plain_numeric.py`, `q2_options.py`, `q2c_variant_with_str.py`, `q3_ddl_drift.py`, `q3b_drift_negative.py`, `q5_check.py`, `q6_sort_sum.py`, `q6_pg.py`, `q6b_orm_compare.py`, `q7_api.py`, `q8_qa_sql.py`, `q9_intl.mjs`, `q9_bulk.mjs`, `q9_vitest.test.mjs`, `q10_seed.py`. `cases.json` (60,000 generated cases) is not kept; `gen_cases.py` recreates it.
