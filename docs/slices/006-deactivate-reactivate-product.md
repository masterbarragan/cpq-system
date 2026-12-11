---
id: 006
type: story
epic: Product catalog
title: Deactivate and reactivate a product (soft delete)
status: committed
approved_on: 2026-12-11
jira: PLAY-57
jira_epic: PLAY-51
depends_on: [001, 002, 005]
---

## User story
As a **catalog manager**, I want to deactivate a product we no longer sell (after confirming it), and reactivate it if needed, so that it stops being offered while its history stays intact for past and future quotes.

## Acceptance criteria
- **AC1 (deactivate):** Given `SRV-R740-01` (id 5) is active, When I call `POST /api/products/5/deactivate`, Then I get `200` with `is_active: false` and `deactivated_at` set to now (UTC); `updated_at` changes; the row still exists with the same `id`, `sku`, `name` and category.
- **AC2 (reactivate):** Given `UPS-3KVA-RM` (id 10) is inactive, When I call `POST /api/products/10/reactivate`, Then I get `200` with `is_active: true` and `deactivated_at: null`.
- **AC3 (wrong state):** Deactivating an already inactive product (`POST /api/products/4/deactivate`) → `409 {"detail": "Product SRV-EDGE-02 is already inactive"}`; reactivating an active one (`POST /api/products/1/reactivate`) → `409 {"detail": "Product CAB-CAT6A-50 is already active"}`. Nothing changes.
- **AC4 (unknown product):** `POST /api/products/999/deactivate` and `/reactivate` → `404 {"detail": "Product 999 not found"}`.
- **AC5 (never hard delete):** `DELETE /api/products/5` → `405 Method Not Allowed`; the row is still in the DB. No endpoint in the app removes product rows.
- **AC6 (list keeps inactive products):** After AC1, `GET /api/products` still returns 10 products; `GET /api/products?status=inactive` returns 3 (`SRV-EDGE-02, SRV-R740-01, UPS-3KVA-RM`); in the UI the row shows the "Inactive" badge. (The status filter comes from 003; if 003 is not merged, check the badge only.)
- **AC7 (UI: confirmation before deactivating):** Given the edit panel of an active product (`/catalog/5/edit`), When I press "Deactivate", Then a modal confirmation dialog opens (`role="alertdialog"`) titled "Deactivate SRV-R740-01?" with the text "It will no longer be offered. You can reactivate it at any time." and two buttons, "Cancel" (focused when the dialog opens) and "Deactivate"; focus stays inside the dialog until it closes. No request has been sent yet.
- **AC8 (UI: cancel does nothing):** When I press "Cancel" or Escape in the dialog, Then the dialog closes, no request is sent, the product stays "Active" (panel and table) and focus returns to the "Deactivate" button.
- **AC9 (UI: confirm deactivates):** When I press "Deactivate" in the dialog, Then the dialog closes, the product is deactivated, the banner reads "Product SRV-R740-01 deactivated", the panel status badge and the table badge show "Inactive", and the panel button changes to "Reactivate" and has keyboard focus.
- **AC10 (UI reactivate, no confirmation):** Given the edit panel of an inactive product (`/catalog/10/edit`), When I press "Reactivate", Then it is reactivated immediately (no dialog), the banner reads "Product UPS-3KVA-RM reactivated", badges show "Active", and the button changes to "Deactivate".
- **AC11 (409 in the UI):** Given the edit panel of `NET-SW48-POE` (id 3) is open showing "Active", and the product is deactivated elsewhere (via the API), When I press "Deactivate" and confirm in the dialog, Then the error banner reads "Product NET-SW48-POE is already inactive" and the panel refreshes to the current state ("Inactive", button "Reactivate").
- **AC12 (buttons only in the edit panel):** "Deactivate" / "Reactivate" exist only in the edit panel footer; the table rows have no status action and there is no delete control anywhere.

## Data model changes
None (uses `is_active` and `deactivated_at` from 002). Deactivate sets `is_active = false`, `deactivated_at = now`, `updated_at = now`. Reactivate sets `is_active = true`, `deactivated_at = NULL`, `updated_at = now`.

**`deactivated_at` vs history:** `deactivated_at` describes the **current state only** ("inactive since"); it is cleared on reactivation. The full history of every deactivation and reactivation (old/new value, timestamp) is recorded by the product change log, slice 008, which logs each `is_active` change. Until 008 is built, the date of a previous deactivation is lost on reactivation; this is accepted.

## API contract

`POST /api/products/{id}/deactivate` (no body) → `200`
```json
{
  "id": 5,
  "sku": "SRV-R740-01",
  "name": "Rack Server R740, 2x Xeon Silver, 128 GB",
  "category": { "id": 1, "name": "Hardware" },
  "is_active": false,
  "created_at": "2026-11-23T09:00:00Z",
  "updated_at": "2026-11-23T12:30:00Z",
  "deactivated_at": "2026-11-23T12:30:00Z"
}
```
`POST /api/products/{id}/reactivate` (no body) → `200`, same shape with `"is_active": true, "deactivated_at": null`.

