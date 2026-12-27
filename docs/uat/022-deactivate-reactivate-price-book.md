# UAT — Slice 022: Deactivate and reactivate a price book

**Jira:** [PLAY-100](https://masterbarragan.atlassian.net/browse/PLAY-100) · **Spec:** [docs/slices/022-deactivate-reactivate-price-book.md](../slices/022-deactivate-reactivate-price-book.md)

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

- **Order:** API first, in order, with S1–S7 at the step named in "After step". Then run `uv run python -m app.seed --reset` again and do the UI block with S8–S12. Re-seed at the end.
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`, one statement at a time. Results print as tuples (`None` = NULL).
- **Times to note:** before A1 run `SELECT MAX(updated_at) FROM price_book_entries WHERE price_book_id = 1;` and note it (T_prices). Run S3 once before A3 and again after A4.

Mark each row ✅ or ❌, and add a note for anything that looks off.

**Run by Claude on 2026-12-26** on the local app, at the human's request: every row passed. The marks below are from that run and don't replace the human's approval.

## API

| # | AC | Request | Status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| A1 | AC1 | `POST /api/price-books/1/deactivate` | 200 | `is_active` false, `deactivated_at` = `updated_at` (not null), `name` `Standard`, `valid_from` `2026-01-01`, `validity` `current`, `price_count` 11 | ✅ |  |
| A2 | AC2 | `GET /api/price-books/1/prices` | 200 | `total` 11; same `list_price` values as 017 (e.g. STO-NAS-24T `"3150.4950"`); 10 items `is_active` true, id 11 false | ✅ |  |
| A3 | AC4 | `POST /api/price-books/1/deactivate` again | 409 | `{"detail":"Price book Standard is already inactive"}` | ✅ |  |
| A4 | AC4 | `POST /api/price-books/5/reactivate` | 409 | `{"detail":"Price book QA display cases is already active"}` | ✅ |  |
| A5 | AC3 | `POST /api/price-books/4/reactivate` | 200 | `is_active` true, `deactivated_at` null | ✅ |  |
| A6 | AC5 | `POST /api/price-books/99/deactivate`; `POST /api/price-books/99/reactivate` | 404, 404 | `{"detail":"Price book 99 not found"}` | ✅ |  |
| A7 | AC5 | `DELETE /api/price-books/1` (curl `-X DELETE`) | 405 | `{"detail":"Method Not Allowed"}` | ✅ |  |
| A8 | AC6 | `GET /api/price-books` | 200 | `total` 6; Standard `is_active` false; Partner (retired) `is_active` true | ✅ |  |
| A9 | AC6 | `PATCH /api/price-books/1` `{"valid_to":"2029-12-31"}`; `POST /api/price-books/1/prices` `{"product_id":5,"currency":"GBP","list_price":"1050.00"}` | 200, 201 | inactive book still edited and given a price (`id` 21) | ✅ |  |
| A10 | AC1, AC3 | `POST /api/price-books/1/reactivate` | 200 | `is_active` true, `deactivated_at` null | ✅ |  |

## Backend / SQL

| # | AC | After step | Query | Expected | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| S1 | AC1 | A1 | `SELECT name, valid_from, valid_to, is_active, deactivated_at IS NOT NULL, deactivated_at = updated_at FROM price_books WHERE id = 1;` | `('Standard', '2026-01-01', None, 0, 1, 1)` | ✅ |  |
| S2 | AC2 | A1, A2 | `SELECT COUNT(*), SUM(is_active), MAX(updated_at) = '<T_prices>' FROM price_book_entries WHERE price_book_id = 1;` and `SELECT list_price FROM price_book_entries WHERE id = 6;` | `(11, 10, 1)` and `3150.4950` | ✅ |  |
| S3 | AC4 | A3, A4 | `SELECT id, is_active, updated_at FROM price_books WHERE id IN (1, 5) ORDER BY id;` (run before A3 and after A4) | identical both times | ✅ |  |
| S4 | AC3 | A5 | `SELECT is_active, deactivated_at FROM price_books WHERE id = 4;` | `(1, None)` | ✅ |  |
| S5 | AC5 | A6, A7 | `SELECT COUNT(*) FROM price_books;` and `SELECT COUNT(*) FROM price_books WHERE id = 1;` | `6` and `1` | ✅ |  |
| S6 | AC1–AC6 | all API steps | `SELECT COUNT(*) FROM price_books WHERE (is_active = 1 AND deactivated_at IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL);` | `0` | ✅ |  |
| S7 | AC6 | A9 | `SELECT id, price_book_id, currency, list_price FROM price_book_entries WHERE id = 21;` | `(21, 1, 'GBP', '1050.0000')` | ✅ |  |
| S8 | AC8 | U3 | `SELECT is_active FROM price_books WHERE id = 1;` | `1` | ✅ |  |
| S9 | AC9, AC2 | U4 | `SELECT is_active, deactivated_at IS NOT NULL FROM price_books WHERE id = 1;` and `SELECT COUNT(*), SUM(is_active) FROM price_book_entries WHERE price_book_id = 1;` | `(0, 1)` and `(11, 10)` | ✅ |  |
| S10 | AC10 | U6 | `SELECT is_active, deactivated_at FROM price_books WHERE id = 4;` | `(1, None)` | ✅ |  |
| S11 | AC11 | U8 | `SELECT name FROM price_books WHERE id = 5;` | `QA display cases` (the typed name was not saved) | ✅ |  |
| S12 | AC7, AC12 | U1–U3 | `SELECT COUNT(*) FROM price_books WHERE is_active = 0;` | `1` (opening the dialog writes nothing) | ✅ |  |

## UI

Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|
| U1 | AC7 | Open `http://localhost:5173/price-books/1`, click "Edit details", then "Deactivate" | Dialog "Deactivate price book Standard?", text "Its prices will no longer be used for pricing. You can reactivate it at any time.", "Cancel" focused; DevTools `role="alertdialog"`; Network: no request | ✅ |  |
| U2 | AC8 | Click "Cancel" | Dialog closes; badge "Active"; focus on "Deactivate" | ✅ |  |
| U3 | AC8 | "Deactivate", Escape; "Deactivate", click the dimmed area, then "Cancel" | Escape closes; outside click does not; nothing changed | ✅ | Tab also stays inside the dialog |
| U4 | AC9 | "Deactivate", then "Deactivate" in the dialog | Banner "Price book Standard deactivated"; panel and header badges "Inactive"; button "Reactivate" with focus; the price table still shows 11 prices with their values (e.g. `3,150.50 EUR`) | ✅ |  |
| U5 | AC9, AC6 | Click "← Price books" | Standard row badge "Inactive"; "6 price books"; stepper "6 price books" | ✅ |  |
| U6 | AC10 | Open `/price-books/4`, "Edit details", "Reactivate" | No dialog; banner "Price book Partner (retired) reactivated"; badges "Active"; button "Deactivate" | ✅ |  |
| U7 | AC10 | Open `/price-books/5/edit`. In Swagger call `POST /api/price-books/5/deactivate`. Back in the app (no reload) click "Deactivate" and confirm | Error banner "Price book QA display cases is already inactive"; panel shows "Inactive" with "Reactivate"; click "Reactivate" to restore | ✅ | The outside change was sent from the page to the API instead of Swagger |
| U8 | AC11 | On `/price-books/5/edit` type Name `QA display cases X` without saving, "Deactivate" + confirm, "Reactivate", then "Cancel" | The typed name stays in the field after each status change; "Save" still enabled; H1 still "QA display cases" (nothing saved) | ✅ |  |
| U9 | AC10 | Keyboard only: on `/price-books/1/edit` (now inactive) Tab to "Reactivate", Enter | Reactivated; focus on "Deactivate" | ✅ |  |
| U10 | AC12 | Open the dialog, run **axe DevTools** in the 4 theme/density combinations (automated: `vitest-axe`) | 0 violations | ✅ | axe-core run in the page in the 4 combinations: 0 violations |
| U11 | AC7, AC11 | On `/price-books/1/edit` type Name `Standard X` without saving, then "Deactivate"; then "Cancel" twice | The dialog title still says "Deactivate price book Standard?" (the saved name) | ✅ |  |
| U12 | AC9 | DevTools › Network › "3G": on `/price-books/1/edit` press "Deactivate", then "Deactivate" twice quickly in the dialog; while it runs press "+ Add price", "Edit details", a price row and Escape | Exactly one `POST`; nothing switches or closes until it ends; then the "deactivated" banner. Turn throttling off and reactivate | ✅ | Save delayed by 4 s in the page instead of DevTools throttling |
| U13 | AC7 | Look at the panel footer of `/price-books/1/edit` in compact and comfortable density | "Deactivate" on the left, "Cancel" and "Save" on the right, on one line; nothing overlaps or is cut off | ✅ | Seen at a 1024 px wide window |
