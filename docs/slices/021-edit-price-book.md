---
id: 021
type: story
epic: Price books
title: Edit a price book's name and validity dates
status: committed
approved_on: 2026-12-26
jira: PLAY-99
jira_epic: PLAY-91
depends_on: [001, 002, 015, 016, 017]
---

> **Build order (Price books epic):** 014 (spike) → 015 → 016 → 017 → 018 → 019 → 020 → **021** → 022 → 023. Needs the detail page (017) for the "Edit details" action and 016's name and date rules (shared validators). Adds the "Edit price book" panel that 022 extends with Deactivate / Reactivate.

## User story
As a **pricing manager**, I want to rename a price book and change its validity dates, so that I can fix a typo, extend a list into next year or end it, without re-creating the book and its prices.

## Acceptance criteria
- **AC1 (update):** Given the seeded DB, When I `PATCH /api/price-books/6 {"name": "Distributor 2026", "valid_to": "2029-12-31"}`, Then I get `200` with the new name, `valid_from` `2026-01-01` (unchanged), `valid_to` `2029-12-31`, `validity` `current`; `id`, `is_active`, `created_at` and `price_count` are unchanged; `updated_at` is later than before.
- **AC2 (partial):** Each field is optional, at least one is required: `{}` → `422` "At least one field is required" (`loc ["body"]`). Only `{"valid_from": "2031-01-01"}` on book 3 changes only `valid_from` (validity stays `upcoming`). `{"valid_to": null}` makes the book open-ended: on book 2 (List 2025) → `valid_to` null, `validity` `current`.
- **AC3 (name rules, as 016):** trimmed; empty or whitespace → `422` "Name is required"; 61 characters → "At most 60 characters"; control characters → "Name contains invalid characters". Another book's name ignoring case, active or inactive → `409` "Price book Standard already exists" (`"STANDARD"` on book 6) / "Price book Partner (retired) already exists". The book's own name in another case is not a conflict: `{"name": "DISTRIBUTOR"}` on book 6 → `200`, name `DISTRIBUTOR`.
- **AC4 (date rules):** Format and calendar rules as 016 ("Enter a date as YYYY-MM-DD"); `{"valid_from": null}` → `422` "Valid from is required". The order rule is checked on the **resulting** dates (stored values merged with the request):
  - `{"valid_to": "2025-12-31"}` on book 6 (from `2026-01-01`) → `422` "Valid to must be on or after valid from" on `loc ["body","valid_to"]`
  - `{"valid_from": "2026-01-01"}` on book 2 (to `2025-12-31`) → `422` "Valid from must be on or before valid to" on `loc ["body","valid_from"]`
  - both sent and in the wrong order (`{"valid_from": "2026-06-01", "valid_to": "2026-05-31"}`) → the `valid_to` message.
- **AC5 (no-op):** A `PATCH` whose values equal the stored ones (name after trimming, dates exactly) → `200`, no write (`updated_at` unchanged).
- **AC6 (other books):** Inactive books can be edited (`PATCH /api/price-books/4 {"name": "Partner (retired 2026)"}` → `200`, still `is_active` false). Unknown fields (`is_active`, `currency`, `id`) → `422`. Unknown id → `404 {"detail": "Price book 99 not found"}`. The book's prices are not touched by any change (dates belong to the book only).
- **AC7 (edit panel):** On `/price-books/6`, the header button "Edit details" opens the side panel "Edit price book" at `/price-books/6/edit` with Name `Distributor`, Valid from `2026-01-01`, Valid to empty (hint "Leave empty for no end date") and the status badge "Active". "Save" is disabled until a value differs; the request contains only the changed fields; clearing Valid to sends `"valid_to": null`.
- **AC8 (save):** Changing Name to `Distributor 2026` and Valid to to `2029-12-31` and pressing "Save" shows the banner "Price book Distributor 2026 updated" (`role="status"`); the page H1 reads "Distributor 2026" and the validity line "Valid 2026-01-01 → 2029-12-31 · Current"; the list shows the new name in its sorted place; the panel stays open with the saved values.
- **AC9 (errors in the form):** Valid to `2025-12-31` (from `2026-01-01`) shows "Valid to must be on or after valid from" under Valid to after blur and blocks "Save" (no request); name `standard` shows "Price book Standard already exists" under Name, banner "1 field needs fixing", focus on Name.
- **AC10 (not found):** `/price-books/99/edit` shows the page error state "Price book not found" with "Back to price books".
- **AC11 (concurrency):** Last save wins (no conflict error), as in 005.
- **AC12 (accessibility):** axe 0 violations with the panel open and errors shown, dark and light; Escape / "Cancel" closes the panel, returns to `/price-books/6` and puts focus on "Edit details".

