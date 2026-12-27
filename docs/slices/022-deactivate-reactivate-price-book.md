---
id: 022
type: story
epic: Price books
title: Deactivate and reactivate a price book (soft delete)
status: committed
approved_on: 2026-12-26
jira: PLAY-100
jira_epic: PLAY-91
depends_on: [001, 002, 015, 017, 021]
---

> **Build order (Price books epic):** 014 (spike) → 015 → 016 → 017 → 018 → 019 → 020 → 021 → **022** → 023. Extends 021's "Edit price book" panel with the status action; reuses 006's `ConfirmDialog`.

## User story
As a **pricing manager**, I want to deactivate a price book we no longer use (after confirming), and reactivate it if needed, so that none of its prices are used for pricing any more while the book and its prices stay on record.

## Acceptance criteria
- **AC1 (deactivate):** Given Standard (id 1) is active, `POST /api/price-books/1/deactivate` → `200` with `is_active` false and `deactivated_at` = `updated_at` = now (UTC); `name`, dates, `validity` and `price_count` (11) are unchanged.
- **AC2 (prices untouched):** Deactivating or reactivating a book never changes its prices: after AC1 the 11 Standard prices keep their `list_price`, `is_active` (10 active, 1 inactive) and `updated_at`.
- **AC3 (reactivate):** Given Partner (retired) (id 4) is inactive, `POST /api/price-books/4/reactivate` → `200`, `is_active` true, `deactivated_at` null.
- **AC4 (wrong state):** `POST /api/price-books/1/deactivate` again → `409 {"detail": "Price book Standard is already inactive"}`; `POST /api/price-books/5/reactivate` → `409 {"detail": "Price book QA display cases is already active"}`. Nothing changes.
- **AC5 (unknown / never delete):** `POST /api/price-books/99/deactivate` and `/reactivate` → `404 {"detail": "Price book 99 not found"}`. `DELETE /api/price-books/1` → `405`; the row is still there. No endpoint removes price books.
- **AC6 (still listed and usable for editing):** After AC1, `GET /api/price-books` still returns 6 books and Standard has `is_active` false; the stepper count stays "6 price books". An inactive book can still be opened, edited (021) and given prices (018), as today for Partner (retired).
- **AC7 (UI: confirmation):** In the "Edit price book" panel of an active book (`/price-books/1/edit`), the footer has "Deactivate" on the left; pressing it opens a modal dialog (`role="alertdialog"`, style guide §4.13) titled "Deactivate price book Standard?" with the text "Its prices will no longer be used for pricing. You can reactivate it at any time." and "Cancel" (focused) / "Deactivate". No request yet.
- **AC8 (UI: cancel):** "Cancel" or Escape closes the dialog without a request; the book stays "Active"; focus returns to "Deactivate".
- **AC9 (UI: confirm):** "Deactivate" in the dialog deactivates the book: banner "Price book Standard deactivated", the panel badge and the page header badge read "Inactive", the button becomes "Reactivate" with focus; back on `/price-books` the Standard row shows "Inactive".
- **AC10 (UI: reactivate):** In the panel of an inactive book (`/price-books/4/edit`), "Reactivate" acts at once (no dialog): banner "Price book Partner (retired) reactivated", badges "Active", button "Deactivate". A `409` (state changed elsewhere) shows its message in the error banner and refreshes the panel.
- **AC11 (UI: unsaved edits kept):** Typed but unsaved name/date changes stay in the form when the status changes, as in 006.
- **AC12 (accessibility):** axe 0 violations with the dialog open in the 4 theme/density combinations; focus trapped in the dialog and restored afterwards.

## Pricing examples
None: no amount changes. Standard's `STO-NAS-24T` price stays `3150.4950` EUR (shown `3,150.50`) after the book is deactivated. From 023 on, a lookup in an inactive book returns "Price book Standard is inactive" instead of a price.

## Data model changes
None (columns from 015). Deactivate: `is_active = false`, `deactivated_at = now`, `updated_at = now`. Reactivate: `is_active = true`, `deactivated_at = NULL`, `updated_at = now`. Prices are not touched.

## API contract

`POST /api/price-books/{id}/deactivate` (no body) → `200` book object (with `price_count`) and `"is_active": false, "deactivated_at": "2026-12-17T12:30:00Z"`.
`POST /api/price-books/{id}/reactivate` (no body) → `200` book object with `"is_active": true, "deactivated_at": null`.

