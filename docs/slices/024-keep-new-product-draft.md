---
id: 024
type: story
epic: Product catalog
title: Ask before a row click discards an unsaved new product
status: committed
approved_on: 2026-12-21
jira: PLAY-86
jira_epic: PLAY-51
depends_on: [004, 005, 006]
---

## User story
As a **catalog manager**, I want the app to ask me before a click on a product row throws away the new product I am typing, so that a stray click doesn't cost me my work.

Origin: enhancement request PLAY-86. Today the row click replaces the New product panel with Edit product, and the typed values are gone without a question.

## Acceptance criteria
"Unsaved input" means at least one field of the New product panel differs from how the panel opens: SKU or Name is not empty (spaces count), Category is not the default ("Hardware"), or Active is off.

- **AC1 (ask first):** Given `/catalog/new` with unsaved input, When I click a product row or press Enter on it, Then a modal dialog opens (`role="alertdialog"`) titled "Discard the new product?" with the text "What you typed has not been saved and will be lost." and two buttons, "Keep editing" (focused when the dialog opens) and "Discard". The URL stays `/catalog/new` and the panel stays open behind the dialog.
- **AC2 (keep editing):** When I press "Keep editing" or Escape in the dialog, Then the dialog closes, the New product panel is still open with every value as I left it (SKU, Name, Category, Active), and focus returns to the row I clicked. Clicking outside the dialog does nothing.
- **AC3 (discard):** When I press "Discard", Then the dialog closes and "Edit product" opens for the row I clicked, with that product's stored values. No product is created. The search, sort and status filter in the URL are kept.
- **AC4 (nothing to lose, no question):** Given the New product panel has no unsaved input (just opened, typed values cleared again, or the form was reset after a successful save), When I click a row, Then "Edit product" opens at once with no dialog.
- **AC5 (while saving):** Given I pressed "Save" and the request is still running, When I click a row, Then nothing happens: no dialog, and the panel stays until the save finishes, the same as Cancel and Escape do today (004).
- **AC6 (nothing is written):** The dialog, "Keep editing" and "Discard" send no request other than `GET`.

## Data model changes
None.

## API contract
None. No endpoint is added or changed. "Discard" loads the clicked product with the existing `GET /api/products/{id}` (005).

## UI
```
          ┌──────────────────────────────────────────────┐
 (scrim)  │ Discard the new product?                     │
          │ What you typed has not been saved and will   │
          │ be lost.                                     │
          │                    [Keep editing] [Discard]  │
          └──────────────────────────────────────────────┘
```
- Reuses `components/ConfirmDialog.tsx` (style guide 4.13) and its test ids. It gains an optional label for the safe button; the default stays "Cancel", so the Deactivate dialogs don't change. Style guide 4.13 is updated with this use.
- No new tokens.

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
App: http://localhost:5173/catalog · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. Run the UI steps in order, then the API and SQL steps.

### API
The slice adds no endpoint, so the API level only checks that nothing was created. AC1, AC2, AC4 and AC5 are visible only in the UI.

| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC3, AC6 | After U1–U5: `GET /api/products?q=TST-DRAFT` | 200 | `total` 0, `items` empty |
| A2 | AC3 | `GET /api/products/5` | 200 | `sku` `SRV-R740-01`, `name` `Rack Server R740, 2x Xeon Silver, 128 GB`: the same values the Edit panel shows in U3 |
| A3 | AC3 (error case) | `GET /api/products/999` | 404 | `{"detail":"Product 999 not found"}` (unchanged) |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC3, AC6 | U5 | `SELECT COUNT(*) FROM products;` | `10` |
| S2 | AC2, AC3, AC6 | U5 | `SELECT COUNT(*) FROM products WHERE sku LIKE 'TST-DRAFT%';` | `0` |
| S3 | AC4, AC5 | U8 | `SELECT sku FROM products WHERE sku LIKE 'TST-%' ORDER BY sku;` | `TST-SAVED-01`, `TST-SLOW-01` (each saved once) |

