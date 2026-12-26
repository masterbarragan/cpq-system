---
id: 029
type: story
epic: Price books
title: Stop announcing rounded prices as buttons to screen readers
status: spec-approved
jira: PLAY-106
jira_epic: PLAY-91
depends_on: [017]
---

## User story
As a **pricing manager who uses a screen reader or only the keyboard**, I want a rounded price to be read as a value, not as a button, so that I don't try to activate something that has no action.

Origin: bug PLAY-106. A rounded price (dotted underline) carries `role="button"` only to satisfy a check in the tooltip library. NVDA therefore says "button". Pressing Enter or Space has no action, and it even hides the exact value that was showing.

## Acceptance criteria
"Rounded price" means a value with a dotted underline (017 AC8). "Exact value" means its tooltip, e.g. "0.0050 USD exact".

- **AC1 (not a control):** Given `/price-books/5`, Then no rounded price has the role of a button, a link or any other control, in the page or for a screen reader. It is still read with its exact value: "0.01, exact value 0.0050 USD".
- **AC2 (keys don't hide it):** Given a rounded price has keyboard focus and its exact value is showing, When I press Enter, Space or any other key that doesn't move focus, Then the exact value stays visible and nothing else happens. Escape still closes it.
- **AC3 (a click doesn't hide it):** Given the pointer is over a rounded price, When I click it, Then the exact value stays visible until the pointer leaves.
- **AC4 (the rest stays as in 017):** The exact value still opens on hover and on keyboard focus, and closes when the pointer or the focus leaves. The table is still one Tab stop, the arrow keys still reach each rounded price with a visible focus ring, and the look is unchanged. Prices that aren't rounded are still plain text that can't take focus.
- **AC5 (accessibility checks):** axe reports 0 violations on `/price-books/1` and `/price-books/5`, with and without an exact value showing, in dark and light. The browser console shows no new warning.

## Data model changes
None.

## API contract
None.

## UI
- No visual change. Only `frontend/src/components/PrecisionValue.tsx` changes, so every screen that shows a rounded price later (018, 019, 023, the pricing breakdown) gets the fix.
- **No role:** the value becomes focusable plain text. The library's `Focusable` wrapper warns without a role, but the hook under it, `useFocusable`, doesn't check. It comes from `react-aria`, which `react-aria-components` already installs. The build adds it to `package.json` at the version already installed (3.53.1), so no second copy is bundled.
- **Keys and clicks:** `shouldCloseOnPress={false}` on `TooltipTrigger`.
- The hidden text for screen readers (", exact value 0.0050 USD") and the test ids stay as they are.
- Once price rows open on Enter (019), pressing Enter on a rounded price must still open its row.
- **Docs:** the style guide drops the `role="button"` caveat (4.6) and the open item (section 6, item 1), and records the new rule.
- Tried on the running app before writing this spec: with the role removed, the arrow keys, the focus ring and the tooltip still work, and axe finds 0 violations. What NVDA says without the role has **not** been checked; that is U6.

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
App: http://localhost:5173/price-books/5 · API docs: http://localhost:8000/docs · SQL, from `backend/`: `uv run python -m sqlite3 cpq.db "<query>"`.

### API
The slice changes no endpoint, so the API level only checks that the exact values the screen shows are unchanged. AC1–AC3 and AC5 are visible only in the UI.

| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC4 | `GET /api/price-books/5/prices` | 200 | `total` 5; `list_price` in this order: `0.0050`, `0.0049`, `1234.5000`, `99999999999999.9999`, `0.0000` |
| A2 | AC4 (error case) | `GET /api/price-books/99/prices` | 404 | `{"detail":"Price book 99 not found"}` (unchanged) |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC4 | U5 | `SELECT COUNT(*), SUM(updated_at = created_at) FROM price_book_entries WHERE price_book_id = 5;` | `(5, 5)`: using the screen changes nothing |

### UI
| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC1 | Open `http://localhost:5173/price-books/5`. In DevTools › Elements select the `0.01` value (the element with `data-testid="precision-trigger"`) and open the Accessibility tab | The element has no `role` attribute and the computed role isn't "button"; its text is "0.01, exact value 0.0050 USD" |
| U2 | AC2, AC4 | Close DevTools. Press Tab until the focus is in the table, then Right Arrow three times. Press Enter, then Space, then `a` | The focus ring is on `0.01` and "0.0050 USD exact" shows; it stays visible after each key; the page doesn't change |
| U3 | AC2, AC4 | Press Escape. Press Down Arrow three times, then once more, then Tab | Escape closes the exact value. Then "0.0049 USD exact", "1,234.5000 JPY exact" and "99,999,999,999,999.9999 USD exact" show in turn. On `0.00 GBP` nothing shows. Tab leaves the table |
| U4 | AC3, AC4 | Move the mouse over `1,235`, click it, then move the mouse away | "1,234.5000 JPY exact" shows on hover, stays after the click, and closes when the mouse leaves |
| U5 | AC5 | Run the **axe DevTools** extension on `/price-books/1` and `/price-books/5`, in dark and light, once with an exact value showing. Look at the console | 0 violations; no warning that mentions `Focusable` or an ARIA role |
| U6 | AC1, AC2 | With NVDA and Chrome, open `/price-books/5`, Tab into the table and arrow to `0.01`. Press Enter and Space | NVDA reads "0.01, exact value 0.0050 USD" and doesn't say "button", "link" or "clickable". Enter and Space do nothing |

For automated tests: the tooltip library ignores a hover when it is the first mouse event on the page. Move the mouse somewhere else first.

## Definition of Done
- [ ] UI implemented, matching the ACs (no backend change, no migration); style guide updated
- [ ] Vitest (incl. `vitest-axe`) covers AC1–AC5; all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved, including one NVDA run (U6), which can't be automated

## Out of scope
- **Hearing the exact value twice.** While the tooltip is open, a screen reader may read it again as a description ("0.0050 USD exact"). It isn't part of the bug; CPQ-379 already records whether it happens.
- Making a rounded price open anything on Enter or Space (decision 1).

## Decisions (by the human)
Approved with the spec on 2026-12-26:
1. **A rounded price is not announced as something to activate.** The ticket's other option, Enter and Space opening the exact value, isn't needed: it already opens on focus.
2. **Enter, Space, other keys and clicks no longer hide the exact value** (AC2, AC3). It has the same cause as the bug.

## Open questions
None.