| Case | Status | Body |
|---|---|---|
| already in target state | 409 | `{"detail":"Price book Standard is already inactive"}` / `"Price book QA display cases is already active"` |
| unknown id | 404 | `{"detail":"Price book 99 not found"}` |
| `DELETE /api/price-books/{id}` | 405 | `{"detail":"Method Not Allowed"}` |

## UI
```
| Edit price book                         |
| Name *       [Standard      ]           |
| Valid from * [2026-01-01    ]           |
| Valid to     [YYYY-MM-DD    ]           |
| Status       (Active)                   |
| [Deactivate]          [Cancel] [Save]   |

          ┌─────────────────────────────────────────────────┐
 (scrim)  │ Deactivate price book Standard?                 │
          │ Its prices will no longer be used for pricing.  │
          │ You can reactivate it at any time.              │
          │                        [Cancel] [Deactivate]    │
          └─────────────────────────────────────────────────┘
```
- Footer and test ids as in 006 (`deactivate` / `reactivate`, `form-actions-main`); dialog = `ConfirmDialog`. Banners `saved-banner` / `error-banner`.
- On success: invalidate the book, the list and the stepper count. No status action in the list rows.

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
App: http://localhost:5173/price-books · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. Run the API block in order; re-seed with `--reset` before the UI block.

Before A1 note `SELECT MAX(updated_at) FROM price_book_entries WHERE price_book_id = 1;` (T_prices).

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `POST /api/price-books/1/deactivate` | 200 | `is_active` false, `deactivated_at` = `updated_at` (not null), `name` `Standard`, `valid_from` `2026-01-01`, `validity` `current`, `price_count` 11 |
| A2 | AC2 | `GET /api/price-books/1/prices` | 200 | `total` 11; same `list_price` values as 017 (e.g. STO-NAS-24T `"3150.4950"`); 10 items `is_active` true, id 11 false |
| A3 | AC4 | `POST /api/price-books/1/deactivate` again | 409 | `{"detail":"Price book Standard is already inactive"}` |
| A4 | AC4 | `POST /api/price-books/5/reactivate` | 409 | `{"detail":"Price book QA display cases is already active"}` |
| A5 | AC3 | `POST /api/price-books/4/reactivate` | 200 | `is_active` true, `deactivated_at` null |
| A6 | AC5 | `POST /api/price-books/99/deactivate`; `POST /api/price-books/99/reactivate` | 404, 404 | `{"detail":"Price book 99 not found"}` |
| A7 | AC5 | `DELETE /api/price-books/1` (curl `-X DELETE`) | 405 | `{"detail":"Method Not Allowed"}` |
| A8 | AC6 | `GET /api/price-books` | 200 | `total` 6; Standard `is_active` false; Partner (retired) `is_active` true |
| A9 | AC6 | `PATCH /api/price-books/1` `{"valid_to":"2029-12-31"}`; `POST /api/price-books/1/prices` `{"product_id":5,"currency":"GBP","list_price":"1050.00"}` | 200, 201 | inactive book still edited and given a price (`id` 21) |
| A10 | AC1, AC3 | `POST /api/price-books/1/reactivate` | 200 | `is_active` true, `deactivated_at` null |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC1 | A1 | `SELECT name, valid_from, valid_to, is_active, deactivated_at IS NOT NULL, deactivated_at = updated_at FROM price_books WHERE id = 1;` | `Standard|2026-01-01||0|1|1` |
| S2 | AC2 | A1, A2 | `SELECT COUNT(*), SUM(is_active), MAX(updated_at) = '<T_prices>' FROM price_book_entries WHERE price_book_id = 1;` and `SELECT list_price FROM price_book_entries WHERE id = 6;` | `11|10|1` and `3150.4950` |
| S3 | AC4 | A3, A4 | `SELECT id, is_active, updated_at FROM price_books WHERE id IN (1, 5) ORDER BY id;` (run before A3 and after A4) | identical both times |
| S4 | AC3 | A5 | `SELECT is_active, deactivated_at FROM price_books WHERE id = 4;` | `1|` (NULL) |
| S5 | AC5 | A6, A7 | `SELECT COUNT(*) FROM price_books;` and `SELECT COUNT(*) FROM price_books WHERE id = 1;` | `6` and `1` |
| S6 | AC1–AC6 | all API steps | `SELECT COUNT(*) FROM price_books WHERE (is_active = 1 AND deactivated_at IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL);` | `0` |
| S7 | AC6 | A9 | `SELECT id, price_book_id, currency, list_price FROM price_book_entries WHERE id = 21;` | `21|1|GBP|1050.0000` |
| S8 | AC8 | U3 | `SELECT is_active FROM price_books WHERE id = 1;` | `1` |
| S9 | AC9, AC2 | U4 | `SELECT is_active, deactivated_at IS NOT NULL FROM price_books WHERE id = 1;` and `SELECT COUNT(*), SUM(is_active) FROM price_book_entries WHERE price_book_id = 1;` | `0|1` and `11|10` |
| S10 | AC10 | U6 | `SELECT is_active, deactivated_at FROM price_books WHERE id = 4;` | `1|` (NULL) |
| S11 | AC11 | U8 | `SELECT name FROM price_books WHERE id = 5;` | `QA display cases` (the typed name was not saved) |
| S12 | AC7, AC12 | U1–U3 | `SELECT COUNT(*) FROM price_books WHERE is_active = 0;` | `1` (opening the dialog writes nothing) |

### UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC7 | Open `http://localhost:5173/price-books/1`, click "Edit details", then "Deactivate" | Dialog "Deactivate price book Standard?", text "Its prices will no longer be used for pricing. You can reactivate it at any time.", "Cancel" focused; DevTools `role="alertdialog"`; Network: no request |
| U2 | AC8 | Click "Cancel" | Dialog closes; badge "Active"; focus on "Deactivate" |
| U3 | AC8 | "Deactivate", Escape; "Deactivate", click the dimmed area, then "Cancel" | Escape closes; outside click does not; nothing changed |
| U4 | AC9 | "Deactivate", then "Deactivate" in the dialog | Banner "Price book Standard deactivated"; panel and header badges "Inactive"; button "Reactivate" with focus; the price table still shows 11 prices with their values (e.g. `3,150.50 EUR`) |
| U5 | AC9, AC6 | Click "← Price books" | Standard row badge "Inactive"; "6 price books"; stepper "6 price books" |
| U6 | AC10 | Open `/price-books/4`, "Edit details", "Reactivate" | No dialog; banner "Price book Partner (retired) reactivated"; badges "Active"; button "Deactivate" |
| U7 | AC10 | Open `/price-books/5/edit`. In Swagger call `POST /api/price-books/5/deactivate`. Back in the app (no reload) click "Deactivate" and confirm | Error banner "Price book QA display cases is already inactive"; panel shows "Inactive" with "Reactivate"; click "Reactivate" to restore |
| U8 | AC11 | On `/price-books/5/edit` type Name `QA display cases X` without saving, "Deactivate" + confirm, "Reactivate", then "Cancel" | The typed name stays in the field after each status change; "Save" still enabled; H1 still "QA display cases" (nothing saved) |
| U9 | AC10 | Keyboard only: on `/price-books/1/edit` (now inactive) Tab to "Reactivate", Enter | Reactivated; focus on "Deactivate" |
| U10 | AC12 | Open the dialog, run **axe DevTools** in the 4 theme/density combinations (automated: `vitest-axe`) | 0 violations |
| U11 | AC7, AC11 | On `/price-books/1/edit` type Name `Standard X` without saving, then "Deactivate"; then "Cancel" twice | The dialog title still says "Deactivate price book Standard?" (the saved name) |
| U12 | AC9 | DevTools › Network › "3G": on `/price-books/1/edit` press "Deactivate", then "Deactivate" twice quickly in the dialog; while it runs press "+ Add price", "Edit details", a price row and Escape | Exactly one `POST`; nothing switches or closes until it ends; then the "deactivated" banner. Turn throttling off and reactivate |
| U13 | AC7 | Look at the panel footer of `/price-books/1/edit` in compact and comfortable density | "Deactivate" on the left, "Cancel" and "Save" on the right, on one line; nothing overlaps or is cut off |

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Hard delete (never); bulk actions; scheduled activation (use validity dates instead).
- Deactivating the book's prices along with it (prices keep their own status).
- What pricing does with an inactive book: 023's lookup reports it; the Pricing epic decides the rest.

## Open questions
Proposed defaults in bold. Nothing is decided until Gate 1.
1. **Confirmation dialog before deactivating a book.** Default: **yes** (it stops every price of the book from being used).
2. **Inactive books stay editable** (name, dates, prices). Default: **yes** (prepare a book, then activate it).
3. **"Active" vs "validity" are independent:** an active book outside its dates is not used, and an inactive book inside its dates is not used either. Default: **yes, both must hold** (applied by 023).