### UI
| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC1, AC6 | Open `http://localhost:5173/catalog/new` with DevTools › Network open. Type SKU `tst-draft-01` and Name `Draft server`, then click the `SRV-R740-01` row | Dialog "Discard the new product?" with "What you typed has not been saved and will be lost."; "Keep editing" has focus; URL still `/catalog/new`; the New product panel is visible behind the dimmed page; no request other than `GET` |
| U2 | AC2 | Click outside the dialog, then click "Keep editing". Click the row again and press Escape | Clicking outside does nothing; both other ways close the dialog; SKU `TST-DRAFT-01` and Name `Draft server` are still there; focus is on the `SRV-R740-01` row |
| U3 | AC3 | Click the `SRV-R740-01` row, then "Discard" | URL `/catalog/5/edit`; "Edit product" shows `SRV-R740-01` and `Rack Server R740, 2x Xeon Silver, 128 GB`; the count is still "10 products" |
| U4 | AC1, AC3 | Open `http://localhost:5173/catalog/new?q=srv`, type SKU `TST-DRAFT-02`. Using only the keyboard, move to the `SRV-EDGE-02` row and press Enter; in the dialog press Tab, then Enter | The same dialog opens; Tab goes to "Discard"; "Edit product" opens for `SRV-EDGE-02`; the URL is `/catalog/4/edit?q=srv` and the search still says `srv` |
| U5 | AC1, AC2 | Open `/catalog/new`, change only Category to "Software" and click a row, then "Keep editing". Set Category back to "Hardware", switch Active off, click a row, then "Keep editing" | The dialog opens both times; the changed Category, then the switched-off Active, are kept |
| U6 | AC4 | Open `/catalog/new` and click the `SRV-R740-01` row. Then open `/catalog/new` again, type `ABC` in SKU, clear it, and click the row | "Edit product" opens at once both times, no dialog |
| U7 | AC4 | Open `/catalog/new`, save SKU `TST-SAVED-01`, Name `Saved server`; after the banner "Product TST-SAVED-01 created", click a row | "Edit product" opens at once, no dialog |
| U8 | AC5 | DevTools › Network › throttle to "3G". Open `/catalog/new`, enter SKU `TST-SLOW-01`, Name `Slow server`, click "Save" and click a row straight away | No dialog and the panel stays; then the banner "Product TST-SLOW-01 created"; exactly one `POST`. Turn throttling off |
| U9 | AC1 | With the dialog open, run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | 0 violations, in dark and light |
| U10 | AC1 | DevTools › Network › "Offline". On `/catalog/new` enter SKU `TST-FAIL-01`, Name `Failing server`, click "Save"; after the red banner click a row, then "Keep editing". Turn Offline off | The dialog opens after the failed save; the typed values are still there |
| U11 | AC1 | Open `/catalog`, click "+ New product", type SKU `TST-BACK-01`, click a row, then press the browser's Back button with the dialog open. Click "+ New product" again | Back closes the dialog and the panel (URL `/catalog`); the new panel opens empty, with no dialog |

Afterwards run `uv run python -m app.seed --reset` to remove the `TST-` products.

## Definition of Done
- [ ] UI implemented, matching the ACs (no backend change, no migration)
- [ ] Vitest (incl. `vitest-axe` with the dialog open) covers every AC; pytest and Vitest all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Other ways to leave the New product panel with unsaved input: Cancel, Escape, the browser's Back button, the top navigation, reload or closing the tab. They work as before.
- Unsaved changes in the Edit product panel (005 left this warning out on purpose).
- The Categories screen, where a row click discards an unsaved New category in the same way (Decision 1).
- Saving drafts, or restoring one after it was discarded.

## Decisions (by the human)
1. **Products only.** The New category panel keeps its current behaviour.
2. **Ask first** with a dialog, instead of silently keeping the draft. (AC1.)

## Open questions
None.
