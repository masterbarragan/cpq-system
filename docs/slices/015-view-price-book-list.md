---
id: 015
type: story
epic: Price books
title: View the price book list (names, validity dates, status)
status: committed
approved_on: 2026-12-21
jira: PLAY-93
jira_epic: PLAY-91
depends_on: [001, 002]
---

> **Build order (Price books epic):** 014 (spike) → **015** → 016 → 017 → 018 → 019 → 020 → 021 → 022 → 023. This slice stores no money, so it can be built while spike 014 runs. It replaces the "Not available yet" placeholder of step 02.

## User story
As a **pricing manager**, I want to open "02 Price books" and see every price book with its validity dates and status, so that I know which price lists exist and which ones apply today before I look at or change any price.

## Acceptance criteria
- **AC1 (list API):** Given the DB is seeded with `uv run python -m app.seed --reset`, When I call `GET /api/price-books`, Then I get `200` with `total: 6` and the 6 books sorted by name case-insensitively (tie-breaker `id`): `Distributor` (id 6), `List 2025` (2), `List 2030` (3), `Partner (retired)` (4), `QA display cases` (5), `Standard` (1). Each item has `id`, `name`, `valid_from` and `valid_to` (`YYYY-MM-DD` strings; `valid_to` may be `null` = open-ended), `validity`, `is_active`, `created_at`, `updated_at`, `deactivated_at`. Active and inactive books are both returned.
- **AC2 (validity rule):** `validity` is computed by the API from today's **UTC** date `T`, with both dates inclusive: `"upcoming"` if `T < valid_from`; `"expired"` if `valid_to` is not null and `T > valid_to`; otherwise `"current"`. It does not depend on `is_active`. With the seed (stable until 2029-12-31): Standard, QA display cases, Distributor and Partner (retired) are `current`; List 2025 is `expired`; List 2030 is `upcoming`. Boundaries: a book with `valid_to` = today is `current`; `valid_to` = yesterday is `expired`; `valid_from` = today is `current`; `valid_from` = tomorrow is `upcoming`.
- **AC3 (read one):** `GET /api/price-books/1` returns `200` with Standard (same shape as a list item); `GET /api/price-books/99` returns `404 {"detail": "Price book 99 not found"}`; `GET /api/price-books/abc` returns `422` (`loc ["path","id"]`).
- **AC4 (screen):** Given the seeded DB, When I open `http://localhost:5173/price-books`, Then I see the H1 "Price books", the count "6 price books" and a table labelled "Price books" with columns NAME, VALID FROM, VALID TO, VALIDITY, STATUS and 6 rows in the AC1 order. Dates show as `YYYY-MM-DD` in DM Mono; an empty `valid_to` shows the text "Open-ended"; VALIDITY shows the text "Current", "Upcoming" or "Expired" (plain text, not a badge).
- **AC5 (status badge):** `Partner (retired)` shows a badge "Inactive"; the other 5 show "Active" (text + colour, never colour alone).
- **AC6 (stepper):** On `/price-books` the step "02 Price books" is current (`aria-current="step"`) and its sub-label reads "6 price books" (all books, active and inactive) instead of "Not available yet"; on `/catalog` the 02 sub-label also reads "6 price books". "03 Pricing" still shows its placeholder.
- **AC7 (empty):** Given `uv run python -m app.seed --reset --empty`, When I call `GET /api/price-books`, Then I get `{"items": [], "total": 0}`; `/price-books` shows the empty state (`data-testid="empty-state"`) titled "No price books yet" with the sentence "Price books you create will appear here." (no button in this slice; the "+ New price book" CTA arrives in 016) and the 02 sub-label reads "0 price books".
- **AC8 (loading + error):** Given the API is not running, When I open `/price-books`, Then after the request fails I see the error state (`data-testid="error-state"`, `role="alert"`) titled "Could not load price books" with a "Retry" button; after starting the API, "Retry" loads the 6 rows. While loading, skeleton rows (`data-testid="loading"`, `aria-busy="true"`).
- **AC9 (seed + migration):** After `uv run alembic upgrade head` and `uv run python -m app.seed --reset` run twice, the DB has exactly 6 price books with the ids, names, dates and flags of the seed table below, no duplicate names (case-insensitive), and the DB itself rejects a book whose `valid_to` is before its `valid_from` (CHECK constraint). `seed --reset --empty` leaves 0 price books and the 7 categories.
- **AC10 (accessibility):** axe (`wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice`) reports 0 violations on `/price-books` in dark/compact, dark/comfortable, light/compact, light/comfortable and in the empty state; keyboard only: Tab reaches the 3 stepper links, the 2 toggles and the table (one Tab stop), each with a visible focus ring.

