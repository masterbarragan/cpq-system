---
id: 016
type: story
epic: Price books
title: Create a price book
status: committed
approved_on: 2026-12-21
jira: PLAY-94
jira_epic: PLAY-91
depends_on: [001, 002, 015]
---

> **Build order (Price books epic):** 014 (spike) → 015 → **016** → 017 → 018 → 019 → 020 → 021 → 022 → 023. Stores no money, so it does not need spike 014. Reuses the shared form kit (style guide §4.8) from the catalog slices.

## User story
As a **pricing manager**, I want to create a new, empty price book with a name and validity dates, so that I can prepare a price list (e.g. for next year or a partner channel) before adding prices to it.

## Acceptance criteria
- **AC1 (create):** Given the seeded DB, When I `POST /api/price-books {"name": "Partner 2027", "valid_from": "2027-01-01", "valid_to": "2027-12-31"}`, Then I get `201` with `id` 7, `validity` `"upcoming"`, `is_active` true, `deactivated_at` null, `created_at` = `updated_at`, header `Location: /api/price-books/7`; the list now has 7 books in the order `Distributor, List 2025, List 2030, Partner (retired), Partner 2027, QA display cases, Standard`.
- **AC2 (open-ended):** `valid_to` omitted or `null` stores NULL (open-ended): `POST {"name": "Distributor 2027", "valid_from": "2027-01-01"}` → `201`, `valid_to` null. `valid_to` equal to `valid_from` is allowed (a one-day book): `POST {"name": "One day sale", "valid_from": "2027-03-01", "valid_to": "2027-03-01"}` → `201`.
- **AC3 (name rules):** The name is trimmed before validation and storage (`"  Reseller 2027  "` → `"Reseller 2027"`). Missing, empty or whitespace-only → `422` "Name is required"; 61 characters → `422` "At most 60 characters"; exactly 60 → `201`; a control character after trimming (e.g. `"a\u0000b"`) → `422` "Name contains invalid characters". Errors use `loc ["body","name"]`.
- **AC4 (unique name):** A name equal to an existing book's name ignoring case, after trimming, active **or inactive**, → `409` in the `detail[]` shape: `"standard"` → `"Price book Standard already exists"`; `"  partner (RETIRED) "` → `"Price book Partner (retired) already exists"` (the message quotes the stored name). Nothing is written.
- **AC5 (date rules):** `valid_from` missing or `null` → `422` "Valid from is required" (`loc ["body","valid_from"]`). A date that is not exactly `YYYY-MM-DD` or not a real calendar date → `422` "Enter a date as YYYY-MM-DD" on its field: `"2026-13-01"`, `"2026-02-30"`, `"01/02/2026"`, `"2026-1-1"`, `"2026-01-01T00:00:00"`, the JSON number `20260101`. `valid_to` before `valid_from` (`"valid_from": "2027-06-01", "valid_to": "2027-05-31"`) → `422` "Valid to must be on or after valid from" on `loc ["body","valid_to"]`.
- **AC6 (strict body):** New books are always active and have no currency: unknown fields → `422` (e.g. `"is_active": false`, `"currency": "USD"`, `"id": 50`).
- **AC7 (form opens):** Given `/price-books`, When I click "+ New price book", Then a side panel "New price book" opens at `/price-books/new` with the fields Name, Valid from (placeholder `YYYY-MM-DD`) and Valid to (placeholder `YYYY-MM-DD`, hint "Leave empty for no end date"), all empty, focus in Name.
- **AC8 (client validation):** Errors appear under a field after it loses focus, with the same messages as the API. When I press "Save" with Name and Valid from empty, Then no request is sent, the banner reads "2 fields need fixing", both fields show their messages with a 2 px rose border, and focus moves to Name. Typing `2027-02-30` in Valid from shows "Enter a date as YYYY-MM-DD"; Valid from `2027-06-01` with Valid to `2027-05-31` shows "Valid to must be on or after valid from" under Valid to.
- **AC9 (server errors):** Saving the name `standard` shows "Price book Standard already exists" under Name, the banner "1 field needs fixing" and focus on Name; any 422 from the API is mapped to its field the same way.
- **AC10 (success):** Saving `Partner 2027`, `2027-01-01`, `2027-12-31` shows the banner "Price book Partner 2027 created" (`role="status"`), resets the form, adds the row (VALIDITY "Upcoming", STATUS "Active") between "Partner (retired)" and "QA display cases", and the count and the 02 sub-label read "7 price books". "Cancel" or Escape closes the panel without creating anything, returns to `/price-books` and puts focus on "+ New price book".
- **AC11 (empty-state CTA):** Given `seed --reset --empty`, the empty state "No price books yet" shows a primary "+ New price book" button that opens the same form.
- **AC12 (accessibility):** axe reports 0 violations with the panel open, with errors shown, in dark and light; every field has a visible label; the date fields are plain text inputs reachable by Tab.