## Data model changes
None. `updated_at` = now (UTC) when at least one value changes. 015's `ck_price_books_validity` still guards the date order.

## API contract

`PATCH /api/price-books/{id}`
```json
{ "name": "Distributor 2026", "valid_to": "2029-12-31" }
```
→ `200`
```json
{ "id": 6, "name": "Distributor 2026", "valid_from": "2026-01-01", "valid_to": "2029-12-31", "validity": "current",
  "price_count": 0, "is_active": true, "created_at": "2026-12-17T09:00:00Z", "updated_at": "2026-12-17T11:00:00Z", "deactivated_at": null }
```
- Fields `name`, `valid_from`, `valid_to` (all optional, at least one; `valid_to` may be `null`; `valid_from` may not). `extra="forbid"`.

| Case | Status | Body |
|---|---|---|
| `{}` | 422 | `{"detail":[{"loc":["body"],"msg":"At least one field is required","type":"value_error"}]}` |
| `valid_from: null` | 422 | `{"detail":[{"loc":["body","valid_from"],"msg":"Valid from is required","type":"value_error"}]}` |
| resulting `valid_to` < `valid_from` | 422 | `loc ["body","valid_to"]` "Valid to must be on or after valid from" if `valid_to` was sent, else `loc ["body","valid_from"]` "Valid from must be on or before valid to" |
| duplicate name | 409 | `{"detail":[{"loc":["body","name"],"msg":"Price book Standard already exists","type":"duplicate"}]}` |
| unknown id | 404 | `{"detail":"Price book 99 not found"}` |

## UI
```
| ← Price books                                                          | Edit price book              |
| Distributor (Active)  Valid 2026-01-01 → open-ended · Current          | Name *       [Distributor  ] |
|                                   [Edit details] [+ Add price]         | Valid from * [2026-01-01   ] |
| No prices yet                                                          | Valid to     [YYYY-MM-DD   ] |
|                                                                        | Leave empty for no end date  |
|                                                                        | Status       (Active)        |
|                                                                        |       [Cancel] [Save]        |
```
- "Edit details" secondary button in the detail header (`data-testid="edit-price-book"`) → `/price-books/:id/edit`; panel `price-book-form`, H2 "Edit price book", same fields and validators as 016 plus the status badge. The price table stays visible next to the panel.
- Only changed fields are sent; "Save" is disabled while nothing differs or while pending.
- On success: invalidate the book, its list and the stepper count query.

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
App: http://localhost:5173/price-books/6 · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. Run the API block in order; re-seed with `--reset` before the UI block.

