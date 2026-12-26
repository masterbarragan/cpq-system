---
id: 025
type: story
epic: Product catalog
title: Ask before a row click discards unsaved changes to a product
status: committed
approved_on: 2026-12-26
jira: PLAY-87
jira_epic: PLAY-51
depends_on: [005, 006, 008, 024]
---

## User story
As a **catalog manager**, I want the app to ask me before a click on another product row throws away the changes I am making to a product, so that a stray click doesn't cost me my work.

Origin: enhancement request PLAY-87. Slice 024 added this question for a **new** product; this slice adds it for **editing** one.

## Acceptance criteria
"Unsaved changes" means the Edit product panel has something to save: SKU, Name (compared trimmed) or Category differs from the stored product. It is the same rule that enables "Save" (005 AC12).

- **AC1 (ask first):** Given `/catalog/5/edit` with unsaved changes, When I click another product row or press Enter on it, Then a modal dialog opens (`role="alertdialog"`) titled "Discard your changes to SRV-R740-01?" with the text "What you changed has not been saved and will be lost." and two buttons, "Keep editing" (focused when the dialog opens) and "Discard". The title always quotes the **stored** SKU, even when I changed the SKU field. The URL stays `/catalog/5/edit` and the panel stays open behind the dialog.
- **AC2 (keep editing):** When I press "Keep editing" or Escape in the dialog, Then the dialog closes, the panel still shows the same product with every change as I left it, and focus returns to the row I clicked. Clicking outside the dialog does nothing.
- **AC3 (discard):** When I press "Discard", Then the dialog closes and "Edit product" opens for the row I clicked, with that product's stored values. The first product keeps its stored values and gets no History entry. The search, sort and status filter in the URL are kept.
- **AC4 (nothing to lose, no question):** Given the panel has no unsaved changes (just opened, changes typed back to the stored values, just saved, only spaces added around the name, or the product was not found or could not be loaded), When I click another row, Then that product opens at once with no dialog.
- **AC5 (the same row):** When I click the row of the product I am already editing, Then nothing happens, with or without unsaved changes: no dialog, and my changes stay (as today).
- **AC6 (while saving):** Given a "Save", "Deactivate" or "Reactivate" request is still running, When I click another row, Then nothing happens: no dialog, and the panel stays until the request finishes, the same as Cancel and Escape do today.
- **AC7 (nothing is written):** The dialog, "Keep editing" and "Discard" send no request other than `GET`.

## Data model changes
None.

## API contract
None. No endpoint is added or changed. "Discard" loads the clicked product with the existing `GET /api/products/{id}` (005).

## UI
```
          ┌──────────────────────────────────────────────┐
 (scrim)  │ Discard your changes to SRV-R740-01?         │
          │ What you changed has not been saved and will │
          │ be lost.                                     │
          │                    [Keep editing] [Discard]  │
          └──────────────────────────────────────────────┘
```
- Reuses the dialog and the row-click check from 024 (style guide 4.13), with the same test ids and no new tokens.
- The "Deactivate" confirmation (006) is unchanged. The two dialogs are never open at the same time.
- **Behaviour change (AC6):** today a row click during a save switches the panel at once, and the save still goes through in the background. After this slice the click is ignored until the save finishes.
- **Side observation in PLAY-87** (the URL already names the new product while the form still shows the old draft, with Save enabled): the form saves to the product it was opened for, not to the id in the URL, so by reading the code a save in that moment can't write one product's changes onto another. The build adds an automated test for this.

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
App: http://localhost:5173/catalog · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. Run the UI steps in order. Run A1, A2, S1 and S2 right after U5, because U7 and U8 save changes.

### API
The slice adds no endpoint, so the API level only checks that nothing was written. AC1, AC2, AC4, AC5 and AC6 are visible only in the UI.

| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC3, AC7 | After U1–U5: `GET /api/products/5` | 200 | `sku` `SRV-R740-01`, `name` `Rack Server R740, 2x Xeon Silver, 128 GB`, `category` `{"id": 1, "name": "Hardware"}`, `updated_at` equal to `created_at` |
| A2 | AC3, AC7 | `GET /api/products/5/changes` | 200 | `{"items": [], "total": 0}` |
| A3 | AC3 (error case) | `GET /api/products/999` | 404 | `{"detail":"Product 999 not found"}` (unchanged) |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC3, AC7 | U5 | `SELECT sku, name, category_id, updated_at = created_at FROM products WHERE id IN (2, 5) ORDER BY id;` | `LIC-VPN-100\|VPN Gateway License, 100 seats\|2\|1` and `SRV-R740-01\|Rack Server R740, 2x Xeon Silver, 128 GB\|1\|1` |
| S2 | AC3, AC7 | U5 | `SELECT COUNT(*) FROM product_changes;` | `0` |
| S3 | AC4, AC6 | U8 | `SELECT product_id, field, new_value FROM product_changes ORDER BY id;` | exactly two rows: `6\|name\|NAS Appliance 24 TB, 4-bay, saved` and `7\|name\|Premium Support, 1 year, 24x7, slow` |