## Data model changes
None (table from 015). `created_at` = `updated_at` = now (UTC). Uniqueness via `ux_price_books_name_ci` (translated to `409`); the date order via the service check plus 015's `ck_price_books_validity`.

## API contract

`POST /api/price-books`
```json
{ "name": "Partner 2027", "valid_from": "2027-01-01", "valid_to": "2027-12-31" }
```
→ `201`, header `Location: /api/price-books/7`
```json
{ "id": 7, "name": "Partner 2027", "valid_from": "2027-01-01", "valid_to": "2027-12-31", "validity": "upcoming",
  "is_active": true, "created_at": "2026-12-17T10:00:00Z", "updated_at": "2026-12-17T10:00:00Z", "deactivated_at": null }
```
(From 017 on, responses also carry `price_count`, `0` for a new book.)

| Case | Status | Body |
|---|---|---|
| invalid name | 422 | `{"detail":[{"loc":["body","name"],"msg":"Name is required","type":"value_error"}]}` / "At most 60 characters" / "Name contains invalid characters" |
| invalid date | 422 | `{"detail":[{"loc":["body","valid_from"],"msg":"Enter a date as YYYY-MM-DD","type":"value_error"}]}` |
| missing `valid_from` | 422 | `{"detail":[{"loc":["body","valid_from"],"msg":"Valid from is required","type":"value_error"}]}` |
| `valid_to` < `valid_from` | 422 | `{"detail":[{"loc":["body","valid_to"],"msg":"Valid to must be on or after valid from","type":"value_error"}]}` |
| duplicate name | 409 | `{"detail":[{"loc":["body","name"],"msg":"Price book Standard already exists","type":"duplicate"}]}` |
| extra field | 422 | Pydantic "extra fields not permitted", `loc ["body","<field>"]` |

- `extra="forbid"`. Dates are validated as strings matching `^\d{4}-\d{2}-\d{2}$` **and** a real calendar date (one validator, one message), not Pydantic's lenient date parsing.
- Messages are part of the contract (backend and UI use the same texts). The name rules reuse the shared name validator of 004/007 with a 60-character limit.

