---
id: 027
type: story
epic: Price books
title: Reject invisible and direction characters in names
status: spec-approved
jira: PLAY-104
jira_epic: PLAY-91
depends_on: [004, 005, 007, 016]
---

## User story
As a **pricing manager**, I want names with invisible or text-direction characters to be refused, so that two price books, categories or products can't look the same while being different.

Origin: bug PLAY-104. Today the shared name check refuses only control characters (`Cc`) and lone surrogates (`Cs`), so `QA-Tw<U+200B>in` is saved next to `QA-Twin` and reads the same.

## Acceptance criteria
"Hidden character" means any of these, anywhere in the name **after trimming**:
- a Unicode format character (`Cf`), e.g. U+200B zero-width space, U+202E right-to-left override, U+FEFF byte order mark, U+00AD soft hyphen
- a line or paragraph separator (`Zl`, `Zp`: U+2028, U+2029)
- a blank filler: U+115F, U+1160, U+3164, U+FFA0, U+2800

**Exception:** U+200D (zero-width joiner) is allowed only when it joins an emoji: the character before it is `So`, `Sk` or U+FE0F, **and** the character after it is `So` or `Sm`.

- **AC1 (price books):** Given a name with a hidden character, When I `POST /api/price-books`, Then `422` "Name contains invalid characters" with `loc ["body","name"]`, and nothing is written.
- **AC2 (categories):** The same for `POST /api/categories` and `PATCH /api/categories/{id}`.
- **AC3 (products):** The same for `POST /api/products` and `PATCH /api/products/{id}`. A refused `PATCH` adds nothing to the change log.
- **AC4 (joiner):** U+200D between letters (`"ab\u200dcd"`), or at the start or end of a name, is refused. Joined emoji are accepted and stored unchanged, e.g. 👨‍👩‍👧, 🧑🏽‍💻, 🏳️‍🌈.
- **AC5 (ordinary text still works):** Accents, non-Latin scripts, single emoji, symbols and a no-break space (U+00A0) inside a name are accepted, as today.
- **AC6 (order of the checks):** The order stays: "Name is required", then "Name contains invalid characters", then the length message.
- **AC7 (forms):** The New price book, New category, Edit category, New product and Edit product forms apply the same rule and show the same message under Name, without sending the `POST` or `PATCH`.
- **AC8 (names already stored):** No stored name is changed. A record whose stored name has a hidden character still opens and is listed, and can be deactivated and reactivated. Its Edit form asks for a corrected name before it saves anything. Through the API, a `PATCH` that doesn't send `name` still works.

## Data model changes
None. No migration, and no clean-up of stored names.

## API contract
No endpoint, status code or message is added. The existing `422` covers more characters:
```json
{"detail":[{"loc":["body","name"],"msg":"Name contains invalid characters","type":"value_error"}]}
```
This extends 004 AC4, 007 AC3 and 016 AC3. Slice 021 (edit a price book, not built) uses the same check, so it gets the rule too.

## UI
No new screen, text or token: the existing error under Name.
```
Name
[ QA-Twin                      ]
Name contains invalid characters
```
- One shared rule per side: `backend/app/catalog/rules.py` and `frontend/src/components/form/nameRules.ts`. Both are tested with the same list of names.
- **Known difference:** browsers trim U+FEFF at the start or end of a name, and Python doesn't. The form therefore saves the name without it, while a direct API request gets `422`. Neither stores it.
- The test `test_name_ordinary_unicode_accepted` expects `"a\u200bb"` to be accepted. The build moves that case to the refused names.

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
App: http://localhost:5173 · API docs: http://localhost:8000/docs · SQL, from `backend/`: `uv run python -m sqlite3 cpq.db "<query>"`. Run the API steps, then SQL, then UI.

### API
"Invalid" means `422` with `loc` `["body","name"]` and `msg` "Name contains invalid characters".

| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `POST /api/price-books` `{"name":"QA-Twin","valid_from":"2027-01-23"}` | 201 | `name` `QA-Twin` |
| A2 | AC1 | `POST /api/price-books` `{"name":"QA-Tw\u200bin","valid_from":"2027-01-23"}` | 422 | Invalid |
| A3 | AC1 | As A2 with `"ab\u202ecd"`, `"ab\ufeffcd"`, `"ab\u00adcd"`, `"ab\u2028cd"`, `"ab\u3164cd"` (5 requests) | 422 | Invalid, all five |
| A4 | AC4 | As A2 with `"ab\u200dcd"`, then `"abcd\u200d"` | 422 | Invalid, both |
| A5 | AC4 | `POST /api/price-books` `{"name":"QA \ud83d\udc68\u200d\ud83d\udc69\u200d\ud83d\udc67","valid_from":"2027-01-23"}` | 201 | `name` `QA 👨‍👩‍👧` |
| A6 | AC5 | `POST /api/price-books` `{"name":"QA Été 日本 مرحبا","valid_from":"2027-01-23"}` | 201 | the same `name` |
| A7 | AC6 | `POST /api/price-books` `{"name":"\u200b<'ABCDEFGHIJ' x 7>","valid_from":"2027-01-23"}` (71 characters) | 422 | Invalid, not "At most 60 characters" |
| A8 | AC2 | `POST /api/categories` `{"name":"Hard\u200bware"}` | 422 | Invalid |
| A9 | AC2 | `PATCH /api/categories/1` `{"name":"Hard\u200bware"}` | 422 | Invalid |
| A10 | AC3 | `POST /api/products` `{"sku":"QA-HID-01","name":"ab\u202ecd","category_id":1}` | 422 | Invalid |
| A11 | AC3 | `PATCH /api/products/1` `{"name":"ab\u202ecd"}` | 422 | Invalid |
| A12 | AC3 | `GET /api/products/1/changes` | 200 | no entries |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC1, AC4–AC6 | A7 | `SELECT COUNT(*) FROM price_books;` | `(9,)`: 6 seeded, plus A1, A5 and A6 |
| S2 | AC1 | A7 | `SELECT COUNT(*) FROM price_books WHERE instr(name, char(8203)) + instr(name, char(8238)) + instr(name, char(65279)) > 0;` | `(0,)` |
| S3 | AC4 | A5 | `SELECT COUNT(*) FROM price_books WHERE instr(name, char(8205)) > 0;` | `(1,)` |
| S4 | AC2 | A9 | `SELECT COUNT(*), SUM(name = 'Hardware') FROM categories;` | `(7, 1)` |
| S5 | AC3 | A11 | `SELECT COUNT(*), SUM(name = 'Cat6A Patch Cable, 50-pack') FROM products;` | `(10, 1)` |
| S6 | AC8 | S5 (prepares A13 and U5) | `UPDATE products SET name = 'Old' \|\| char(8203) \|\| 'Name' WHERE id = 2;` In a terminal type `\|\|` without the backslashes | no output |

Then one more API step:

| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A13 | AC8 | `PATCH /api/products/2` `{"category_id":1}` | 200 | `category_id` 1; the name is unchanged |

### UI
Put a hidden character on the clipboard in PowerShell, then paste it in the field:
```powershell
Set-Clipboard ("QA-Tr" + [char]0x200B + "io")
```

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC7, AC1 | Open `http://localhost:5173/price-books/new` with DevTools › Network open. Paste in Name, set Valid from to `2027-01-23`, click "Save" | "Name contains invalid characters" under Name; no `POST` |
| U2 | AC7 | Clear Name, type `QA-Trio`, click "Save" | The error goes away and the book is created |
| U3 | AC7, AC2 | Open `/catalog/categories/new`, paste in Name and save. Then do the same on `/catalog/categories/1/edit` | The same error both times; no `POST` or `PATCH` |
| U4 | AC7, AC3 | Open `/catalog/new`, enter SKU `QA-HID-02`, paste in Name, choose Hardware and save. Then paste in Name on `/catalog/1/edit` and save | The same error both times; no `POST` or `PATCH` |
| U5 | AC8 | Open `/catalog/2/edit`. Change only the category and save. Then retype the name as `Old Name` and save | It opens and shows `OldName`. The first save shows the error under Name and sends no `PATCH`; the second one saves |
| U6 | AC4 | On `/price-books/new` enter the name `QA 🧑🏽‍💻` (pasted) and Valid from `2027-01-23`, and save | The book is created and the emoji shows as one picture |
| U7 | AC7 | With the error showing, run the **axe DevTools** extension | 0 violations, in dark and light |

Afterwards run `uv run python -m app.seed --reset`.

## Definition of Done
- [ ] Backend and UI implemented, matching the ACs (no migration)
- [ ] pytest and Vitest (incl. `vitest-axe`) cover every AC, with the same list of names on both sides; all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- **Other lookalikes:** letters that look alike in different alphabets (Latin `A`, Cyrillic `А`), double spaces, a no-break space instead of a space, accents stored in a different form, and variation selectors (U+FE0F, which emoji need).
- Finding or repairing names that are already stored.
- SKUs (they already allow only A–Z, 0–9 and hyphens) and the search box.

## Decisions (by the human)
1. **Invisible and direction characters are refused in names** (2026-12-24, PLAY-104), with U+200D still allowed for emoji.
2. **Joiners inside words are refused in every language** (approved with the spec, 2026-12-24). Persian uses U+200C, and some Indic scripts use U+200C or U+200D inside words, so those names are refused: each of these characters can also make two names look the same.
3. **The flag emoji of England, Scotland and Wales are refused** (approved with the spec, 2026-12-24). They are built from hidden tag characters. Country flags work.

## Open questions
None.