## Data model changes
Migration `0005_price_books` (next free revision at build time; `0004` is `0004_product_changes`):

`price_books`
| Column | Type | Notes |
|---|---|---|
| `id` | INTEGER PK | |
| `name` | VARCHAR(60) NOT NULL | unique **case-insensitively**: unique index `ux_price_books_name_ci` on `lower(name)` (same pattern as categories) |
| `valid_from` | DATE NOT NULL | first day the book applies (inclusive) |
| `valid_to` | DATE NULL | last day the book applies (inclusive); NULL = open-ended |
| `is_active` | BOOLEAN NOT NULL DEFAULT true | soft delete flag (1/0 in SQLite) |
| `created_at` | DATETIME NOT NULL | UTC |
| `updated_at` | DATETIME NOT NULL | UTC |
| `deactivated_at` | DATETIME NULL | set when `is_active` becomes false (current state only) |

- `CHECK (valid_to IS NULL OR valid_to >= valid_from)` named `ck_price_books_validity`.
- **No currency column on the book:** each price carries its own currency (slice 017; see Open questions).
- **Postgres:** the migration enables row level security on `price_books` (010 AC5 guard: every `public` table).
- `validity` is computed, never stored.

### Seed (`backend/app/seed.py`)
- `--reset` deletes price books too (after `product_changes`, before products and categories; later slices add their tables before this one). `--empty` now means: categories only (no products **and no price books**); 002 AC6 is unchanged.
- On Postgres `_fix_sequences` also covers `price_books` (fixed ids, 010 AC6).
- Price books (fixed ids). Dates are chosen so every QA expectation is stable until **2029-12-31**:

| id | name | valid_from | valid_to | is_active | validity (until 2029-12-31) |
|---|---|---|---|---|---|
| 1 | Standard | 2026-01-01 | NULL | yes | current |
| 2 | List 2025 | 2025-01-01 | 2025-12-31 | yes | expired |
| 3 | List 2030 | 2030-01-01 | NULL | yes | upcoming |
| 4 | Partner (retired) | 2024-01-01 | NULL | **no** | current |
| 5 | QA display cases | 2026-01-01 | NULL | yes | current |
| 6 | Distributor | 2026-01-01 | NULL | yes | current |

Inactive seed rows get `deactivated_at` = seed time. (Prices for these books are seeded by slice 017.)

## API contract

`GET /api/price-books` → `200`
```json
{
  "items": [
    { "id": 6, "name": "Distributor", "valid_from": "2026-01-01", "valid_to": null, "validity": "current",
      "is_active": true, "created_at": "2026-12-17T09:00:00Z", "updated_at": "2026-12-17T09:00:00Z", "deactivated_at": null },
    { "id": 2, "name": "List 2025", "valid_from": "2025-01-01", "valid_to": "2025-12-31", "validity": "expired",
      "is_active": true, "created_at": "2026-12-17T09:00:00Z", "updated_at": "2026-12-17T09:00:00Z", "deactivated_at": null }
  ],
  "total": 6
}
```
- Order: `lower(name)` asc, then `id` asc. No query parameters in this slice (unknown ones are ignored).
- `validity` ∈ `"current"`, `"upcoming"`, `"expired"` (AC2). Dates are `YYYY-MM-DD`; timestamps ISO 8601 UTC with `Z`.