## UI
```
| Price books  6 price books                         [+ New price book] | New price book              |
| NAME ↑            | VALID FROM | VALID TO   | VALIDITY | STATUS      | ┌ 2 fields need fixing ┐    |
| Distributor       | 2026-01-01 | Open-ended | Current  | (Active)    | Name *       [            ] |
| ...                                                                   | Name is required            |
|                                                                       | Valid from * [YYYY-MM-DD  ] |
|                                                                       | Valid from is required      |
|                                                                       | Valid to     [YYYY-MM-DD  ] |
|                                                                       | Leave empty for no end date |
|                                                                       |        [Cancel] [Save]      |
```
- "+ New price book" primary toolbar button (`data-testid="new-price-book"`) → `/price-books/new`. Side panel `price-book-form` (`size.formPanel`, H2 "New price book") built on the shared `FormPanel` + `NameField` (hint "Up to 60 characters").
- Date fields: RAC `TextField`, DM Mono, `inputMode="numeric"`, placeholder `YYYY-MM-DD`, `field-valid-from` / `field-valid-to`. Client check: regex + real calendar date (no library needed); no date picker (see Open questions). Empty Valid to is sent as `null`.
- Banners `saved-banner` / `error-banner`; `form-save`, `form-cancel`. Behaviour of the shared form kit (pending state, no double submit, 409/422 mapping, focus on first invalid field).
- The list query and the stepper count are invalidated on success.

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
App: http://localhost:5173/price-books · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`, or `uv run python -m sqlite3 cpq.db "<query>"` from `backend/`. SQL results are written as tuples; the sqlite3 shell shows them separated by `|`, with NULL as empty. Run the API block in order; re-seed with `--reset` before the UI block so new ids start at 7 again. "Upcoming" for books starting `2027-01-01` holds until 2026-12-31 (UTC); from 2027-01-01 they read "Current" (`current`).

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `POST /api/price-books` `{"name":"Partner 2027","valid_from":"2027-01-01","valid_to":"2027-12-31"}` | 201 | `id` 7, `validity` `upcoming`, `is_active` true, `deactivated_at` null, `created_at` = `updated_at`; header `Location: /api/price-books/7` |
| A2 | AC1 | `GET /api/price-books` | 200 | `total` 7; names `Distributor, List 2025, List 2030, Partner (retired), Partner 2027, QA display cases, Standard` |
| A3 | AC2 | `POST` `{"name":"Distributor 2027","valid_from":"2027-01-01"}` | 201 | `id` 8, `valid_to` null |
| A4 | AC2 | `POST` `{"name":"One day sale","valid_from":"2027-03-01","valid_to":"2027-03-01"}` | 201 | `id` 9, `valid_from` = `valid_to` = `2027-03-01` |
| A5 | AC2 | `POST` `{"name":"Explicit null end","valid_from":"2026-01-01","valid_to":null}` | 201 | `id` 10, `valid_to` null, `validity` `current` |
| A6 | AC3 | `POST` `{"name":"  Reseller 2027  ","valid_from":"2027-01-01"}` | 201 | `id` 11, `name` `"Reseller 2027"` |
| A7 | AC3 | `POST` `{"name":"   ","valid_from":"2027-01-01"}` | 422 | `loc` `["body","name"]`, "Name is required" |
| A8 | AC3 | `POST` `{"name":"<'ABCDEFGHIJ' x 6 + 'K'>","valid_from":"2027-01-01"}` (61 chars) | 422 | "At most 60 characters" |
| A9 | AC3 | `POST` `{"name":"<'ABCDEFGHIJ' x 6>","valid_from":"2027-01-01"}` (60 chars) | 201 | `id` 12, `name` length 60 |
| A10 | AC3 | `POST` `{"name":"a\u0000b","valid_from":"2027-01-01"}` | 422 | "Name contains invalid characters" |
| A11 | AC4 | `POST` `{"name":"standard","valid_from":"2027-01-01"}` | 409 | `detail[0]` = `{"loc":["body","name"],"msg":"Price book Standard already exists","type":"duplicate"}` |
| A12 | AC4 | `POST` `{"name":"  partner (RETIRED) ","valid_from":"2027-01-01"}` (inactive book's name) | 409 | `msg` "Price book Partner (retired) already exists" |
| A13 | AC5 | `POST` `{"name":"No start"}` | 422 | `loc` `["body","valid_from"]`, "Valid from is required" |
| A14 | AC5 | `POST` `{"name":"Bad month","valid_from":"2026-13-01"}` | 422 | `loc` `["body","valid_from"]`, "Enter a date as YYYY-MM-DD" |
| A15 | AC5 | `POST` `{"name":"Bad day","valid_from":"2026-02-30"}` | 422 | same as A14 |
| A16 | AC5 | `POST` `{"name":"US format","valid_from":"01/02/2026"}` | 422 | same as A14 |
| A17 | AC5 | `POST` `{"name":"Short","valid_from":"2026-1-1"}` | 422 | same as A14 |
| A18 | AC5 | `POST` `{"name":"Datetime","valid_from":"2026-01-01T00:00:00"}` | 422 | same as A14 |
| A19 | AC5 | `POST` `{"name":"Number","valid_from":20260101}` | 422 | same as A14 |
| A20 | AC5 | `POST` `{"name":"Bad end","valid_from":"2027-01-01","valid_to":"2027-02-29"}` (2027 is not a leap year) | 422 | `loc` `["body","valid_to"]`, "Enter a date as YYYY-MM-DD" |
| A21 | AC5 | `POST` `{"name":"Backwards","valid_from":"2027-06-01","valid_to":"2027-05-31"}` | 422 | `loc` `["body","valid_to"]`, "Valid to must be on or after valid from" |
| A22 | AC6 | `POST` `{"name":"Inactive start","valid_from":"2027-01-01","is_active":false}` | 422 | `loc` `["body","is_active"]` (extra field) |
| A23 | AC6 | `POST` `{"name":"With currency","valid_from":"2027-01-01","currency":"USD"}` | 422 | `loc` `["body","currency"]` (extra field) |
| A24 | AC3, AC5 | `POST` `{}` | 422 | 2 errors: `name` and `valid_from` |
| A25 | AC1 | `GET /api/price-books/7` | 200 | `name` `Partner 2027` |
| A26 | AC3, AC5 | `POST` `{"name":"","valid_from":"2027-06-01","valid_to":"2027-05-31"}` | 422 | 2 errors together: `name` "Name is required" and `valid_to` "Valid to must be on or after valid from" |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC1 | A1 | `SELECT id, name, valid_from, valid_to, is_active, deactivated_at IS NULL, created_at = updated_at FROM price_books WHERE id = 7;` | `(7, 'Partner 2027', '2027-01-01', '2027-12-31', 1, 1, 1)` |
| S2 | AC2 | A3–A5 | `SELECT id, name, valid_from, valid_to IS NULL FROM price_books WHERE id IN (8, 9, 10) ORDER BY id;` | `(8, 'Distributor 2027', '2027-01-01', 1)`, `(9, 'One day sale', '2027-03-01', 0)`, `(10, 'Explicit null end', '2026-01-01', 1)`; and `SELECT valid_to FROM price_books WHERE id = 9;` → `2027-03-01` |
| S3 | AC3 | A6–A10 | `SELECT id, name, length(name) FROM price_books WHERE id IN (11, 12) ORDER BY id;` and `SELECT COUNT(*) FROM price_books WHERE name = '' OR instr(name, char(0)) > 0;` | `(11, 'Reseller 2027', 13)`, `(12, 'ABCDEFGHIJ…', 60)` and `0` |
| S4 | AC4 | A11, A12 | `SELECT lower(name), COUNT(*) FROM price_books GROUP BY lower(name) HAVING COUNT(*) > 1;` | no rows |
| S5 | AC5, AC6 | A13–A24 | `SELECT COUNT(*) FROM price_books;` and `SELECT COUNT(*) FROM price_books WHERE name IN ('No start', 'Bad month', 'Bad day', 'US format', 'Short', 'Datetime', 'Number', 'Bad end', 'Backwards', 'Inactive start', 'With currency');` | `12` (6 seed + A1, A3, A4, A5, A6, A9) and `0` |
| S6 | AC1, AC6 | all API steps | `SELECT COUNT(*) FROM price_books WHERE id > 6 AND (is_active = 0 OR deactivated_at IS NOT NULL);` and `SELECT COUNT(*) FROM price_books WHERE valid_to IS NOT NULL AND valid_to < valid_from;` | `0` and `0` |
| S7 | AC10 | U8 | `SELECT id, name, valid_from, valid_to, is_active FROM price_books WHERE lower(name) = 'partner 2027';` | exactly 1 row: `(7, 'Partner 2027', '2027-01-01', '2027-12-31', 1)` |
| S8 | AC8, AC9 | U3–U6 | `SELECT COUNT(*) FROM price_books;` | `6` (invalid and duplicate submits wrote nothing) |
| S9 | AC10 | U9 | `SELECT COUNT(*) FROM price_books WHERE name = 'QA Cancel';` | `0` |
| S10 | AC7, AC11, AC12 | U1, U11, U12 | `SELECT COUNT(*) FROM price_books;` | unchanged from the step before (opening the form or the empty state writes nothing) |

### UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC7 | Open `http://localhost:5173/price-books`, click "+ New price book" | URL `/price-books/new`; panel "New price book" with Name, Valid from, Valid to (placeholders `YYYY-MM-DD`, hint "Leave empty for no end date"); focus in Name |
| U2 | AC8 | Click "Save" with all fields empty | Banner "2 fields need fixing"; "Name is required" and "Valid from is required" with rose borders; focus in Name; DevTools Network: no `POST /api/price-books` |
| U3 | AC8 | Type `2027-02-30` in Valid from, press Tab | "Enter a date as YYYY-MM-DD" under Valid from |
| U4 | AC8 | Valid from `2027-06-01`, Valid to `2027-05-31`, press Tab | "Valid to must be on or after valid from" under Valid to |
| U5 | AC3 | Type 61 characters in Name, press Tab | "At most 60 characters" |
| U6 | AC9 | Name `standard`, Valid from `2027-01-01`, clear Valid to, Save | Under Name "Price book Standard already exists"; banner "1 field needs fixing"; focus in Name; still 6 rows |
| U7 | AC4 | Name `Partner (RETIRED)`, Save | "Price book Partner (retired) already exists" |
| U8 | AC10 | Name `Partner 2027`, Valid from `2027-01-01`, Valid to `2027-12-31`, Save | Banner "Price book Partner 2027 created"; form empty again; new row Partner 2027, `2027-01-01`, `2027-12-31`, Upcoming, Active between "Partner (retired)" and "QA display cases"; "7 price books"; 02 sub-label "7 price books" |
| U9 | AC10 | Type Name `QA Cancel`, click "Cancel" | Panel closes, URL `/price-books`, focus on "+ New price book", no new row |
| U10 | AC2 | "+ New price book", Name `Distributor 2027`, Valid from `2027-01-01`, Valid to empty, Save | Banner "Price book Distributor 2027 created"; row shows "Open-ended" and "Upcoming"; "8 price books" |
| U11 | AC11 | Stop the API, `uv run python -m app.seed --reset --empty`, start it, open `/price-books` | Empty state "No price books yet" now has "+ New price book"; clicking it opens the form. Re-seed with `--reset` afterwards |
| U12 | AC12 | Open `/price-books/new`, show errors (U2), run the **axe DevTools** extension in dark and light (automated: `vitest-axe`) | 0 violations |
| U13 | AC7 | Open `http://localhost:5173/price-books/new` directly, press Escape | The panel opens from the URL; Escape closes it |
| U14 | AC10 | DevTools › Network › "3G". Fill a valid book, click "Save", try typing and Escape while it saves | Nothing changes until the save ends; exactly one `POST`; then the success banner. Turn throttling off |
| U15 | AC8 | On an empty form: Valid from `2027-06-01`, Valid to `2027-05-31`, press Tab. Then change only Valid from to `2027-05-01` | The error under Valid to appears, then disappears as soon as Valid from is a complete, earlier date |
| U16 | AC7 | Stop the API and open `http://localhost:5173/price-books/new`; start the API again afterwards | The list shows "Could not load price books"; the panel still opens with focus in Name, and "Cancel" closes it |

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Adding prices (018); copying prices from another book ("clone a price book"); CSV import.
- Editing the name or dates (021); deactivating (022).
- A calendar date picker; time-of-day validity; time zones other than UTC.
- A currency, region, customer or channel on the book.

## Open questions
Proposed defaults in bold. Nothing is decided until Gate 1.
1. **Date input** as a plain `YYYY-MM-DD` text field (fast for back-office users, no new component). Alternative: RAC `DateField` / `DatePicker` with a calendar popover (needs a new style-guide pattern and an ISO locale). Default: **plain text field**.
2. **New books are always active**, like categories (no "create inactive" switch). Default: **yes**.
3. **Clone a price book** (copy every price of an existing book into a new one) is a common CPQ need when preparing next year's list. Default: **not in this epic**; a follow-up slice if wanted.
4. **No limit on the date range** (any real date from `0001-01-01` to `9999-12-31` is accepted). Default: **no limit**. Alternative: 2000-01-01 to 2099-12-31.
