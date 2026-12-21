---
id: 026
type: story
epic: Product catalog
title: Ask before a row click discards unsaved category input
status: spec-approved
jira: PLAY-103
jira_epic: PLAY-51
depends_on: [007, 024]
---

## User story
As a **catalog manager**, I want the app to ask me before a click on a category row throws away the category I am creating or renaming, so that a stray click doesn't cost me my work.

Origin: enhancement request PLAY-103. Slices 024 and 025 do the same for products.

## Acceptance criteria
"Unsaved input" means:
- **New category:** Name is not empty (spaces count).
- **Edit category:** Name, compared trimmed, differs from the stored name. It is the same rule that enables "Save" (007 AC11).

- **AC1 (ask first, new):** Given `/catalog/categories/new` with unsaved input, When I click a category row or press Enter on it, Then a modal dialog opens (`role="alertdialog"`) titled "Discard the new category?" with the text "What you typed has not been saved and will be lost." and two buttons, "Keep editing" (focused when the dialog opens) and "Discard". The URL and the panel stay as they are behind the dialog.
- **AC2 (ask first, edit):** Given `/catalog/categories/1/edit` with unsaved input, When I click another category row or press Enter on it, Then the same dialog opens, titled "Discard your changes to Hardware?" (the **stored** name) with the text "What you changed has not been saved and will be lost."
- **AC3 (keep editing):** When I press "Keep editing" or Escape in the dialog, Then the dialog closes, the panel and the typed name are as I left them, and focus returns to the row I clicked. Clicking outside the dialog does nothing.
- **AC4 (discard):** When I press "Discard", Then the dialog closes and "Edit category" opens for the row I clicked, with its stored name. No category is created or renamed.
- **AC5 (nothing to lose, no question):** Given the panel has no unsaved input (just opened, typed text removed again, just saved, only spaces added around a stored name, or the category was not found or could not be loaded), When I click another row, Then that category opens at once with no dialog.
- **AC6 (the same row):** When I click the row of the category I am already editing, Then there is no dialog, the typed name stays and Name gets the focus (as today).
- **AC7 (while saving):** Given a "Save", "Deactivate" or "Reactivate" request is still running, When I click another row, Then nothing happens: no dialog, and the panel stays until the request finishes, the same as Cancel and Escape do today.
- **AC8 (nothing is written):** The dialog, "Keep editing" and "Discard" send no request other than `GET`.

## Data model changes
None.

## API contract
None. No endpoint is added or changed. "Discard" loads the clicked category with the existing `GET /api/categories/{id}` (007).

## UI
```
          ┌──────────────────────────────────────────────┐
 (scrim)  │ Discard your changes to Hardware?            │
          │ What you changed has not been saved and will │
          │ be lost.                                     │
          │                    [Keep editing] [Discard]  │
          └──────────────────────────────────────────────┘
```
- Reuses the dialog and the row-click check from 024 (style guide 4.13), with the same test ids and no new tokens. A 60-character category name wraps inside the 400 px dialog.
- **Behaviour change (AC7):** today a row click during a save switches the panel at once, and the save still goes through in the background. After this slice the click is ignored until the save finishes. The Vitest test "a late reply for the previous category does not land on the new one" switches rows during a save, so the build changes it to leave with the browser's Back button instead; what it protects stays tested.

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
App: http://localhost:5173/catalog/categories · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. Run the UI steps in order. Run A1, A2, S1 and S2 right after U6, because U8 and U9 save changes.

### API
The slice adds no endpoint, so the API level only checks that nothing was written. AC1, AC2, AC3, AC5, AC6 and AC7 are visible only in the UI.

| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC4, AC8 | After U1–U6: `GET /api/categories` | 200 | `total` 7: `Accessories, Hardware, Networking, Power, Services, Software, Storage` |
| A2 | AC4, AC8 | `GET /api/categories/1` | 200 | `name` `Hardware`, `updated_at` equal to `created_at` |
| A3 | AC4 (error case) | `GET /api/categories/99` | 404 | `{"detail":"Category 99 not found"}` (unchanged) |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC4, AC8 | U6 | `SELECT COUNT(*) FROM categories;` | `7` |
| S2 | AC4, AC8 | U6 | `SELECT name, updated_at = created_at FROM categories WHERE id IN (1, 3) ORDER BY id;` | `Hardware\|1` and `Networking\|1` |
| S3 | AC5, AC7 | U9 | `SELECT id, name FROM categories WHERE id = 7 OR id > 7 ORDER BY id;` | `7\|Power slow` and one new row named `Cabling` |

### UI
| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC1, AC8 | Open `http://localhost:5173/catalog/categories/new` with DevTools › Network open. Type `Draft category` in Name and click the `Hardware` row | Dialog "Discard the new category?" with "What you typed has not been saved and will be lost."; "Keep editing" has focus; URL still `/catalog/categories/new`; no request other than `GET` |
| U2 | AC3 | Click outside the dialog, then click "Keep editing". Click the row again and press Escape | Clicking outside does nothing; both other ways close the dialog; Name is still `Draft category`; focus is on the `Hardware` row |
| U3 | AC4 | Click the `Hardware` row, then "Discard" | URL `/catalog/categories/1/edit`; "Edit category" shows `Hardware`; the count is still "7 categories" |
| U4 | AC2, AC3 | Change Name to `Hardware draft` and click the `Networking` row; then "Keep editing" | Dialog "Discard your changes to Hardware?" with "What you changed has not been saved and will be lost."; afterwards Name is still `Hardware draft` |
| U5 | AC6 | Click the `Hardware` row (the one being edited) | No dialog; Name keeps `Hardware draft` and has the focus |
| U6 | AC2, AC4 | Using only the keyboard, move to the `Networking` row and press Enter; in the dialog press Tab, then Enter. Then click the `Hardware` row | The dialog opens; Tab goes to "Discard"; "Edit category" opens for `Networking`; then `Hardware` opens at once with its original name |
| U7 | AC5 | On `/catalog/categories/new` click a row. Open `/new` again, type `abc`, delete it and click a row. On an Edit category panel add one space at the end of Name and click another row. Open `/catalog/categories/99/edit` and click a row | The clicked category opens at once every time, no dialog |
| U8 | AC5 | Open `/catalog/categories/new`, save `Cabling`; after the banner "Category Cabling created", click a row | "Edit category" opens at once, no dialog |
| U9 | AC7 | DevTools › Network › throttle to "3G". Open `/catalog/categories/7/edit`, change Name to `Power slow`, click "Save" and click another row straight away. When it has finished, click "Deactivate" and another row straight away, then "Reactivate" | No dialog and the panel stays both times; banners "Category Power slow updated", then "Category Power slow deactivated"; exactly one `PATCH`. Turn throttling off |
| U10 | AC1, AC2 | DevTools › Network › "Offline". On an open Edit category panel change Name and click "Save"; after the red banner click another row, then "Keep editing". Turn Offline off | The dialog opens after the failed save; the typed name is still there |
| U11 | AC1, AC2 | With the dialog open, run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | 0 violations, in dark and light |

Afterwards run `uv run python -m app.seed --reset`.

## Definition of Done
- [ ] UI implemented, matching the ACs (no backend change, no migration)
- [ ] Vitest (incl. `vitest-axe` with the dialog open) covers every AC; pytest and Vitest all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Other ways to leave the panel with unsaved input: "+ New category", Cancel, Escape, the browser's Back button, the "Products" link, the top navigation, reload or closing the tab ("+ New category": Decision 1).
- A confirmation before deactivating a category (007 decided against it).
- Saving drafts, or restoring one after it was discarded.

## Decisions (by the human)
1. **"+ New category" does not ask.** It still replaces the panel without a question; only row clicks ask.
2. **Row clicks are ignored while a save or status change is running**, as in 024 and 025. (AC7.)

## Open questions
None.
