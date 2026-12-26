---
id: 028
type: story
epic: Product catalog
title: Show times in the user's local time instead of UTC
status: spec-approved
jira: PLAY-105
jira_epic: PLAY-51
depends_on: [005, 008]
---

## User story
As a **catalog manager**, I want to see times in my local time, so that I know when a change was made without converting from UTC.

Origin: enhancement request PLAY-105. The only time of day in the UI today is in **History**, in the Edit product panel (008). It always shows UTC.

## Acceptance criteria
"Local time" is the time zone of the user's browser.

- **AC1 (local time):** Given a change stored at `2026-11-23T11:02:13Z` and a browser in Bogotá, When I open the product's Edit panel, Then its History entry shows `2026-11-23 06:02 UTC-05:00`. The format is `YYYY-MM-DD HH:mm UTC±hh:mm`, with a 24-hour clock and seconds cut off, not rounded.
- **AC2 (the date moves too):** The date is the local one: `2026-11-23T03:30:00Z` shows `2026-11-22 22:30 UTC-05:00` in Bogotá, and `2026-12-31T23:30:00Z` shows `2027-01-01 08:30 UTC+09:00` in Tokyo.
- **AC3 (offset of that moment):** Each entry uses the offset that applied when the change was made. In Madrid, `2026-07-01T10:00:00Z` shows `2026-07-01 12:00 UTC+02:00`, and `2026-12-01T10:00:00Z` shows `2026-12-01 11:00 UTC+01:00`. Offsets that aren't whole hours work: `2026-11-23T20:15:00Z` shows `2026-11-24 01:45 UTC+05:30` in Kolkata.
- **AC4 (browser in UTC):** When the offset is zero, the text ends in `UTC` with no offset, the same as today: `2026-11-23 11:02 UTC`.
- **AC5 (UTC stays in the markup):** Each time is a `<time>` element whose `datetime` attribute is the API's UTC value, unchanged.
- **AC6 (the rest of History is unchanged):** The order (newest first), the texts, the refresh after Save, Deactivate and Reactivate, and the empty, loading and error states stay as in 008. History is still not a Tab stop, and axe reports 0 violations.
- **AC7 (API and database stay in UTC):** `changed_at` is stored and returned in UTC, as today. Changing the browser's time zone changes only what the screen shows.

## Data model changes
None.

## API contract
None. `GET /api/products/{id}/changes` keeps returning `changed_at` in ISO 8601 UTC with `Z` (008 AC6).

## UI
Browser in Bogotá:
```
| History                                              |
| 2026-11-23 06:02 UTC-05:00                           |
| Name: Rack Server R740, 2x… → Rack Server R740xd, 2x…|
```
- Same place, font and colour as today; only the text changes. The offset uses a plain hyphen or plus sign.
- One shared formatter in `frontend/src/lib/`, so any screen that shows a time of day later uses it too. It replaces `formatChangeTime` in `ProductHistory.tsx`. The style guide gets this rule.
- A value that can't be read as a date is shown as it came, as today.
- This replaces the time format in 008 AC7 and its "no local time-zone conversion" note. The 008 spec gets a pointer to this slice, and the 008 tests that expect UTC are updated.
- The Vitest tests set the time zone themselves, so they give the same result on any computer and in CI.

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
App: http://localhost:5173/catalog · API docs: http://localhost:8000/docs · SQL, from `backend/`: `uv run python -m sqlite3 cpq.db "<query>"`.

Then add four changes with fixed times to product 3 (local database only):
```sql
INSERT INTO product_changes (product_id, field, old_value, new_value, changed_at) VALUES (3, 'name', 'A', 'B', '2026-07-01 10:00:00.000000'), (3, 'name', 'B', 'C', '2026-11-23 03:30:00.000000'), (3, 'name', 'C', 'D', '2026-11-23 11:02:13.000000'), (3, 'name', 'D', 'E', '2026-11-23 20:15:00.000000');
```
**Changing the browser's time zone:** in Chrome, DevTools › ⋮ › More tools › Sensors › Location, choose or add a location with the time zone ID, then reload. The setting works only while DevTools is open.

