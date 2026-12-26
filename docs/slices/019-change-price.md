---
id: 019
type: story
epic: Price books
title: Change a price in a price book
status: committed
approved_on: 2026-12-26
jira: PLAY-97
jira_epic: PLAY-91
depends_on: [001, 002, 014, 015, 017, 018]
---

> **Build order (Price books epic):** 014 (spike) → 015 → 016 → 017 → 018 → **019** → 020 → 021 → 022 → 023. Reuses 018's shared price validator and form pieces; adds the "Edit price" panel that 020 extends with Deactivate / Reactivate.

## User story
As a **pricing manager**, I want to correct the list price of an existing price, so that the book reflects what we charge now without deleting and re-adding the price (which keeps its identity for later quotes).

## Acceptance criteria
- **AC1 (change):** Given the seeded DB, When I `PATCH /api/price-books/1/prices/5 {"list_price": "1299.995"}` (SRV-R740-01, USD, was `1250.0000`), Then I get `200` with `list_price` `"1299.9950"`; `id`, `price_book_id`, product, `currency`, `is_active` and `created_at` are unchanged and `updated_at` is later than before.
- **AC2 (only the amount is editable):** The body takes exactly one field, `list_price`. Missing (`{}`) → `422` "Price is required" on `loc ["body","list_price"]`. Any other field (`product_id`, `currency`, `is_active`, `price_book_id`) → `422` (extra field); to price another product or currency, add a new price (018).
- **AC3 (same input rules as 018):** `list_price` follows 018 AC3 in the same order with the same messages (e.g. `"-1"` → "Price cannot be negative", JSON number `1300` → `Price must be a string, e.g. "1249.99"`, `"12.34567"` → "At most 4 decimal places"); nothing is written on a `422`.
- **AC4 (no-op):** A value numerically equal to the stored one (`"1299.9950"`, `"1299.995"` or `"01299.995"` after AC1) → `200` with the unchanged price and **no write** (`updated_at` unchanged).
- **AC5 (any price can be changed):** Inactive prices (`PATCH /api/price-books/1/prices/11 {"list_price": "1175.00"}` → `200`, still `is_active` false), prices of inactive products (price 4, `SRV-EDGE-02` → `200`) and prices in inactive books (`PATCH /api/price-books/4/prices/20 {"list_price": "989.00"}` → `200`) can be changed. Zero is allowed (`"0"` or `"-0.00"` → `"0.0000"`).
- **AC6 (not found):** A price id that doesn't exist or belongs to another book → `404 {"detail": "Price 5 not found in price book 2"}`; unknown book → `404 {"detail": "Price book 99 not found"}`. `PATCH` never creates a price.
- **AC7 (open from the table):** On `/price-books/1`, clicking the row `SRV-R740-01 USD` (or arrow keys + Enter) opens the side panel "Edit price" at `/price-books/1/prices/5/edit` showing Product `SRV-R740-01 — Rack Server R740, 2x Xeon Silver, 128 GB` and Currency `USD — US dollar` as read-only text, List price prefilled with the exact API value `1250.0000` (DM Mono, right-aligned, "USD" after it), and the status badge "Active". "Save" is disabled until the List price text differs from the loaded text. The edited row is marked (style guide §4.3: tint, accent bar, `aria-current="true"`).
- **AC8 (save):** Changing List price to `1299.995` and pressing "Save" shows the banner "Price for SRV-R740-01 in USD updated", the field then shows `1299.9950`, "Save" is disabled again, and the table row shows `1,300.00` with a dotted underline and the tooltip "1,299.9950 USD exact".
- **AC9 (errors in the form):** Client validation as in 018 (no request sent): `1299.99500` → "At most 4 decimal places" after blur; an empty field + "Save" → "Price is required", banner "1 field needs fixing", focus on List price. A 422 from the server maps to the field the same way.
- **AC10 (not found in the UI):** `/price-books/1/prices/999/edit` and `/price-books/2/prices/5/edit` show the panel error state "Price not found" with a button "Back to price book" (→ `/price-books/<book id>`); the table stays visible.
- **AC11 (concurrency):** Last save wins: two saves of the same price from two tabs both succeed and the second value is stored (no conflict error), as in 005.
- **AC12 (accessibility):** axe reports 0 violations with the Edit price panel open and with errors shown, in dark and light; Escape or "Cancel" closes the panel, returns to `/price-books/1` and puts focus back on the row.