### UI
| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC1, AC7 | Open `http://localhost:5173/catalog/5/edit` with DevTools › Network open. Change SKU to `srv-r740-99` and Name to `Unsaved edit`, then click the `LIC-VPN-100` row | Dialog "Discard your changes to SRV-R740-01?" (the stored SKU) with "What you changed has not been saved and will be lost."; "Keep editing" has focus; URL still `/catalog/5/edit`; no request other than `GET` |
| U2 | AC2 | Click outside the dialog, then click "Keep editing". Click the row again and press Escape | Clicking outside does nothing; both other ways close the dialog; SKU `SRV-R740-99` and Name `Unsaved edit` are still there; focus is on the `LIC-VPN-100` row |
| U3 | AC5 | Click the `SRV-R740-01` row (the one being edited) | No dialog; the changes stay |
| U4 | AC3 | Click the `LIC-VPN-100` row, then "Discard". Then click the `SRV-R740-01` row | "Edit product" shows `LIC-VPN-100`, URL `/catalog/2/edit`; then `SRV-R740-01` opens at once with its original SKU and name, and History reads "No changes yet" |
| U5 | AC1, AC3 | Open `http://localhost:5173/catalog/5/edit?q=srv` and change only Category to "Software". Using only the keyboard, move to the `SRV-EDGE-02` row and press Enter; in the dialog press Tab, then Enter | The dialog opens; Tab goes to "Discard"; "Edit product" opens for `SRV-EDGE-02`; the URL is `/catalog/4/edit?q=srv` |
| U6 | AC4 | Open `/catalog/5/edit` and click the `LIC-VPN-100` row. Then type ` X` at the end of Name, delete it again, and click the `SRV-R740-01` row. Then add one space at the end of Name and click the `LIC-VPN-100` row. Then open `/catalog/999/edit` and click a row | The clicked product opens at once every time, no dialog |
| U7 | AC4 | Open `/catalog/6/edit`, change Name to `NAS Appliance 24 TB, 4-bay, saved` and click "Save"; after the banner "Product STO-NAS-24T updated", click another row | The clicked product opens at once, no dialog |
| U8 | AC6 | DevTools › Network › throttle to "3G". Open `/catalog/7/edit`, change Name to `Premium Support, 1 year, 24x7, slow`, click "Save" and click another row straight away | No dialog and the panel stays; then the banner "Product SUP-PRM-1Y updated"; exactly one `PATCH`. Turn throttling off |
| U9 | AC6 | Throttle to "3G" again. On `/catalog/10/edit` click "Reactivate" and click another row straight away | No dialog and the panel stays; then the banner "Product UPS-3KVA-RM reactivated". Turn throttling off |
| U10 | AC1 | DevTools › Network › "Offline". On an open Edit product panel change Name and click "Save"; after the red banner click another row, then "Keep editing". Turn Offline off | The dialog opens after the failed save; the change is still there |
| U11 | AC1 | With the dialog open, run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | 0 violations, in dark and light |
| U12 | AC1 | Open `/catalog`, click the `SRV-R740-01` row, change Name to `Back test`, click the `LIC-VPN-100` row, then press the browser's Back button with the dialog open. Click the `SRV-R740-01` row again | Back closes the dialog and the panel (URL `/catalog`); the panel opens again with the stored name, with no dialog |

Afterwards run `uv run python -m app.seed --reset`.

## Definition of Done
- [ ] UI implemented, matching the ACs (no backend change, no migration)
- [ ] Vitest (incl. `vitest-axe` with the dialog open) covers every AC; pytest and Vitest all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Other ways to leave the panel with unsaved changes: "+ New product", Cancel, Escape, the browser's Back button, the top navigation, reload or closing the tab ("+ New product": Decision 1).
- The Categories screen (slice 026).
- Saving drafts, or restoring one after it was discarded.

## Decisions (by the human)
1. **"+ New product" does not ask.** It still replaces the panel without a question; only row clicks ask.
2. **Row clicks are ignored while a save or status change is running**, as in 024. (AC6.)

## Open questions
None.