`GET /api/price-books/{id}` → `200` one item, or `404 {"detail": "Price book 99 not found"}`. Non-integer id → `422` (FastAPI path validation).

## UI

Route `/price-books` replaces the placeholder of 002.
```
| ( 01 Catalog / 10 products )--( 02 Price books / 6 price books )- -( 03 Pricing / Not available yet ) |
| Price books  6 price books                                                                            |
| NAME ↑              | VALID FROM | VALID TO   | VALIDITY | STATUS     |                               |
| Distributor         | 2026-01-01 | Open-ended | Current  | (Active)   |                               |
| List 2025           | 2025-01-01 | 2025-12-31 | Expired  | (Active)   |                               |
| List 2030           | 2030-01-01 | Open-ended | Upcoming | (Active)   |                               |
| Partner (retired)   | 2024-01-01 | Open-ended | Current  | (Inactive) |                               |
| QA display cases    | 2026-01-01 | Open-ended | Current  | (Active)   |                               |
| Standard            | 2026-01-01 | Open-ended | Current  | (Active)   |                               |
```
- Table per style guide §4.3, fixed-order variant: `aria-label="Price books"`, `data-testid="price-book-table"`, rows `price-book-row-<id>`, NAME is the row header with the static "↑" (`aria-sort="ascending"`, no sorting). Dates mono, `tabular-nums`; "Open-ended" in `textMuted` (Manrope). VALIDITY is plain text (no new badge colours; style guide §4.4 requires verified token pairs for new statuses). Status badge §4.4.
- New size token for the date columns (e.g. `size.colDate`), documented in style guide §3.8 by frontend-dev; no one-off pixel values.
- Rows are **not** actionable in this slice (the detail page arrives in 017).
- Count `data-testid="price-book-count"`. States: loading skeleton (§4.10, "Loading price books"), error (§4.11, "Could not load price books"), empty "no data yet" (§4.3) without CTA.
- Stepper sub-label for 02 from `GET /api/price-books` `total` ("1 price book" / "N price books").
- API client `frontend/src/api/priceBooks.ts`; feature folder `frontend/src/features/priceBooks/`.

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
App: http://localhost:5173/price-books · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db` (from the repo root), or `uv run python -m sqlite3 cpq.db "<query>"` from `backend/`. SQL results are written as tuples; the sqlite3 shell shows them separated by `|`, with NULL as empty. Expected values assume today is between 2026-12-17 and 2029-12-31 (UTC).

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `GET http://localhost:8000/api/price-books` | 200 | `total` 6; `items[].name` in order `Distributor, List 2025, List 2030, Partner (retired), QA display cases, Standard`; `items[].id` `6, 2, 3, 4, 5, 1` |
| A2 | AC1, AC2 | same as A1, inspect `items[5]` | 200 | `{"id":1,"name":"Standard","valid_from":"2026-01-01","valid_to":null,"validity":"current","is_active":true,"deactivated_at":null}`; `created_at` ends with `Z` |
| A3 | AC2 | same, inspect `items[1]` | 200 | `{"id":2,"name":"List 2025","valid_from":"2025-01-01","valid_to":"2025-12-31","validity":"expired","is_active":true}` |
| A4 | AC2 | same, inspect `items[2]` | 200 | `{"id":3,"name":"List 2030","valid_from":"2030-01-01","valid_to":null,"validity":"upcoming"}` |
| A5 | AC1, AC2 | same, inspect `items[3]` | 200 | `{"id":4,"name":"Partner (retired)","validity":"current","is_active":false}`, `deactivated_at` not null |
| A6 | AC3 | `GET /api/price-books/1` | 200 | `name` `Standard`, `validity` `current` |
| A7 | AC3 | `GET /api/price-books/99` | 404 | `{"detail":"Price book 99 not found"}` |
| A8 | AC3 | `GET /api/price-books/abc` | 422 | `detail[0].loc` `["path","id"]` |
| A9 | AC1 | `GET /api/price-book` (singular) | 404 | `{"detail":"Not Found"}` |
| A10 | AC2 | after S7 step 1: `GET /api/price-books/6` | 200 | `valid_to` = today (UTC), `validity` `current` |
| A11 | AC2 | after S7 step 2: `GET /api/price-books/6` | 200 | `valid_to` = yesterday, `validity` `expired` |
| A12 | AC2 | after S7 step 3: `GET /api/price-books/6` | 200 | `valid_from` = today, `valid_to` null, `validity` `current` |
| A13 | AC2 | after S7 step 4: `GET /api/price-books/6` | 200 | `valid_from` = tomorrow, `validity` `upcoming`. Then run `uv run python -m app.seed --reset` |
| A14 | AC7 | stop the API, `uv run python -m app.seed --reset --empty`, start the API, `GET /api/price-books` | 200 | `{"items":[],"total":0}` |
| A15 | AC9 | `uv run python -m app.seed --reset` twice, then `GET /api/price-books` | 200 | `total` 6 (not 12) |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC9 | Setup | `SELECT version_num FROM alembic_version;` | exactly 1 row: `0005` (or the revision this slice created) |
| S2 | AC1, AC9 | Setup | `SELECT id, name, valid_from, valid_to, is_active, deactivated_at IS NOT NULL FROM price_books ORDER BY id;` | `(1, 'Standard', '2026-01-01', None, 1, 0)`, `(2, 'List 2025', '2025-01-01', '2025-12-31', 1, 0)`, `(3, 'List 2030', '2030-01-01', None, 1, 0)`, `(4, 'Partner (retired)', '2024-01-01', None, 0, 1)`, `(5, 'QA display cases', '2026-01-01', None, 1, 0)`, `(6, 'Distributor', '2026-01-01', None, 1, 0)` |
| S3 | AC9 | Setup | `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'price_books' AND sql LIKE '%lower(name)%';` | `ux_price_books_name_ci` |
| S4 | AC9 | A15 | `SELECT COUNT(*), COUNT(DISTINCT lower(name)) FROM price_books;` | `(6, 6)` |
| S5 | AC9 | Setup | `INSERT INTO price_books (name, valid_from, valid_to, is_active, created_at, updated_at) VALUES ('QA bad dates', '2026-02-01', '2026-01-31', 1, datetime('now'), datetime('now'));` then `SELECT COUNT(*) FROM price_books;` | `Runtime error: CHECK constraint failed: ck_price_books_validity` (wording may vary by sqlite3 version); count `6` |
| S6 | AC1, AC5 | Setup | `SELECT COUNT(*) FROM price_books WHERE (is_active = 1 AND deactivated_at IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL);` | `0` |
| S7 | AC2 | Setup (write steps, QA only; restore with `seed --reset` after A13) | 1. `UPDATE price_books SET valid_to = date('now') WHERE id = 6;` → A10. 2. `UPDATE price_books SET valid_to = date('now', '-1 day') WHERE id = 6;` → A11. 3. `UPDATE price_books SET valid_from = date('now'), valid_to = NULL WHERE id = 6;` → A12. 4. `UPDATE price_books SET valid_from = date('now', '+1 day') WHERE id = 6;` → A13. (`date('now')` is UTC in SQLite.) Check each with `SELECT valid_from, valid_to FROM price_books WHERE id = 6;` | each UPDATE succeeds; the SELECT shows the dates the API then reports |
| S8 | AC7 | A14 | `SELECT (SELECT COUNT(*) FROM price_books), (SELECT COUNT(*) FROM products), (SELECT COUNT(*) FROM categories);` | `(0, 0, 7)` |
| S9 | AC1–AC6, AC8, AC10 | after all API and UI steps (except S7) | `SELECT COUNT(*), MAX(updated_at) FROM price_books;` | `6` and the same `MAX(updated_at)` as right after Setup (reading never writes). The screen ACs are client rendering over this data |

### UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC4 | Open `http://localhost:5173/price-books` | H1 "Price books"; "6 price books"; columns NAME, VALID FROM, VALID TO, VALIDITY, STATUS; rows in order Distributor, List 2025, List 2030, Partner (retired), QA display cases, Standard |
| U2 | AC4, AC2 | Read the rows | Distributor `2026-01-01` / "Open-ended" / Current; List 2025 `2025-01-01` / `2025-12-31` / Expired; List 2030 `2030-01-01` / "Open-ended" / Upcoming; Partner (retired) `2024-01-01` / "Open-ended" / Current; QA display cases and Standard `2026-01-01` / "Open-ended" / Current. Dates in the mono font |
| U3 | AC5 | Look at STATUS | Partner (retired) "Inactive" (grey pill); the other 5 "Active" (blue pill) |
| U4 | AC6 | Look at the stepper | "02 Price books" is the filled (current) pill with sub-label "6 price books"; DevTools: its link has `aria-current="step"`; "03 Pricing" still "Not available yet" |
| U5 | AC6 | Click "01 Catalog" | Catalog table as before; the 02 pill (not current) still reads "6 price books" |
| U6 | AC4 | Click a price-book row | Nothing happens (rows open a detail page only from slice 017) |
| U7 | AC7 | Stop the API, `uv run python -m app.seed --reset --empty`, start the API, reload `/price-books` | Empty state, dashed icon box, title "No price books yet", text "Price books you create will appear here.", no button; 02 sub-label "0 price books". Then re-run `uv run python -m app.seed --reset` |
| U8 | AC8 | Stop the API, reload `/price-books` | Briefly skeleton rows, then "Could not load price books" and "Retry" |
| U9 | AC8 | Start the API, click "Retry" | The 6 rows load |
| U10 | AC10 | Reload, press Tab repeatedly from the address bar | Focus visits 01, 02, 03, theme chip, density chip, then the table (one stop); arrows move between cells; each stop has a visible ring |
| U11 | AC10 | Run the **axe DevTools** extension in each theme/density combination and in the empty state (the automated check is `vitest-axe` in `npm run test`) | 0 violations |
| U12 | AC4 | Make the window 1280 px wide | All 5 columns fit; no horizontal page scroll |
| U13 | AC6, AC8 | With the API still stopped after U8 (before U9), look at the 02 step; after U9, look again | "Unavailable" while the API is down, "6 price books" after Retry; never "Not available yet" |

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Prices, currencies, the price-book detail page (017).
- Creating (016), editing (021), deactivating/reactivating (022) a price book.
- Search, sort, filters (by status or validity) and pagination of the list.
- Showing any price in the catalog (see Open questions).
- Validity in a time zone other than UTC; time-of-day validity.

## Open questions
Proposed defaults in bold. Nothing is decided until Gate 1.
1. **Currency per price, not per book** (a book can hold USD, EUR, … prices side by side, as the design mock does). Alternative: one currency per book (then "Standard USD", "Standard EUR"). Default: **per price**.
2. **Validity dates on the book only**, not on each price. To change prices from a date, you create another book with its own dates. Default: **book only**.
3. **Overlapping books are allowed**; nothing picks a book automatically (whoever prices a line names the book; see 023). Default: **allowed, no precedence rule**.
4. **"Today" is the UTC date, both dates inclusive.** Default: **yes**.
5. **Validity shown as plain text**, not a coloured badge (a badge needs new token pairs with verified contrast). Default: **plain text**.
6. **Name rules** copied from categories: trimmed, required, at most 60 characters, unique case-insensitively among active **and** inactive books (rules enforced in 016). Default: **yes**.
7. **Does the catalog ever show a price** (backlog note question 4)? Default: **no**, price-book screens only.