## Pricing examples
Stored values and their display after a change (017 display rules; no pricing step runs).

| Case | Inputs (before → `list_price` sent, currency) | Expected breakdown | Net (shown) |
|---|---|---|---|
| Half-up display edge | `1250.0000` → `"1299.995"` USD | stored `1299.9950`; display 1299.995 → 1300.00 (half-up), marker, tooltip `1,299.9950 USD exact` | `1,300.00` USD |
| JPY half-up | `150000.0000` → `"149999.5"` JPY | stored `149999.5000`; 0 decimals, 149999.5 → 150000, marker, tooltip `149,999.5000 JPY exact` | `150,000` JPY |
| No-op | `1299.9950` → `"1299.995"` USD | numerically equal, no write | `1,300.00` USD |
| To zero | `499.0000` → `"0"` USD | stored `0.0000`, no marker | `0.00` USD |

## Data model changes
None. `updated_at` = now (UTC) only when the value changes (AC4).

## API contract

`PATCH /api/price-books/{book_id}/prices/{price_id}`
```json
{ "list_price": "1299.995" }
```
→ `200`
```json
{ "id": 5, "price_book_id": 1,
  "product": { "id": 5, "sku": "SRV-R740-01", "name": "Rack Server R740, 2x Xeon Silver, 128 GB", "is_active": true },
  "currency": "USD", "list_price": "1299.9950", "is_active": true,
  "created_at": "2026-12-17T09:00:00Z", "updated_at": "2026-12-17T11:20:00Z", "deactivated_at": null }
```

| Case | Status | Body |
|---|---|---|
| `{}` | 422 | `{"detail":[{"loc":["body","list_price"],"msg":"Price is required","type":"value_error"}]}` |
| other field | 422 | Pydantic "extra fields not permitted", `loc ["body","currency"]` |
| price rules | 422 | as 018 |
| price not in book | 404 | `{"detail":"Price 5 not found in price book 2"}` |
| unknown book | 404 | `{"detail":"Price book 99 not found"}` |

`extra="forbid"`; the `list_price` validator is 018's (`PriceIn` from `backend/app/schemas_money.py`, response `MoneyOut`), so 019 inherits every 018 AC3 row, including `"-0"` / `"-0.00"` → `0.0000` and leading zeros normalised (`"01299.995"` → `1299.9950`, spike 014). Equality for AC4 is a `Decimal` comparison of the quantised values in the service (never a string or float comparison; never `Entry.list_price == x` in SQL for the no-op decision: the SQL `=` also works, but `>`/`<` do not on SQLite, spike 014 Q6). `Money` returns `Decimal` on both SQLite and Postgres. The service passes a `Decimal` to the ORM.

## UI
```
| ← Price books                                                       | Edit price                         |
| Standard (Active)  Valid 2026-01-01 → open-ended · Current  [+ Add price] | Product   SRV-R740-01 — Rack Ser… |
| SKU ↑         | PRODUCT                 |  LIST PRICE | CUR | STATUS | Currency  USD — US dollar          |
| SRV-R740-01 ▌ | Rack Server R740, 2x X… |    1,250.00 | USD | (Active)◄ | List price * [   1250.0000 ] USD |
|                                                                      | Status    (Active)                 |
|                                                                      |            [Cancel] [Save]         |
```
- Price rows become actionable (`onRowAction`) → `/price-books/:id/prices/:priceId/edit`. Panel `price-form` with H2 "Edit price"; Product and Currency as read-only text (`price-product`, `price-currency`), List price `field-list-price` prefilled with the API string, status badge `status-badge`.
- "Save" enabled when the List price text differs from the loaded text (no numeric comparison in the browser); after success the field shows the returned `list_price`.
- Loading: skeleton fields. Not found: `error-state`, "Price not found", "Back to price book".
- Invalidate the book's prices on success.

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
App: http://localhost:5173/price-books/1 · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. Run the API block in order; re-seed with `--reset` before the UI block.