| Case | Status | Body |
|---|---|---|
| already in target state | 409 | `{"detail": "Product SRV-EDGE-02 is already inactive"}` / `"… is already active"` |
| unknown id | 404 | `{"detail": "Product 999 not found"}` |
| `DELETE /api/products/{id}` | 405 | `{"detail": "Method Not Allowed"}` |

The confirmation is UI-only; the API does not require a confirmation flag.

## UI

Edit panel footer (from 005) gets a status action on the left:
```
| Edit product                  |
| SKU *    [SRV-R740-01]        |
| Name *   [Rack Server…]       |
| Category*[Hardware ▾]         |
| Status   (Active)             |
| [Deactivate]  [Cancel] [Save] |

          ┌──────────────────────────────────────────────┐
 (scrim)  │ Deactivate SRV-R740-01?                      │
          │ It will no longer be offered. You can        │
          │ reactivate it at any time.                   │
          │                       [Cancel] [Deactivate]  │
          └──────────────────────────────────────────────┘
```
- "Deactivate" / "Reactivate": secondary button (style guide §4.5, size `field`), `data-testid="deactivate"` / `"reactivate"`. Not styled as destructive (it is reversible; destructive actions are not in the MVP).
- **Confirmation dialog:** RAC `ModalOverlay` + `Modal` + `Dialog` with `role="alertdialog"`, `aria-labelledby` its H2, `aria-describedby` the sentence; `data-testid="confirm-dialog"`. Buttons: "Cancel" secondary (`confirm-cancel`, `autoFocus`), "Deactivate" primary (`confirm-ok`). Escape = Cancel; clicking the scrim does nothing (`isDismissable={false}`); focus is trapped and restored by RAC. Panel look from §4.1 (`surface`, `radius.panel`, `panelShadow`). The scrim needs a new `overlay` token per theme (style guide §6 item 8 lists it as not designed): frontend-dev adds the token pair with a verified contrast note and documents a "Confirmation dialog" pattern in the style guide (tokens only).
- Disabled while its request is pending. Success banner `role="status"` (`saved-banner`); 409/404 in the error banner (`error-banner`, `role="alert"`).
- Unsaved edits to SKU/name/category are kept in the form when the status changes (the status action does not save them).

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
App: http://localhost:5173/catalog · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. Re-seed with `--reset` between the API block and the UI block.

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `POST /api/products/5/deactivate` | 200 | `is_active` false, `deactivated_at` not null (= `updated_at`), `sku` `SRV-R740-01`, `name` unchanged |
| A2 | AC6 | `GET /api/products` | 200 | `total` 10; `SRV-R740-01` present with `is_active` false |
| A3 | AC6 | `GET /api/products?status=inactive` | 200 | `total` 3: `SRV-EDGE-02, SRV-R740-01, UPS-3KVA-RM` |
| A4 | AC3 | `POST /api/products/5/deactivate` again | 409 | `{"detail":"Product SRV-R740-01 is already inactive"}` |
| A5 | AC3 | `POST /api/products/4/deactivate` | 409 | `{"detail":"Product SRV-EDGE-02 is already inactive"}` |
| A6 | AC3 | `POST /api/products/1/reactivate` | 409 | `{"detail":"Product CAB-CAT6A-50 is already active"}` |
| A7 | AC2 | `POST /api/products/10/reactivate` | 200 | `is_active` true, `deactivated_at` null |
| A8 | AC4 | `POST /api/products/999/deactivate` | 404 | `{"detail":"Product 999 not found"}` |
| A9 | AC4 | `POST /api/products/999/reactivate` | 404 | `{"detail":"Product 999 not found"}` |
| A10 | AC5 | `DELETE /api/products/5` (curl `-X DELETE`; not listed in Swagger) | 405 | `{"detail":"Method Not Allowed"}` |
| A11 | AC1, AC2 | `POST /api/products/5/reactivate`, then `GET /api/products/5` | 200 | `is_active` true, `deactivated_at` null (round trip) |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC1 | A1 | `SELECT id, sku, name, category_id, is_active, deactivated_at IS NOT NULL, deactivated_at = updated_at FROM products WHERE id = 5;` | `5|SRV-R740-01|Rack Server R740, 2x Xeon Silver, 128 GB|1|0|1|1` |
| S2 | AC3 | A4–A6 | `SELECT id, is_active, updated_at FROM products WHERE id IN (1, 4, 5) ORDER BY id;` | same `updated_at` values as before A4 (no write); `is_active` `1`, `0`, `0` |
| S3 | AC2 | A7 | `SELECT sku, is_active, deactivated_at FROM products WHERE id = 10;` | `UPS-3KVA-RM|1|` (NULL) |
| S4 | AC4 | A8, A9 | `SELECT COUNT(*) FROM products WHERE id = 999;` | `0` |
| S5 | AC5 | A10 | `SELECT COUNT(*) FROM products WHERE id = 5;` and `SELECT COUNT(*) FROM products;` | `1` and `10` |
| S6 | AC6 | A3 | `SELECT sku FROM products WHERE is_active = 0 ORDER BY sku;` | `SRV-EDGE-02`, `SRV-R740-01`, `UPS-3KVA-RM` |
| S7 | AC1–AC5 | all API steps | `SELECT COUNT(*) FROM products WHERE (is_active = 1 AND deactivated_at IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL);` | `0` (flag and timestamp always consistent) |
| S8 | AC8 | U3 | `SELECT is_active, deactivated_at IS NULL FROM products WHERE sku = 'SRV-R740-01';` | `1|1` (Cancel and Escape wrote nothing) |
| S9 | AC9 | U4 | `SELECT is_active, deactivated_at IS NOT NULL FROM products WHERE sku = 'SRV-R740-01';` | `0|1` |
| S10 | AC10 | U6 | `SELECT is_active, deactivated_at FROM products WHERE sku = 'UPS-3KVA-RM';` | `1|` (NULL) |
| S11 | AC11 | U8 | `SELECT is_active, deactivated_at IS NOT NULL FROM products WHERE sku = 'NET-SW48-POE';` | `0|1` (deactivated once, by the Swagger call; the failed UI confirm wrote nothing) |
| S12 | AC7, AC12 | n/a | N/A: the dialog and button placement are UI-only; S8 proves the dialog alone writes nothing. | |

### UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC7 | Open `http://localhost:5173/catalog/5/edit`, click "Deactivate" | Panel for `SRV-R740-01`; a dialog opens over a dimmed page: title "Deactivate SRV-R740-01?", text "It will no longer be offered. You can reactivate it at any time.", buttons "Cancel" (focused) and "Deactivate"; DevTools: `role="alertdialog"`; Network: no request yet; pressing Tab repeatedly cycles only between the two dialog buttons |
| U2 | AC8 | Click "Cancel" | Dialog closes; status still "Active" in panel and table; focus on the "Deactivate" button; Network: no `deactivate` request |
| U3 | AC8 | Click "Deactivate" again, press Escape; then click "Deactivate" again and click on the dimmed area outside the dialog | Escape closes the dialog with nothing changed; clicking outside does not close it (then press Cancel) |
| U4 | AC9, AC6 | Click "Deactivate", then "Deactivate" in the dialog | Dialog closes; banner "Product SRV-R740-01 deactivated"; panel badge and table row badge "Inactive"; the panel button now reads "Reactivate" and has focus |
| U5 | AC6 | Click "Cancel" (panel), then the "Inactive" status chip | 3 rows: `SRV-EDGE-02`, `SRV-R740-01`, `UPS-3KVA-RM` |
| U6 | AC10 | Open `http://localhost:5173/catalog/10/edit`, click "Reactivate" | No dialog; banner "Product UPS-3KVA-RM reactivated"; badges "Active"; button "Deactivate" |
| U7 | AC7, AC9 | Keyboard only: open `/catalog/1/edit`, Tab to "Deactivate", press Enter; in the dialog press Tab once (to "Deactivate") and Enter | Dialog opens with focus on "Cancel"; after confirming, same result as U4 for `CAB-CAT6A-50`; focus on the (now "Reactivate") button |
| U8 | AC11 | Open `http://localhost:5173/catalog/3/edit` (`NET-SW48-POE`, Active). Without closing it, in Swagger call `POST /api/products/3/deactivate`. Back in the app (no reload) click "Deactivate", then confirm | Error banner "Product NET-SW48-POE is already inactive"; the panel refreshes and shows "Inactive" with a "Reactivate" button |
| U9 | AC12, AC5 | On `/catalog`, look at every row and right-click a row; open any edit panel | No status or delete control in the table; the only status action is the panel's "Deactivate"/"Reactivate"; no "Delete" anywhere |
| U10 | AC7 | Open the screen in the browser and run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | axe 0 violations with the dialog open, in all 4 theme/density combinations |
| U11 | AC9 | Open `http://localhost:5173/catalog/2/edit` (`LIC-VPN-100`), change Name to `VPN Gateway License, 100 seats, draft` without saving, click "Deactivate" and confirm | Banner "Product LIC-VPN-100 deactivated"; Name still shows the unsaved `…, draft` text and "Save" is still enabled; the table row keeps the old name (nothing was saved). Then click "Reactivate" and "Cancel" |

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Hard delete (never), bulk deactivate, scheduled deactivation (end-of-sale dates).
- History of deactivations/reactivations: slice 008 (product change log).
- Row-level status actions in the table (row menu).
- A reason/comment for deactivating.
- Effects on price books and pricing (e.g. "inactive products cannot be priced"): defined in those epics.

## Decisions (by the human)
1. **Confirmation dialog before deactivating** (RAC `Dialog` with `role="alertdialog"`): Cancel (or Escape) does nothing; confirm deactivates. Reactivate needs no confirmation. (AC7–AC10.)
2. **Keep history of deactivations/reactivations:** covered by the product change-log slice 008 (it logs every `is_active` change). This slice keeps `deactivated_at` as the current-state field only, cleared on reactivation. (Data model note above.)
3. **Buttons stay in the edit panel only.** (AC12.)
4. **Accepted default: wrong-state calls return `409`** (explicit) rather than an idempotent `200`. (AC3.)

## Open questions
None.