### API
The slice changes no endpoint, so the API level checks that the times are still in UTC. AC1–AC5 are visible only in the UI.

| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC7 | `GET /api/products/3/changes` | 200 | `total` 4; `changed_at` in this order: `2026-11-23T20:15:00Z`, `2026-11-23T11:02:13Z`, `2026-11-23T03:30:00Z`, `2026-07-01T10:00:00Z` |
| A2 | AC7 (error case) | `GET /api/products/999/changes` | 404 | `{"detail":"Product 999 not found"}` (unchanged) |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC7 | U4 | `SELECT COUNT(*), MIN(changed_at), MAX(changed_at) FROM product_changes WHERE product_id = 3;` | `(4, '2026-07-01 10:00:00.000000', '2026-11-23 20:15:00.000000')`: viewing changes nothing |
| S2 | AC7 | U5 | `SELECT pc.changed_at = p.updated_at, abs(strftime('%s','now') - strftime('%s', pc.changed_at)) < 600 FROM product_changes pc JOIN products p ON p.id = pc.product_id WHERE pc.product_id = 5;` (within 10 minutes of U5) | `(1, 1)`: stored in UTC |

### UI
| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC1, AC2, AC6 | Time zone `America/Bogota`. Open `http://localhost:5173/catalog/3/edit` | History, from the top: `2026-11-23 15:15 UTC-05:00`, `2026-11-23 06:02 UTC-05:00`, `2026-11-22 22:30 UTC-05:00`, `2026-07-01 05:00 UTC-05:00` |
| U2 | AC2, AC3 | Time zone `Asia/Kolkata`, reload | `2026-11-24 01:45 UTC+05:30`, `2026-11-23 16:32 UTC+05:30`, `2026-11-23 09:00 UTC+05:30`, `2026-07-01 15:30 UTC+05:30` |
| U3 | AC3 | Time zone `Europe/Madrid`, reload | `2026-11-23 21:15 UTC+01:00`, `2026-11-23 12:02 UTC+01:00`, `2026-11-23 04:30 UTC+01:00`, `2026-07-01 12:00 UTC+02:00` (summer time) |
| U4 | AC4 | Time zone `UTC`, reload | `2026-11-23 20:15 UTC`, `2026-11-23 11:02 UTC`, `2026-11-23 03:30 UTC`, `2026-07-01 10:00 UTC` |
| U5 | AC1, AC6 | Close DevTools and open `/catalog/5/edit`. Change Name to `Rack Server R740, 256 GB` and save | Without reload, a new entry appears with your computer's current time and its offset |
| U6 | AC5 | On `/catalog/3/edit`, inspect the second time in DevTools › Elements | `<time datetime="2026-11-23T11:02:13Z">` |
| U7 | AC6 | Press Tab through the panel, then run the **axe DevTools** extension | History is not a Tab stop; 0 violations, in dark and light |

Afterwards run `uv run python -m app.seed --reset`.

## Definition of Done
- [ ] UI implemented, matching the ACs (no backend change, no migration); style guide and 008 spec updated
- [ ] Vitest (incl. `vitest-axe`) covers AC1–AC6 in several time zones; the existing pytest tests cover AC7; all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- **Price book validity** (Current, Upcoming, Expired). It still changes at midnight UTC (015 decision 4), and "Valid from" and "Valid to" are dates without a time.
- The default date of "Check a price" (023), which is today's UTC date.
- A setting to choose a time zone or a time format.
- Relative times ("2 hours ago") and a clock on the screen.

## Decisions (by the human)
Approved with the spec on 2026-12-24:
1. **The time zone is shown next to each time**, not once for the list. The offset can differ between entries because of summer time.
2. **No UTC time on hover or keyboard focus.** The offset is on screen, so UTC can be worked out, and a tooltip on each entry would add a Tab stop for every change in the list.
3. **`YYYY-MM-DD` and a 24-hour clock for every browser**, as today. It matches the other dates in the app and can't be misread.

## Open questions
None.