Before A1 note `SELECT created_at, updated_at FROM price_book_entries WHERE id = 5;` (T_created, T_before). After A1 note `updated_at` again (T_A1).

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `PATCH /api/price-books/1/prices/5` `{"list_price":"1299.995"}` | 200 | `list_price` `"1299.9950"`, `currency` `USD`, `product.sku` `SRV-R740-01`, `is_active` true, `created_at` = T_created, `updated_at` > T_before |
| A2 | AC4 | `PATCH /api/price-books/1/prices/5` `{"list_price":"1299.9950"}` | 200 | `list_price` `"1299.9950"`; `updated_at` = T_A1 |
| A3 | AC4 | `PATCH /api/price-books/1/prices/5` `{"list_price":"01299.995"}` | 200 | unchanged; `updated_at` = T_A1 |
| A4 | AC2 | `PATCH /api/price-books/1/prices/5` `{}` | 422 | `loc` `["body","list_price"]`, "Price is required" |
| A5 | AC2 | `PATCH …/1/prices/5` `{"list_price":"1300.00","currency":"EUR"}` | 422 | an error with `loc` `["body","currency"]` (extra field) |
| A6 | AC2 | `PATCH …/1/prices/5` `{"list_price":"1300.00","product_id":6}` | 422 | `loc` `["body","product_id"]` (extra field) |
| A7 | AC3 | `PATCH …/1/prices/5` `{"list_price":"-1"}` | 422 | "Price cannot be negative" |
| A8 | AC3 | `PATCH …/1/prices/5` `{"list_price":1300}` | 422 | `Price must be a string, e.g. "1249.99"` |
| A9 | AC3 | `PATCH …/1/prices/5` `{"list_price":"12.34567"}` | 422 | "At most 4 decimal places" |
| A10 | AC5 | `PATCH /api/price-books/1/prices/8` `{"list_price":"149999.5"}` | 200 | `currency` `JPY`, `list_price` `"149999.5000"` |
| A11 | AC5 | `PATCH /api/price-books/1/prices/11` `{"list_price":"1175.00"}` | 200 | `list_price` `"1175.0000"`, `is_active` false, `deactivated_at` unchanged |
| A12 | AC5 | `PATCH /api/price-books/1/prices/4` `{"list_price":"700.00"}` (inactive product SRV-EDGE-02) | 200 | `list_price` `"700.0000"`, `product.is_active` false |
| A13 | AC5 | `PATCH /api/price-books/1/prices/7` `{"list_price":"0"}` | 200 | `"0.0000"` |
| A14 | AC5 | `PATCH /api/price-books/4/prices/20` `{"list_price":"989.00"}` (inactive book) | 200 | `"989.0000"` |
| A15 | AC6 | `PATCH /api/price-books/2/prices/5` `{"list_price":"1.00"}` | 404 | `{"detail":"Price 5 not found in price book 2"}` |
| A16 | AC6 | `PATCH /api/price-books/1/prices/999` `{"list_price":"1.00"}` | 404 | `{"detail":"Price 999 not found in price book 1"}` |
| A17 | AC6 | `PATCH /api/price-books/99/prices/5` `{"list_price":"1.00"}` | 404 | `{"detail":"Price book 99 not found"}` |
| A18 | AC6 | `GET /api/price-books/1/prices` | 200 | `total` 11 (no price created) |
| A19 | AC5, AC3 | `PATCH /api/price-books/1/prices/1` `{"list_price":"-0.00"}` | 200 | `list_price` `"0.0000"` (not `"-0.0000"`), `product.sku` `CAB-CAT6A-50`, `currency` `USD` |
| A20 | AC3 | `PATCH /api/price-books/1/prices/1` `{"list_price":"NaN"}`; then `"١٢٣"` (Arabic-Indic digits) | 422, 422 | each `type` `value_error`, `loc` `["body","list_price"]`, "Enter a number, e.g. 1249.99" |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC1 | A1 | `SELECT product_id, currency, list_price, is_active, created_at = '<T_created>', updated_at > '<T_before>' FROM price_book_entries WHERE id = 5;` | `5|USD|1299.9950|1|1|1` |
| S2 | AC4 | A2, A3 | `SELECT list_price, updated_at = '<T_A1>' FROM price_book_entries WHERE id = 5;` | `1299.9950|1` (no write) |
| S3 | AC2, AC3 | A4–A9 | `SELECT product_id, currency, list_price, updated_at = '<T_A1>' FROM price_book_entries WHERE id = 5;` | `5|USD|1299.9950|1` |
| S4 | AC5 | A10–A14 | `SELECT id, list_price, is_active FROM price_book_entries WHERE id IN (4, 7, 8, 11, 20) ORDER BY id;` | `4|700.0000|1`, `7|0.0000|1`, `8|149999.5000|1`, `11|1175.0000|0`, `20|989.0000|1` |
| S5 | AC6 | A15–A18 | `SELECT COUNT(*) FROM price_book_entries;` and `SELECT list_price FROM price_book_entries WHERE id = 17;` | `20` and `2299.0000` (book 2's own prices untouched by A15) |
| S6 | AC1–AC6 | all API steps | `SELECT COUNT(*) FROM price_book_entries WHERE (is_active = 1 AND deactivated_at IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL);` and `SELECT price_book_id, product_id, currency, COUNT(*) FROM price_book_entries GROUP BY 1, 2, 3 HAVING COUNT(*) > 1;` | `0` and no rows |
| S7 | AC8 | U2 | `SELECT list_price FROM price_book_entries WHERE id = 5;` | `1299.9950` |
| S8 | AC9 | U3, U4 | same as S7 | `1299.9950` (client-blocked saves wrote nothing) |
| S9 | AC5 | U6, U7 | `SELECT id, list_price, is_active FROM price_book_entries WHERE id IN (8, 11) ORDER BY id;` | `8|149999.5000|1`, `11|1175.0000|0` |
| S10 | AC11 | U9 | `SELECT list_price FROM price_book_entries WHERE id = 9;` | `1795.0000` (tab B) |
| S11 | AC7, AC10, AC12 | U1, U8, U10 | `SELECT COUNT(*) FROM price_book_entries;` | `20` (opening panels writes nothing) |
| S12 | AC5, AC3 | A19, A20 | `SELECT list_price, typeof(list_price) FROM price_book_entries WHERE id = 1;` (on Postgres: `pg_typeof`, `numeric`) | `0.0000|text` after A19, still `0.0000|text` after A20 (the 422s wrote nothing) |
| S13 | AC5, AC8 | U12 | `SELECT list_price, typeof(list_price) FROM price_book_entries WHERE id = 1;` | `0.0000|text` (not `-0.0000`) |

### UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC7 | Open `http://localhost:5173/price-books/1`, click the row `SRV-R740-01` with currency `USD` | URL `/price-books/1/prices/5/edit`; panel "Edit price": Product `SRV-R740-01 — Rack Server R740, 2x Xeon Silver, 128 GB`, Currency `USD — US dollar` (both read-only text), List price `1250.0000` with "USD" after it, Status "Active"; "Save" disabled; the row is marked |
| U2 | AC8 | Replace List price with `1299.995`, click "Save" | Banner "Price for SRV-R740-01 in USD updated"; field shows `1299.9950`; "Save" disabled; the row shows `1,300.00` with a dotted underline; hover/focus: "1,299.9950 USD exact" |
| U3 | AC9 | Type `1299.99500`, press Tab, click "Save" | "At most 4 decimal places"; banner "1 field needs fixing"; DevTools Network: no `PATCH` |
| U4 | AC9 | Clear the field, click "Save" | "Price is required"; banner "1 field needs fixing"; focus in List price; no `PATCH` |
| U5 | AC12 | Press Escape | Panel closes, URL `/price-books/1`, focus back on the SRV-R740-01 USD row |
| U6 | AC5, AC8 | Open the `SVC-INST-DAY` row, List price `149999.5`, Save | Banner "Price for SVC-INST-DAY in JPY updated"; the row shows `150,000` with a dotted underline; tooltip "149,999.5000 JPY exact" |
| U7 | AC5 | Open the `SRV-R740-01` `EUR` row (badge "Inactive"), List price `1175`, Save | Banner "Price for SRV-R740-01 in EUR updated"; row `1,175.00 EUR`, still "Inactive" |
| U8 | AC10 | Open `http://localhost:5173/price-books/1/prices/999/edit`, then `/price-books/2/prices/5/edit` | Panel "Price not found" with "Back to price book"; it goes to `/price-books/1` (resp. `/price-books/2`); the table stays visible |
| U9 | AC11 | Open `/price-books/1/prices/9/edit` (`SW-ERP-ENT`) in two tabs. Tab A: `1790`, Save. Tab B (not reloaded): `1795`, Save | Both show "Price for SW-ERP-ENT in USD updated"; after reloading `/price-books/1` the row reads `1,795.00 USD` |
| U10 | AC12 | Open the panel, show errors (U4), run **axe DevTools** in dark and light (automated: `vitest-axe`) | 0 violations |
| U11 | AC4 | Open the SRV-R740-01 USD row again (field `1299.9950`), type `1299.995`, Save | "Save" becomes enabled (the text differs); the save succeeds with the "updated" banner; `SELECT updated_at FROM price_book_entries WHERE id = 5;` shows the same value as right after U2 (no write) |
| U12 | AC5, AC8 | Open the `CAB-CAT6A-50` `USD` row (`/price-books/1/prices/1/edit`), List price `-0.00`, Tab, Save | No error under List price; banner "Price for CAB-CAT6A-50 in USD updated"; the field shows `0.0000`; the row shows `0.00 USD` with no dotted underline |
| U13 | AC7 | On `/price-books/1`, click exactly on the price digits of `STO-NAS-24T` (`3,150.50`, dotted underline), then press the browser's Back button once | The panel opens for `STO-NAS-24T`; one Back closes it (the row opens once, not twice). Hovering the price still shows the exact value |
| U14 | AC8 | DevTools › Network › "3G": open the `SW-ERP-ENT` row, List price `1900`, Save, and press "+ Add price" and another row while it saves | Nothing switches until the save ends; exactly one `PATCH`; then the "updated" banner. Turn throttling off |
| U15 | AC9 | Open the `SW-ERP-ENT` row, turn on DevTools › Network › "Offline", type another price, Save; then type the original price back. Turn "Offline" off | After Save: a "Could not…" banner, and the typed text stays. With the original text back: the banner is gone and "Save" is disabled |

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Deactivating/reactivating a price (020).
- Changing a price's product or currency (add a new price instead).
- A history of price changes (see Open questions), effective-dated price changes, mass price updates (e.g. "+5% on all USD prices").
- Optimistic locking / "unsaved changes" warning.

## Open questions
Proposed defaults in bold. Nothing is decided until Gate 1.
1. **Price change history:** record every change of `list_price` (old → new, when), like the product change log (008)? Pricing managers often need this for audits. Default: **not in this epic**; propose a follow-up slice "Price change log" if wanted.
2. **Inactive prices can be changed** (like inactive products in 005). Default: **yes**.
3. **Last save wins** (no optimistic locking), as in 005. Default: **yes**.
