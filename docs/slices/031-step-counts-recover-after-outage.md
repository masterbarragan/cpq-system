---
id: 031
type: story
epic: Product catalog
title: Bring the step counts back once the API answers again
status: spec-approved
jira: PLAY-74
jira_epic: PLAY-51
depends_on: [003, 007, 015, 017]
---

## User story
As a **catalog manager**, I want the counts in the top navigation to come back once the app can reach the API again, so that I don't have to reload the page to stop seeing "Unavailable".

Origin: bug PLAY-74. After an outage, "Retry" on `/catalog?q=lic` loads the products, but the Catalog step keeps saying "Unavailable". The header asks for each count only once, and "Retry" repeats only the request of the screen it is on.

## Acceptance criteria
"Step counts" are the sub-labels of `01 Catalog` ("10 products") and `02 Price books` ("6 price books"). "Stuck" means one still says "Unavailable" although the API answers again.

- **AC1 (Retry with a search):** Given every request failed on `/catalog?q=lic`, When the API answers again and I press "Retry", Then the 2 matching products load, the count next to the title says "2 products", and the steps show "10 products" and "6 price books", without a reload.
- **AC2 (Retry on any screen):** The same happens with "Retry" on `/catalog`, `/catalog/categories`, `/price-books` and `/price-books/1`: both step counts come back, not only the one of the screen I am on.
- **AC3 (without Retry):** Given a step count says "Unavailable" and the API answers again, When any other data loads (for example after a new search, sort or filter), or I open another screen (including `/pricing`, which loads nothing itself), Then the step counts come back.
- **AC4 (still down):** While the API still doesn't answer, the steps keep saying "Unavailable", also while a count is being asked for again (no flicker to "Loading…"). The app doesn't keep asking by itself: a failed count is asked for again only after one of the moments in AC1–AC3.
- **AC5 (no extra requests when all is well):** When no step count has failed, pressing "Retry", searching and changing screens send the same requests as today.
- **AC6 (the rest is unchanged):** The Catalog count is still the whole catalog, whatever the filter (003 AC8). The counts still refresh after creating or changing something. The first load still says "Loading…", and Pricing still says "Not available yet".

## Data model changes
None.

## API contract
None. The steps use the existing `GET /api/products` and `GET /api/price-books`.

## UI
No new elements or texts.
- **The rule, in one place** (the header, `frontend/src/components/AppShell.tsx`, or a small hook it uses): when another request succeeds, or the path changes, ask again for every step count whose last request failed and that isn't being asked for already. The "Retry" buttons don't change, so any screen added later is covered too.
- The style guide (4.2) gets this rule.
- **Tried before writing this spec**, on the running app with a simulated outage:

| After the API answers again | Steps today | Steps with the rule |
|---|---|---|
| "Retry" on `/catalog?q=lic` (the ticket) | Unavailable / Unavailable | 10 products / 6 price books |
| "Retry" on `/catalog` | 10 products / Unavailable | 10 products / 6 price books |
| "Retry" on `/catalog/categories` or `/price-books/1` | Unavailable / Unavailable | 10 products / 6 price books |
| A new search, without "Retry" | Unavailable / Unavailable | 10 products / 6 price books |
| Opening Pricing | Unavailable / Unavailable | 10 products / 6 price books |

If only the counts keep failing while the rest works, each was asked for once more and then left alone, so there is no request loop.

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

**Causing an outage:** stop the API (Ctrl+C in its terminal) and start it again with the same command. On staging, use DevTools › Network request blocking with the pattern `*/api/*` instead, and turn it off to end the outage. Don't reload the page after the outage ends unless a step says so.

### API
The slice changes no endpoint, so the API level only checks the two counts the steps show. AC1–AC5 are visible only in the UI.

| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC6 | `GET /api/products` | 200 | `total` 10 |
| A2 | AC6 | `GET /api/price-books` | 200 | `total` 6 |
| A3 | AC1 | `GET /api/products?q=lic` | 200 | `total` 2: `LIC-VPN-100`, `SW-ERP-ENT` |
| A4 | AC6 (error case) | `GET /api/products?sort=price` | 422 | an error for `sort` (unchanged) |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC6 | U7 | `SELECT (SELECT COUNT(*) FROM products), (SELECT COUNT(*) FROM price_books), (SELECT COUNT(*) FROM product_changes);` | `(10, 6, 0)`: these screens only read |

### UI
| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC1 | Stop the API and open `http://localhost:5173/catalog?q=lic`. Start the API and press "Retry" | First "Could not load products", and both steps say "Unavailable". After "Retry": 2 rows, "2 products" next to the title, and the steps say "10 products" and "6 price books" |
| U2 | AC2 | Stop the API and open `/catalog/categories`. Start the API and press "Retry" | The categories load, and the steps say "10 products" and "6 price books" |
| U3 | AC2 | The same on `/catalog`, on `/price-books` and on `/price-books/1` | The screen loads, and both steps show their counts each time |
| U4 | AC3 | Stop the API and open `/catalog?q=lic`. Start the API. Don't press "Retry": change the search to `srv` | 2 rows (`SRV-EDGE-02`, `SRV-R740-01`), and the steps say "10 products" and "6 price books" |
| U5 | AC3 | Stop the API and open `/catalog?q=lic`. Start the API and click the "Pricing" step | The Pricing screen opens, and the steps say "10 products" and "6 price books" |
| U6 | AC4 | Stop the API and open `/catalog?q=lic` with DevTools › Network open. Press "Retry" while the API is still down, then wait 10 seconds | The error state comes back, both steps say "Unavailable" the whole time, and no request is sent during the 10 seconds |
| U7 | AC5 | With the API running, open `/catalog` with DevTools › Network open and clear the list. Type `lic` in the search, then click "Inactive" | One `GET /api/products?…` for each change; no `GET /api/products` without parameters and no `GET /api/price-books` |

## Definition of Done
- [ ] UI implemented, matching the ACs (no backend change, no migration); style guide updated
- [ ] Vitest covers AC1–AC6, including that a count that keeps failing isn't asked for in a loop; the existing pytest tests cover the endpoints; all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Asking again by itself on a timer, when the window gets focus or when the network comes back.
- A "Retry" button in the header.
- Other parts of a screen that failed on their own, such as the Category list or History. They have their own "Retry".

## Decisions (by the human)
Approved with the spec on 2026-12-26:
1. **Fix every case with the same cause, not only the ticket's** (AC2, AC3): the Price books step, the other screens, and recovering without "Retry".
2. **"Unavailable" stays while a count is being asked for again** (AC4), so it doesn't flicker to "Loading…" while the API is still down.

## Open questions
None.