Before A1 note `SELECT created_at, updated_at FROM price_books WHERE id = 6;` (T_created, T_before); after A1 note `updated_at` (T_A1).

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `PATCH /api/price-books/6` `{"name":"Distributor 2026","valid_to":"2029-12-31"}` | 200 | `name` `Distributor 2026`, `valid_from` `2026-01-01`, `valid_to` `2029-12-31`, `validity` `current`, `price_count` 0, `is_active` true, `created_at` = T_created, `updated_at` > T_before |
| A2 | AC2 | `PATCH /api/price-books/6` `{}` | 422 | `detail[0]` `loc` `["body"]`, "At least one field is required" |
| A3 | AC2 | `PATCH /api/price-books/3` `{"valid_from":"2031-01-01"}` | 200 | `valid_from` `2031-01-01`, `name` `List 2030`, `validity` `upcoming` |
| A4 | AC2 | `PATCH /api/price-books/2` `{"valid_to":null}` | 200 | `valid_to` null, `validity` `current` |
| A5 | AC4 | `PATCH /api/price-books/6` `{"valid_to":"2025-12-31"}` | 422 | `loc` `["body","valid_to"]`, "Valid to must be on or after valid from" |
| A6 | AC4 | `PATCH /api/price-books/1` `{"valid_to":"2026-06-30"}`, then `PATCH /api/price-books/1` `{"valid_from":"2026-07-01"}` | 200, 422 | second: `loc` `["body","valid_from"]`, "Valid from must be on or before valid to" |
| A7 | AC4 | `PATCH /api/price-books/6` `{"valid_from":"2026-06-01","valid_to":"2026-05-31"}` | 422 | `loc` `["body","valid_to"]`, "Valid to must be on or after valid from" |
| A8 | AC4 | `PATCH /api/price-books/6` `{"valid_from":null}` | 422 | "Valid from is required" |
| A9 | AC4 | `PATCH /api/price-books/6` `{"valid_to":"2027-02-29"}` | 422 | `loc` `["body","valid_to"]`, "Enter a date as YYYY-MM-DD" |
| A10 | AC3 | `PATCH /api/price-books/6` `{"name":"STANDARD"}` | 409 | `detail[0]` = `{"loc":["body","name"],"msg":"Price book Standard already exists","type":"duplicate"}` |
| A11 | AC3 | `PATCH /api/price-books/6` `{"name":"partner (retired)"}` | 409 | "Price book Partner (retired) already exists" |
| A12 | AC3 | `PATCH /api/price-books/6` `{"name":"DISTRIBUTOR 2026"}` | 200 | `name` `DISTRIBUTOR 2026` (own name, other case) |
| A13 | AC3 | `PATCH /api/price-books/6` `{"name":"   "}`; then `{"name":"<'ABCDEFGHIJ' x 6 + 'K'>"}` | 422, 422 | "Name is required"; "At most 60 characters" |
| A14 | AC5 | note `updated_at` of book 6; `PATCH /api/price-books/6` `{"name":"  DISTRIBUTOR 2026  ","valid_from":"2026-01-01","valid_to":"2029-12-31"}` | 200 | values unchanged; `updated_at` unchanged |
| A15 | AC6 | `PATCH /api/price-books/4` `{"name":"Partner (retired 2026)"}` | 200 | `name` updated, `is_active` false, `deactivated_at` unchanged |
| A16 | AC6 | `PATCH /api/price-books/6` `{"is_active":false}` | 422 | `loc` `["body","is_active"]` |
| A17 | AC6 | `PATCH /api/price-books/6` `{"currency":"USD"}` | 422 | `loc` `["body","currency"]` |
| A18 | AC6 | `PATCH /api/price-books/99` `{"name":"Ghost"}` | 404 | `{"detail":"Price book 99 not found"}` |
| A19 | AC6 | `GET /api/price-books/1/prices` and `GET /api/price-books/2/prices` | 200, 200 | still 11 and 2 prices with the 017 values (date changes touched no price) |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC1 | A1 | `SELECT name, valid_from, valid_to, is_active, created_at = '<T_created>', updated_at > '<T_before>' FROM price_books WHERE id = 6;` | `Distributor 2026|2026-01-01|2029-12-31|1|1|1` |
| S2 | AC2 | A3, A4 | `SELECT id, name, valid_from, valid_to FROM price_books WHERE id IN (2, 3) ORDER BY id;` | `2|List 2025|2025-01-01|` (NULL), `3|List 2030|2031-01-01|` (NULL) |
| S3 | AC4 | A5–A9 | `SELECT id, valid_from, valid_to FROM price_books WHERE id IN (1, 6) ORDER BY id;` | `1|2026-01-01|2026-06-30` (from A6's first call only), `6|2026-01-01|2029-12-31` |
| S4 | AC4 | all API steps | `SELECT COUNT(*) FROM price_books WHERE valid_to IS NOT NULL AND valid_to < valid_from;` | `0` |
| S5 | AC3 | A10–A13 | `SELECT name FROM price_books WHERE id = 6;` and `SELECT lower(name), COUNT(*) FROM price_books GROUP BY lower(name) HAVING COUNT(*) > 1;` | `DISTRIBUTOR 2026` and no rows |
| S6 | AC5 | A14 | `SELECT updated_at FROM price_books WHERE id = 6;` | same as noted before A14 |
| S7 | AC6 | A15–A18 | `SELECT id, name, is_active, deactivated_at IS NOT NULL FROM price_books WHERE id = 4;` and `SELECT COUNT(*) FROM price_books;` | `4|Partner (retired 2026)|0|1` and `6` (nothing created) |
| S8 | AC6 | A19 | `SELECT COUNT(*), MAX(updated_at) FROM price_book_entries;` | `20` and the seed time (no price written) |
| S9 | AC8 | U3 | `SELECT name, valid_from, valid_to FROM price_books WHERE id = 6;` | `Distributor 2026|2026-01-01|2029-12-31` |
| S10 | AC9 | U4, U5 | same as S9 | unchanged (failed saves wrote nothing) |
| S11 | AC7 | U6 | `SELECT valid_to IS NULL FROM price_books WHERE id = 6;` | `1` (cleared to open-ended) |
| S12 | AC11 | U8 | `SELECT name FROM price_books WHERE id = 5;` | `QA display cases B` |
| S13 | AC10, AC12 | U9, U10 | `SELECT COUNT(*) FROM price_books;` | `6` |

### UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC7 | Open `http://localhost:5173/price-books/6`, click "Edit details" | URL `/price-books/6/edit`; panel "Edit price book": Name `Distributor`, Valid from `2026-01-01`, Valid to empty, Status "Active"; "Save" disabled |
| U2 | AC7 | Change Name to `X` and back to `Distributor` | "Save" enabled, then disabled again |
| U3 | AC8 | Name `Distributor 2026`, Valid to `2029-12-31`, click "Save". DevTools Network: inspect the PATCH body | Body `{"name":"Distributor 2026","valid_to":"2029-12-31"}`; banner "Price book Distributor 2026 updated"; H1 "Distributor 2026"; line "Valid 2026-01-01 → 2029-12-31 · Current" |
| U4 | AC9 | Valid to `2025-12-31`, press Tab, click "Save" | "Valid to must be on or after valid from" under Valid to; banner "1 field needs fixing"; no `PATCH` |
| U5 | AC9 | Set Valid to back to `2029-12-31`, Name `standard`, Save | "Price book Standard already exists" under Name; banner "1 field needs fixing"; focus on Name |
| U6 | AC7 | Name `Distributor 2026`, clear Valid to, Save. DevTools: PATCH body | Body `{"valid_to":null}`; line "Valid 2026-01-01 → open-ended · Current" |
| U7 | AC8 | Click "← Price books" | "Distributor 2026" is first in the list, "Open-ended", "Current" |
| U8 | AC11 | Open `/price-books/5/edit` in two tabs. Tab A: Name `QA display cases A`, Save. Tab B (no reload): Name `QA display cases B`, Save | Both show "… updated"; after reloading, H1 "QA display cases B" |
| U9 | AC10 | Open `http://localhost:5173/price-books/99/edit` | "Price book not found" with "Back to price books" |
| U10 | AC12 | Open `/price-books/6/edit`, show errors (U4), run **axe DevTools** dark and light (automated: `vitest-axe`); then press Escape | 0 violations; Escape closes the panel, URL `/price-books/6`, focus on "Edit details" |
| U11 | AC6 | Open `/price-books/4/edit` (Partner (retired), Inactive), Name `Partner (retired 2026)`, Save | Banner "Price book Partner (retired 2026) updated"; badge still "Inactive" |
| U12 | AC9 | On `/price-books/6/edit` with Valid from `2026-01-01`: Valid to `2025-12-31`, Tab; then change Valid from to `2025-01-01` | The error under Valid to disappears by itself and "Save" works (Cancel instead, to keep the data) |
| U13 | AC8 | DevTools › Network › "3G": on `/price-books/1/edit` change Name to `Standard 2026`, Save, and while it saves press "+ Add price", "Edit details", a price row and Escape | Nothing switches or closes until it ends; exactly one `PATCH`; then the "updated" banner. Turn throttling off |
| U14 | AC7, AC8 | On `/price-books/3/edit` save a name of 60 letters without spaces (`ABCDEFGHIJ` six times); look at the header, banner and list in compact and comfortable density | The name wraps in full in the header and the banner; no text or button overlaps or is cut off; `/price-books` stays readable |

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Deactivating/reactivating the book (022).
- A change log for books; warnings when a date change makes the book expired or upcoming.
- Checking overlaps with other books (allowed; see 015 Open question 3).

## Open questions
Proposed defaults in bold. Nothing is decided until Gate 1.
1. **Inactive books can be edited** (name and dates), like inactive products in 005. Default: **yes**.
2. **Error placement for a date-order conflict** on a partial update: on the field that was sent (`valid_to` if sent, else `valid_from` with "Valid from must be on or before valid to"). Default: **yes**.
3. **No warning when an edit changes the validity** (e.g. setting `valid_to` in the past makes the book "Expired" at once). Default: **no warning**; the validity line updates.
