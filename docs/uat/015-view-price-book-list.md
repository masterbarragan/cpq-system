# UAT — Slice 015: View the price book list

**Jira:** [PLAY-93](https://masterbarragan.atlassian.net/browse/PLAY-93) · **Spec:** [docs/slices/015-view-price-book-list.md](../slices/015-view-price-book-list.md)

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

- **Order:** start with the UI block, on a freshly seeded database (6 price books, 10 products).
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`. Results print as tuples.
- **Paired rows:** A10–A13 each follow one step of S7. A14 goes with S8, and A15 with S4.
- **Dates:** the expected values hold until 2029-12-31 (UTC).
- **Afterwards:** run `uv run python -m app.seed --reset` from `backend/` to restore the data.

Mark each row ✅ or ❌, and add a note for anything that looks off.

> **2026-12-21:** the ✅ marks below are from a run by Claude at the human's request, on the local app. They don't replace the human's Gate 2 approval.

## UI

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|
| U1 | AC4 | Open `http://localhost:5173/price-books` | H1 "Price books"; "6 price books"; columns NAME, VALID FROM, VALID TO, VALIDITY, STATUS; rows in order Distributor, List 2025, List 2030, Partner (retired), QA display cases, Standard | ✅ | |
| U2 | AC4, AC2 | Read the rows | Distributor `2026-01-01` / "Open-ended" / Current; List 2025 `2025-01-01` / `2025-12-31` / Expired; List 2030 `2030-01-01` / "Open-ended" / Upcoming; Partner (retired) `2024-01-01` / "Open-ended" / Current; QA display cases and Standard `2026-01-01` / "Open-ended" / Current. Dates in the mono font | ✅ | |
| U3 | AC5 | Look at STATUS | Partner (retired) "Inactive" (grey pill); the other 5 "Active" (blue pill) | ✅ | |
| U4 | AC6 | Look at the stepper | "02 Price books" is the filled (current) pill with sub-label "6 price books"; DevTools: its link has `aria-current="step"`; "03 Pricing" still "Not available yet" | ✅ | |
| U5 | AC6 | Click "01 Catalog" | Catalog table as before; the 02 pill (not current) still reads "6 price books" | ✅ | |
| U6 | AC4 | Click a price-book row | Nothing happens (rows open a detail page only from slice 017) | ✅ | |
| U7 | AC7 | Stop the API, `uv run python -m app.seed --reset --empty`, start the API, reload `/price-books` | Empty state, dashed icon box, title "No price books yet", text "Price books you create will appear here.", no button; 02 sub-label "0 price books". Then re-run `uv run python -m app.seed --reset` | ✅ | |
| U8 | AC8 | Stop the API, reload `/price-books` | Briefly skeleton rows, then "Could not load price books" and "Retry" | ✅ | The error came too fast to see the skeleton, so it was checked by slowing the request inside the page |
| U9 | AC8 | Start the API, click "Retry" | The 6 rows load | ✅ | |
| U10 | AC10 | Reload, press Tab repeatedly from the address bar | Focus visits 01, 02, 03, theme chip, density chip, then the table (one stop); arrows move between cells; each stop has a visible ring | ✅ | Ring seen on screen for the density chip, a row and a cell; the 3 stepper links and the theme chip by computed style |
| U11 | AC10 | Run the **axe DevTools** extension in each theme/density combination and in the empty state (the automated check is `vitest-axe` in `npm run test`) | 0 violations | ✅ | axe-core run directly, not the DevTools extension. List: all 4 combinations. Empty state: dark and light, compact only |
| U12 | AC4 | Make the window 1280 px wide | All 5 columns fit; no horizontal page scroll | ✅ | |

Row added during the build (also in the spec's QA steps):

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|
| U13 | AC6, AC8 | With the API still stopped after U8 (before U9), look at the 02 step; after U9, look again | "Unavailable" while the API is down, "6 price books" after Retry; never "Not available yet" | ✅ | |

## API

Use "Try it out" in http://localhost:8000/docs.

| # | AC | Request | Status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| A1 | AC1 | `GET http://localhost:8000/api/price-books` | 200 | `total` 6; `items[].name` in order `Distributor, List 2025, List 2030, Partner (retired), QA display cases, Standard`; `items[].id` `6, 2, 3, 4, 5, 1` | ✅ | |
| A2 | AC1, AC2 | same as A1, inspect `items[5]` | 200 | `{"id":1,"name":"Standard","valid_from":"2026-01-01","valid_to":null,"validity":"current","is_active":true,"deactivated_at":null}`; `created_at` ends with `Z` | ✅ | |
| A3 | AC2 | same, inspect `items[1]` | 200 | `{"id":2,"name":"List 2025","valid_from":"2025-01-01","valid_to":"2025-12-31","validity":"expired","is_active":true}` | ✅ | |
| A4 | AC2 | same, inspect `items[2]` | 200 | `{"id":3,"name":"List 2030","valid_from":"2030-01-01","valid_to":null,"validity":"upcoming"}` | ✅ | |
| A5 | AC1, AC2 | same, inspect `items[3]` | 200 | `{"id":4,"name":"Partner (retired)","validity":"current","is_active":false}`, `deactivated_at` not null | ✅ | |
| A6 | AC3 | `GET /api/price-books/1` | 200 | `name` `Standard`, `validity` `current` | ✅ | |
| A7 | AC3 | `GET /api/price-books/99` | 404 | `{"detail":"Price book 99 not found"}` | ✅ | |
| A8 | AC3 | `GET /api/price-books/abc` | 422 | `detail[0].loc` `["path","id"]` | ✅ | |
| A9 | AC1 | `GET /api/price-book` (singular) | 404 | `{"detail":"Not Found"}` | ✅ | |
| A10 | AC2 | after S7 step 1: `GET /api/price-books/6` | 200 | `valid_to` = today (UTC), `validity` `current` | ✅ | |
| A11 | AC2 | after S7 step 2: `GET /api/price-books/6` | 200 | `valid_to` = yesterday, `validity` `expired` | ✅ | |
| A12 | AC2 | after S7 step 3: `GET /api/price-books/6` | 200 | `valid_from` = today, `valid_to` null, `validity` `current` | ✅ | |
| A13 | AC2 | after S7 step 4: `GET /api/price-books/6` | 200 | `valid_from` = tomorrow, `validity` `upcoming`. Then run `uv run python -m app.seed --reset` | ✅ | Reseeded afterwards |
| A14 | AC7 | stop the API, `uv run python -m app.seed --reset --empty`, start the API, `GET /api/price-books` | 200 | `{"items":[],"total":0}` | ✅ | |
| A15 | AC9 | `uv run python -m app.seed --reset` twice, then `GET /api/price-books` | 200 | `total` 6 (not 12) | ✅ | |

## Backend / SQL

| # | AC | After step | Query | Expected | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| S1 | AC9 | Setup | `SELECT version_num FROM alembic_version;` | exactly 1 row: `0005` (or the revision this slice created) | ✅ | |
| S2 | AC1, AC9 | Setup | `SELECT id, name, valid_from, valid_to, is_active, deactivated_at IS NOT NULL FROM price_books ORDER BY id;` | `(1, 'Standard', '2026-01-01', None, 1, 0)`, `(2, 'List 2025', '2025-01-01', '2025-12-31', 1, 0)`, `(3, 'List 2030', '2030-01-01', None, 1, 0)`, `(4, 'Partner (retired)', '2024-01-01', None, 0, 1)`, `(5, 'QA display cases', '2026-01-01', None, 1, 0)`, `(6, 'Distributor', '2026-01-01', None, 1, 0)` | ✅ | |
| S3 | AC9 | Setup | `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'price_books' AND sql LIKE '%lower(name)%';` | `ux_price_books_name_ci` | ✅ | |
| S4 | AC9 | A15 | `SELECT COUNT(*), COUNT(DISTINCT lower(name)) FROM price_books;` | `(6, 6)` | ✅ | |
| S5 | AC9 | Setup | `INSERT INTO price_books (name, valid_from, valid_to, is_active, created_at, updated_at) VALUES ('QA bad dates', '2026-02-01', '2026-01-31', 1, datetime('now'), datetime('now'));` then `SELECT COUNT(*) FROM price_books;` | `Runtime error: CHECK constraint failed: ck_price_books_validity` (wording may vary by sqlite3 version); count `6` | ✅ | Reported as `IntegrityError`; count 6 |
| S6 | AC1, AC5 | Setup | `SELECT COUNT(*) FROM price_books WHERE (is_active = 1 AND deactivated_at IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL);` | `0` | ✅ | |
| S7 | AC2 | Setup (write steps, QA only; restore with `seed --reset` after A13) | 1. `UPDATE price_books SET valid_to = date('now') WHERE id = 6;` → A10. 2. `UPDATE price_books SET valid_to = date('now', '-1 day') WHERE id = 6;` → A11. 3. `UPDATE price_books SET valid_from = date('now'), valid_to = NULL WHERE id = 6;` → A12. 4. `UPDATE price_books SET valid_from = date('now', '+1 day') WHERE id = 6;` → A13. (`date('now')` is UTC in SQLite.) Check each with `SELECT valid_from, valid_to FROM price_books WHERE id = 6;` | each UPDATE succeeds; the SELECT shows the dates the API then reports | ✅ | |
| S8 | AC7 | A14 | `SELECT (SELECT COUNT(*) FROM price_books), (SELECT COUNT(*) FROM products), (SELECT COUNT(*) FROM categories);` | `(0, 0, 7)` | ✅ | |
| S9 | AC1–AC6, AC8, AC10 | after all API and UI steps (except S7) | `SELECT COUNT(*), MAX(updated_at) FROM price_books;` | `6` and the same `MAX(updated_at)` as right after Setup (reading never writes). The screen ACs are client rendering over this data | ✅ | |
