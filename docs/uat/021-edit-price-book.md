# UAT — Slice 021: Edit a price book's name and validity dates

**Jira:** [PLAY-99](https://masterbarragan.atlassian.net/browse/PLAY-99) · **Spec:** [docs/slices/021-edit-price-book.md](../slices/021-edit-price-book.md)

**App:** http://localhost:5173/price-books/6 · **API docs:** http://localhost:8000/docs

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

- **Order:** API first, in order, with S1–S8 at the step named in "After step". Then run `uv run python -m app.seed --reset` again and do the UI block with S9–S13. Re-seed at the end.
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`, one statement at a time. Results print as tuples (`None` = NULL).
- **Times to note:** before A1 run `SELECT created_at, updated_at FROM price_books WHERE id = 6;` and note both (T_created, T_before).

Mark each row ✅ or ❌, and add a note for anything that looks off.

**Run by Claude on 2026-12-26** on the local app, at the human's request: every row passed. The marks below are from that run and don't replace the human's approval.

## API

| # | AC | Request | Status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| A1 | AC1 | `PATCH /api/price-books/6` `{"name":"Distributor 2026","valid_to":"2029-12-31"}` | 200 | `name` `Distributor 2026`, `valid_from` `2026-01-01`, `valid_to` `2029-12-31`, `validity` `current`, `price_count` 0, `is_active` true, `created_at` = T_created, `updated_at` > T_before | ✅ |  |
| A2 | AC2 | `PATCH /api/price-books/6` `{}` | 422 | `detail[0]` `loc` `["body"]`, "At least one field is required" | ✅ |  |
| A3 | AC2 | `PATCH /api/price-books/3` `{"valid_from":"2031-01-01"}` | 200 | `valid_from` `2031-01-01`, `name` `List 2030`, `validity` `upcoming` | ✅ |  |
| A4 | AC2 | `PATCH /api/price-books/2` `{"valid_to":null}` | 200 | `valid_to` null, `validity` `current` | ✅ |  |
| A5 | AC4 | `PATCH /api/price-books/6` `{"valid_to":"2025-12-31"}` | 422 | `loc` `["body","valid_to"]`, "Valid to must be on or after valid from" | ✅ |  |
| A6 | AC4 | `PATCH /api/price-books/1` `{"valid_to":"2026-06-30"}`, then `PATCH /api/price-books/1` `{"valid_from":"2026-07-01"}` | 200, 422 | second: `loc` `["body","valid_from"]`, "Valid from must be on or before valid to" | ✅ |  |
| A7 | AC4 | `PATCH /api/price-books/6` `{"valid_from":"2026-06-01","valid_to":"2026-05-31"}` | 422 | `loc` `["body","valid_to"]`, "Valid to must be on or after valid from" | ✅ |  |
| A8 | AC4 | `PATCH /api/price-books/6` `{"valid_from":null}` | 422 | "Valid from is required" | ✅ |  |
| A9 | AC4 | `PATCH /api/price-books/6` `{"valid_to":"2027-02-29"}` | 422 | `loc` `["body","valid_to"]`, "Enter a date as YYYY-MM-DD" | ✅ |  |
| A10 | AC3 | `PATCH /api/price-books/6` `{"name":"STANDARD"}` | 409 | `detail[0]` = `{"loc":["body","name"],"msg":"Price book Standard already exists","type":"duplicate"}` | ✅ |  |
| A11 | AC3 | `PATCH /api/price-books/6` `{"name":"partner (retired)"}` | 409 | "Price book Partner (retired) already exists" | ✅ |  |
| A12 | AC3 | `PATCH /api/price-books/6` `{"name":"DISTRIBUTOR 2026"}` | 200 | `name` `DISTRIBUTOR 2026` (own name, other case) | ✅ |  |
| A13 | AC3 | `PATCH /api/price-books/6` `{"name":"   "}`; then `{"name":"<'ABCDEFGHIJ' x 6 + 'K'>"}` | 422, 422 | "Name is required"; "At most 60 characters" | ✅ |  |
| A14 | AC5 | note `updated_at` of book 6; `PATCH /api/price-books/6` `{"name":"  DISTRIBUTOR 2026  ","valid_from":"2026-01-01","valid_to":"2029-12-31"}` | 200 | values unchanged; `updated_at` unchanged | ✅ |  |
| A15 | AC6 | `PATCH /api/price-books/4` `{"name":"Partner (retired 2026)"}` | 200 | `name` updated, `is_active` false, `deactivated_at` unchanged | ✅ |  |
| A16 | AC6 | `PATCH /api/price-books/6` `{"is_active":false}` | 422 | `loc` `["body","is_active"]` | ✅ |  |
| A17 | AC6 | `PATCH /api/price-books/6` `{"currency":"USD"}` | 422 | `loc` `["body","currency"]` | ✅ |  |
| A18 | AC6 | `PATCH /api/price-books/99` `{"name":"Ghost"}` | 404 | `{"detail":"Price book 99 not found"}` | ✅ |  |
| A19 | AC6 | `GET /api/price-books/1/prices` and `GET /api/price-books/2/prices` | 200, 200 | still 11 and 2 prices with the 017 values (date changes touched no price) | ✅ |  |

## Backend / SQL

| # | AC | After step | Query | Expected | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| S1 | AC1 | A1 | `SELECT name, valid_from, valid_to, is_active, created_at = '<T_created>', updated_at > '<T_before>' FROM price_books WHERE id = 6;` | `('Distributor 2026', '2026-01-01', '2029-12-31', 1, 1, 1)` | ✅ |  |
| S2 | AC2 | A3, A4 | `SELECT id, name, valid_from, valid_to FROM price_books WHERE id IN (2, 3) ORDER BY id;` | `(2, 'List 2025', '2025-01-01', None)` (NULL), `(3, 'List 2030', '2031-01-01', None)` (NULL) | ✅ |  |
| S3 | AC4 | A5–A9 | `SELECT id, valid_from, valid_to FROM price_books WHERE id IN (1, 6) ORDER BY id;` | `(1, '2026-01-01', '2026-06-30')` (from A6's first call only), `(6, '2026-01-01', '2029-12-31')` | ✅ |  |
| S4 | AC4 | all API steps | `SELECT COUNT(*) FROM price_books WHERE valid_to IS NOT NULL AND valid_to < valid_from;` | `0` | ✅ |  |
| S5 | AC3 | A10–A13 | `SELECT name FROM price_books WHERE id = 6;` and `SELECT lower(name), COUNT(*) FROM price_books GROUP BY lower(name) HAVING COUNT(*) > 1;` | `DISTRIBUTOR 2026` and no rows | ✅ |  |
| S6 | AC5 | A14 | `SELECT updated_at FROM price_books WHERE id = 6;` | same as noted before A14 | ✅ |  |
| S7 | AC6 | A15–A18 | `SELECT id, name, is_active, deactivated_at IS NOT NULL FROM price_books WHERE id = 4;` and `SELECT COUNT(*) FROM price_books;` | `(4, 'Partner (retired 2026)', 0, 1)` and `6` (nothing created) | ✅ |  |
| S8 | AC6 | A19 | `SELECT COUNT(*), MAX(updated_at) FROM price_book_entries;` | `20` and the seed time (no price written) | ✅ |  |
| S9 | AC8 | U3 | `SELECT name, valid_from, valid_to FROM price_books WHERE id = 6;` | `('Distributor 2026', '2026-01-01', '2029-12-31')` | ✅ |  |
| S10 | AC9 | U4, U5 | same as S9 | unchanged (failed saves wrote nothing) | ✅ |  |
| S11 | AC7 | U6 | `SELECT valid_to IS NULL FROM price_books WHERE id = 6;` | `1` (cleared to open-ended) | ✅ |  |
| S12 | AC11 | U8 | `SELECT name FROM price_books WHERE id = 5;` | `QA display cases B` | ✅ |  |
| S13 | AC10, AC12 | U9, U10 | `SELECT COUNT(*) FROM price_books;` | `6` | ✅ |  |

## UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|
| U1 | AC7 | Open `http://localhost:5173/price-books/6`, click "Edit details" | URL `/price-books/6/edit`; panel "Edit price book": Name `Distributor`, Valid from `2026-01-01`, Valid to empty, Status "Active"; "Save" disabled | ✅ |  |
| U2 | AC7 | Change Name to `X` and back to `Distributor` | "Save" enabled, then disabled again | ✅ |  |
| U3 | AC8 | Name `Distributor 2026`, Valid to `2029-12-31`, click "Save". DevTools Network: inspect the PATCH body | Body `{"name":"Distributor 2026","valid_to":"2029-12-31"}`; banner "Price book Distributor 2026 updated"; H1 "Distributor 2026"; line "Valid 2026-01-01 → 2029-12-31 · Current" | ✅ |  |
| U4 | AC9 | Valid to `2025-12-31`, press Tab, click "Save" | "Valid to must be on or after valid from" under Valid to; banner "1 field needs fixing"; no `PATCH` | ✅ |  |
| U5 | AC9 | Set Valid to back to `2029-12-31`, Name `standard`, Save | "Price book Standard already exists" under Name; banner "1 field needs fixing"; focus on Name | ✅ |  |
| U6 | AC7 | Name `Distributor 2026`, clear Valid to, Save. DevTools: PATCH body | Body `{"valid_to":null}`; line "Valid 2026-01-01 → open-ended · Current" | ✅ |  |
| U7 | AC8 | Click "← Price books" | "Distributor 2026" is first in the list, "Open-ended", "Current" | ✅ |  |
| U8 | AC11 | Open `/price-books/5/edit` in two tabs. Tab A: Name `QA display cases A`, Save. Tab B (no reload): Name `QA display cases B`, Save | Both show "… updated"; after reloading, H1 "QA display cases B" | ✅ | Second tab loaded before the first save, and not reloaded |
| U9 | AC10 | Open `http://localhost:5173/price-books/99/edit` | "Price book not found" with "Back to price books" | ✅ |  |
| U10 | AC12 | Open `/price-books/6/edit`, show errors (U4), run **axe DevTools** dark and light (automated: `vitest-axe`); then press Escape | 0 violations; Escape closes the panel, URL `/price-books/6`, focus on "Edit details" | ✅ | axe-core run in the page with the date error showing, dark and light: 0 violations |
| U11 | AC6 | Open `/price-books/4/edit` (Partner (retired), Inactive), Name `Partner (retired 2026)`, Save | Banner "Price book Partner (retired 2026) updated"; badge still "Inactive" | ✅ |  |
| U12 | AC9 | On `/price-books/6/edit` with Valid from `2026-01-01`: Valid to `2025-12-31`, Tab; then change Valid from to `2025-01-01` | The error under Valid to disappears by itself and "Save" works (Cancel instead, to keep the data) | ✅ | Also saved: 200, line "Valid 2025-01-01 → 2025-12-31 · Expired" |
| U13 | AC8 | DevTools › Network › "3G": on `/price-books/1/edit` change Name to `Standard 2026`, Save, and while it saves press "+ Add price", "Edit details", a price row and Escape | Nothing switches or closes until it ends; exactly one `PATCH`; then the "updated" banner. Turn throttling off | ✅ | Save delayed by 4 s in the page instead of DevTools throttling. The same clicks do switch panels when nothing is saving |
| U14 | AC7, AC8 | On `/price-books/3/edit` save a name of 60 letters without spaces (`ABCDEFGHIJ` six times); look at the header, banner and list in compact and comfortable density | The name wraps in full in the header and the banner; no text or button overlaps or is cut off; `/price-books` stays readable | ✅ | The list shortens the name with "…", as before |
