# UAT — Slice 016: Create a price book

**Jira:** [PLAY-94](https://masterbarragan.atlassian.net/browse/PLAY-94) · **Spec:** [docs/slices/016-create-price-book.md](../slices/016-create-price-book.md)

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

- **Order:** start with the UI block, on a freshly seeded database (6 price books). S7–S10 go with the UI rows named in their "After step" column.
- **Reseed:** run `uv run python -m app.seed --reset` from `backend/` before the API block, so new ids start at 7 again. Run the API block in order; S1–S6 follow it.
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`. Results print as tuples.
- **Dates:** the expected "Upcoming" values hold until 2026-12-31 (UTC). From 2027-01-01, books that start on that day read "Current".

Mark each row ✅ or ❌, and add a note for anything that looks off.

**Run by Claude on 2026-12-21** on the local app, at the human's request: every row passed. The marks below are from that run and don't replace the human's approval.

## UI

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|
| U1 | AC7 | Open `http://localhost:5173/price-books`, click "+ New price book" | URL `/price-books/new`; panel "New price book" with Name, Valid from, Valid to (placeholders `YYYY-MM-DD`, hint "Leave empty for no end date"); focus in Name | ✅ | |
| U2 | AC8 | Click "Save" with all fields empty | Banner "2 fields need fixing"; "Name is required" and "Valid from is required" with rose borders; focus in Name; DevTools Network: no `POST /api/price-books` | ✅ | |
| U3 | AC8 | Type `2027-02-30` in Valid from, press Tab | "Enter a date as YYYY-MM-DD" under Valid from | ✅ | |
| U4 | AC8 | Valid from `2027-06-01`, Valid to `2027-05-31`, press Tab | "Valid to must be on or after valid from" under Valid to | ✅ | |
| U5 | AC3 | Type 61 characters in Name, press Tab | "At most 60 characters" | ✅ | |
| U6 | AC9 | Name `standard`, Valid from `2027-01-01`, clear Valid to, Save | Under Name "Price book Standard already exists"; banner "1 field needs fixing"; focus in Name; still 6 rows | ✅ | |
| U7 | AC4 | Name `Partner (RETIRED)`, Save | "Price book Partner (retired) already exists" | ✅ | |
| U8 | AC10 | Name `Partner 2027`, Valid from `2027-01-01`, Valid to `2027-12-31`, Save | Banner "Price book Partner 2027 created"; form empty again; new row Partner 2027, `2027-01-01`, `2027-12-31`, Upcoming, Active between "Partner (retired)" and "QA display cases"; "7 price books"; 02 sub-label "7 price books" | ✅ | |
| U9 | AC10 | Type Name `QA Cancel`, click "Cancel" | Panel closes, URL `/price-books`, focus on "+ New price book", no new row | ✅ | |
| U10 | AC2 | "+ New price book", Name `Distributor 2027`, Valid from `2027-01-01`, Valid to empty, Save | Banner "Price book Distributor 2027 created"; row shows "Open-ended" and "Upcoming"; "8 price books" | ✅ | |
| U11 | AC11 | Stop the API, `uv run python -m app.seed --reset --empty`, start it, open `/price-books` | Empty state "No price books yet" now has "+ New price book"; clicking it opens the form. Re-seed with `--reset` afterwards | ✅ | |
| U12 | AC12 | Open `/price-books/new`, show errors (U2), run the **axe DevTools** extension in dark and light (automated: `vitest-axe`) | 0 violations | ✅ | axe-core run directly, not the DevTools extension; compact density only |
| U13 | AC7 | Open `http://localhost:5173/price-books/new` directly, press Escape | The panel opens from the URL; Escape closes it | ✅ | |
| U14 | AC10 | DevTools › Network › "3G". Fill a valid book, click "Save", try typing and Escape while it saves | Nothing changes until the save ends; exactly one `POST`; then the success banner. Turn throttling off | ✅ | Slowed inside the page instead of with DevTools. Exactly one POST; once locked, Save and Cancel were disabled and Escape and typing did nothing. The fields lock about 75 ms after Enter: text typed in that gap showed in Name but was not saved |

Rows added during the build (also in the spec's QA steps):

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|
| U15 | AC8 | On an empty form: Valid from `2027-06-01`, Valid to `2027-05-31`, press Tab. Then change only Valid from to `2027-05-01` | The error under Valid to appears, then disappears as soon as Valid from is a complete, earlier date | ✅ | |
| U16 | AC7 | Stop the API and open `http://localhost:5173/price-books/new`; start the API again afterwards | The list shows "Could not load price books"; the panel still opens with focus in Name, and "Cancel" closes it | ✅ | |

## API

Use "Try it out" in http://localhost:8000/docs, with `POST /api/price-books` unless the row says otherwise.

| # | AC | Request | Status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| A1 | AC1 | `POST /api/price-books` `{"name":"Partner 2027","valid_from":"2027-01-01","valid_to":"2027-12-31"}` | 201 | `id` 7, `validity` `upcoming`, `is_active` true, `deactivated_at` null, `created_at` = `updated_at`; header `Location: /api/price-books/7` | ✅ | |
| A2 | AC1 | `GET /api/price-books` | 200 | `total` 7; names `Distributor, List 2025, List 2030, Partner (retired), Partner 2027, QA display cases, Standard` | ✅ | |
| A3 | AC2 | `POST` `{"name":"Distributor 2027","valid_from":"2027-01-01"}` | 201 | `id` 8, `valid_to` null | ✅ | |
| A4 | AC2 | `POST` `{"name":"One day sale","valid_from":"2027-03-01","valid_to":"2027-03-01"}` | 201 | `id` 9, `valid_from` = `valid_to` = `2027-03-01` | ✅ | |
| A5 | AC2 | `POST` `{"name":"Explicit null end","valid_from":"2026-01-01","valid_to":null}` | 201 | `id` 10, `valid_to` null, `validity` `current` | ✅ | |
| A6 | AC3 | `POST` `{"name":"  Reseller 2027  ","valid_from":"2027-01-01"}` | 201 | `id` 11, `name` `"Reseller 2027"` | ✅ | |
| A7 | AC3 | `POST` `{"name":"   ","valid_from":"2027-01-01"}` | 422 | `loc` `["body","name"]`, "Name is required" | ✅ | |
| A8 | AC3 | `POST` `{"name":"<'ABCDEFGHIJ' x 6 + 'K'>","valid_from":"2027-01-01"}` (61 chars) | 422 | "At most 60 characters" | ✅ | |
| A9 | AC3 | `POST` `{"name":"<'ABCDEFGHIJ' x 6>","valid_from":"2027-01-01"}` (60 chars) | 201 | `id` 12, `name` length 60 | ✅ | |
| A10 | AC3 | `POST` `{"name":"a\u0000b","valid_from":"2027-01-01"}` | 422 | "Name contains invalid characters" | ✅ | |
| A11 | AC4 | `POST` `{"name":"standard","valid_from":"2027-01-01"}` | 409 | `detail[0]` = `{"loc":["body","name"],"msg":"Price book Standard already exists","type":"duplicate"}` | ✅ | |
| A12 | AC4 | `POST` `{"name":"  partner (RETIRED) ","valid_from":"2027-01-01"}` (inactive book's name) | 409 | `msg` "Price book Partner (retired) already exists" | ✅ | |
| A13 | AC5 | `POST` `{"name":"No start"}` | 422 | `loc` `["body","valid_from"]`, "Valid from is required" | ✅ | |
| A14 | AC5 | `POST` `{"name":"Bad month","valid_from":"2026-13-01"}` | 422 | `loc` `["body","valid_from"]`, "Enter a date as YYYY-MM-DD" | ✅ | |
| A15 | AC5 | `POST` `{"name":"Bad day","valid_from":"2026-02-30"}` | 422 | same as A14 | ✅ | |
| A16 | AC5 | `POST` `{"name":"US format","valid_from":"01/02/2026"}` | 422 | same as A14 | ✅ | |
| A17 | AC5 | `POST` `{"name":"Short","valid_from":"2026-1-1"}` | 422 | same as A14 | ✅ | |
| A18 | AC5 | `POST` `{"name":"Datetime","valid_from":"2026-01-01T00:00:00"}` | 422 | same as A14 | ✅ | |
| A19 | AC5 | `POST` `{"name":"Number","valid_from":20260101}` | 422 | same as A14 | ✅ | |
| A20 | AC5 | `POST` `{"name":"Bad end","valid_from":"2027-01-01","valid_to":"2027-02-29"}` (2027 is not a leap year) | 422 | `loc` `["body","valid_to"]`, "Enter a date as YYYY-MM-DD" | ✅ | |
| A21 | AC5 | `POST` `{"name":"Backwards","valid_from":"2027-06-01","valid_to":"2027-05-31"}` | 422 | `loc` `["body","valid_to"]`, "Valid to must be on or after valid from" | ✅ | |
| A22 | AC6 | `POST` `{"name":"Inactive start","valid_from":"2027-01-01","is_active":false}` | 422 | `loc` `["body","is_active"]` (extra field) | ✅ | |
| A23 | AC6 | `POST` `{"name":"With currency","valid_from":"2027-01-01","currency":"USD"}` | 422 | `loc` `["body","currency"]` (extra field) | ✅ | |
| A24 | AC3, AC5 | `POST` `{}` | 422 | 2 errors: `name` and `valid_from` | ✅ | |
| A25 | AC1 | `GET /api/price-books/7` | 200 | `name` `Partner 2027` | ✅ | |

Row added during the build (also in the spec's QA steps):

| # | AC | Request | Status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| A26 | AC3, AC5 | `POST` `{"name":"","valid_from":"2027-06-01","valid_to":"2027-05-31"}` | 422 | 2 errors together: `name` "Name is required" and `valid_to` "Valid to must be on or after valid from" | ✅ | |

## Backend / SQL

| # | AC | After step | Query | Expected | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| S1 | AC1 | A1 | `SELECT id, name, valid_from, valid_to, is_active, deactivated_at IS NULL, created_at = updated_at FROM price_books WHERE id = 7;` | `(7, 'Partner 2027', '2027-01-01', '2027-12-31', 1, 1, 1)` | ✅ | |
| S2 | AC2 | A3–A5 | `SELECT id, name, valid_from, valid_to IS NULL FROM price_books WHERE id IN (8, 9, 10) ORDER BY id;` | `(8, 'Distributor 2027', '2027-01-01', 1)`, `(9, 'One day sale', '2027-03-01', 0)`, `(10, 'Explicit null end', '2026-01-01', 1)`; and `SELECT valid_to FROM price_books WHERE id = 9;` → `2027-03-01` | ✅ | |
| S3 | AC3 | A6–A10 | `SELECT id, name, length(name) FROM price_books WHERE id IN (11, 12) ORDER BY id;` and `SELECT COUNT(*) FROM price_books WHERE name = '' OR instr(name, char(0)) > 0;` | `(11, 'Reseller 2027', 13)`, `(12, 'ABCDEFGHIJ…', 60)` and `0` | ✅ | |
| S4 | AC4 | A11, A12 | `SELECT lower(name), COUNT(*) FROM price_books GROUP BY lower(name) HAVING COUNT(*) > 1;` | no rows | ✅ | |
| S5 | AC5, AC6 | A13–A24 | `SELECT COUNT(*) FROM price_books;` and `SELECT COUNT(*) FROM price_books WHERE name IN ('No start', 'Bad month', 'Bad day', 'US format', 'Short', 'Datetime', 'Number', 'Bad end', 'Backwards', 'Inactive start', 'With currency');` | `12` (6 seed + A1, A3, A4, A5, A6, A9) and `0` | ✅ | |
| S6 | AC1, AC6 | all API steps | `SELECT COUNT(*) FROM price_books WHERE id > 6 AND (is_active = 0 OR deactivated_at IS NOT NULL);` and `SELECT COUNT(*) FROM price_books WHERE valid_to IS NOT NULL AND valid_to < valid_from;` | `0` and `0` | ✅ | |
| S7 | AC10 | U8 | `SELECT id, name, valid_from, valid_to, is_active FROM price_books WHERE lower(name) = 'partner 2027';` | exactly 1 row: `(7, 'Partner 2027', '2027-01-01', '2027-12-31', 1)` | ✅ | |
| S8 | AC8, AC9 | U3–U6 | `SELECT COUNT(*) FROM price_books;` | `6` (invalid and duplicate submits wrote nothing) | ✅ | Also after U7 |
| S9 | AC10 | U9 | `SELECT COUNT(*) FROM price_books WHERE name = 'QA Cancel';` | `0` | ✅ | |
| S10 | AC7, AC11, AC12 | U1, U11, U12 | `SELECT COUNT(*) FROM price_books;` | unchanged from the step before (opening the form or the empty state writes nothing) | ✅ | Checked after U12 and U11: unchanged |
