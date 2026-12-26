---
id: 020
type: story
epic: Price books
title: Deactivate and reactivate a price (soft delete)
status: committed
approved_on: 2026-12-26
jira: PLAY-98
jira_epic: PLAY-91
depends_on: [001, 002, 014, 015, 017, 019]
---

> **Build order (Price books epic):** 014 (spike) → 015 → 016 → 017 → 018 → 019 → **020** → 021 → 022 → 023. Extends 019's "Edit price" panel with the status action and reuses 006's `ConfirmDialog`.

## User story
As a **pricing manager**, I want to deactivate a price we no longer offer in a price book (after confirming), and reactivate it if needed, so that it stops being used for pricing while it stays on record for past and future quotes.

## Acceptance criteria
- **AC1 (deactivate):** Given price 5 (Standard, `SRV-R740-01`, USD, active), When I `POST /api/price-books/1/prices/5/deactivate`, Then I get `200` with `is_active` false and `deactivated_at` = `updated_at` = now (UTC); `list_price`, product, currency and `created_at` are unchanged; the row still exists.
- **AC2 (reactivate):** Given price 11 (Standard, `SRV-R740-01`, EUR, inactive), `POST /api/price-books/1/prices/11/reactivate` → `200` with `is_active` true and `deactivated_at` null.
- **AC3 (wrong state):** Deactivating an inactive price → `409 {"detail": "Price for SRV-R740-01 in USD is already inactive"}` (after AC1); reactivating an active one (`POST /api/price-books/1/prices/1/reactivate`) → `409 {"detail": "Price for CAB-CAT6A-50 in USD is already active"}`. Nothing changes.
- **AC4 (inactive product can't be reactivated):** Price 4 (`SRV-EDGE-02`, EUR) belongs to an inactive product. Deactivating it works (`200`); reactivating it then → `409 {"detail": "Product SRV-EDGE-02 is inactive"}` (consistent with 018: no new active price for an inactive product).
- **AC5 (not found):** A price id that doesn't exist or belongs to another book → `404 {"detail": "Price 5 not found in price book 2"}`; unknown book → `404 {"detail": "Price book 99 not found"}`.
- **AC6 (never hard delete):** `DELETE /api/price-books/1/prices/5` → `405 Method Not Allowed`; the row is still in the DB. No endpoint removes price rows.
- **AC7 (still listed, still unique):** After AC1, `GET /api/price-books/1/prices` still has 11 prices (`price_count` 11) and price 5 shows `is_active` false; adding the same product and currency again (`POST /api/price-books/1/prices {"product_id": 5, "currency": "USD", "list_price": "1.00"}`) → `409` "SRV-R740-01 already has an inactive price in USD in this price book. Reactivate it instead." (018 AC6).
- **AC8 (UI: confirmation before deactivating):** In the "Edit price" panel of an active price (`/price-books/1/prices/5/edit`), the footer has "Deactivate" on the left. Pressing it opens a modal dialog (`role="alertdialog"`, style guide §4.13) titled "Deactivate the USD price of SRV-R740-01?" with the text "It will no longer be used for pricing from this price book. You can reactivate it at any time." and the buttons "Cancel" (focused) and "Deactivate". No request is sent yet.
- **AC9 (UI: cancel does nothing):** "Cancel" or Escape closes the dialog; no request is sent; the price stays "Active" (panel and table); focus returns to "Deactivate".
- **AC10 (UI: confirm):** "Deactivate" in the dialog deactivates the price: the banner reads "Price for SRV-R740-01 in USD deactivated", the panel and table badges read "Inactive", the button changes to "Reactivate" and has focus.
- **AC11 (UI: reactivate, no confirmation):** In the panel of an inactive price (`/price-books/1/prices/11/edit`), "Reactivate" acts at once (no dialog): banner "Price for SRV-R740-01 in EUR reactivated", badges "Active", button "Deactivate". A `409` (e.g. inactive product, or changed elsewhere) shows its message in the error banner and the panel refreshes to the current state.
- **AC12 (UI: unsaved edits kept):** A typed but unsaved List price stays in the field when the status changes (the status action doesn't save it), as in 006.
- **AC13 (accessibility):** axe 0 violations with the dialog open, in the 4 theme/density combinations; focus is trapped in the dialog and restored afterwards.

## Pricing examples
No pricing step and no amount changes here: deactivating `1250.0000` USD keeps `list_price` `1250.0000` (displayed `1,250.00` USD) with the badge "Inactive". From 023 on, an inactive price is not returned by a price lookup.

## Data model changes
None (columns from 017). Deactivate: `is_active = false`, `deactivated_at = now`, `updated_at = now`. Reactivate: `is_active = true`, `deactivated_at = NULL`, `updated_at = now`. `deactivated_at` is the current state only (no history; see 019 Open question 1). `list_price` is not touched by deactivate/reactivate; the `Money` type (spike 014) guarantees the stored 4-decimal text is unchanged (A12 and S1 assert this). If QA runs the SQL rows on Postgres, `pg_typeof` replaces `typeof` wherever it is used.

## API contract

`POST /api/price-books/{book_id}/prices/{price_id}/deactivate` (no body) → `200` price object with `"is_active": false, "deactivated_at": "2026-12-17T12:30:00Z"`.
`POST /api/price-books/{book_id}/prices/{price_id}/reactivate` (no body) → `200` price object with `"is_active": true, "deactivated_at": null`.

| Case | Status | Body |
|---|---|---|
| already in target state | 409 | `{"detail":"Price for SRV-R740-01 in USD is already inactive"}` / `"Price for CAB-CAT6A-50 in USD is already active"` |
| reactivate, product inactive | 409 | `{"detail":"Product SRV-EDGE-02 is inactive"}` |
| price not in book | 404 | `{"detail":"Price 5 not found in price book 2"}` |
| unknown book | 404 | `{"detail":"Price book 99 not found"}` |
| `DELETE …/prices/{price_id}` | 405 | `{"detail":"Method Not Allowed"}` |

Check order for reactivate: not found (404) → already active (409) → product inactive (409).

## UI
```
| Edit price                              |
| Product   SRV-R740-01 — Rack Server…    |
| Currency  USD — US dollar               |
| List price * [   1250.0000 ] USD        |
| Status    (Active)                      |
| [Deactivate]        [Cancel] [Save]     |

          ┌───────────────────────────────────────────────────┐
 (scrim)  │ Deactivate the USD price of SRV-R740-01?          │
          │ It will no longer be used for pricing from this   │
          │ price book. You can reactivate it at any time.    │
          │                          [Cancel] [Deactivate]    │
          └───────────────────────────────────────────────────┘
```
- Footer layout and test ids as in 006 (`deactivate` / `reactivate` secondary on the left, `form-actions-main` on the right). Dialog = shared `ConfirmDialog` (`confirm-dialog`, `confirm-cancel`, `confirm-ok`). Banners `saved-banner` / `error-banner`.
- No status action in the table rows; no delete control anywhere.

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
App: http://localhost:5173/price-books/1 · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. Run the API block in order; re-seed with `--reset` before the UI block.

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1 | `POST /api/price-books/1/prices/5/deactivate` | 200 | `is_active` false, `deactivated_at` = `updated_at` (not null), `list_price` `"1250.0000"`, `currency` `USD` |
| A2 | AC3 | `POST /api/price-books/1/prices/5/deactivate` again | 409 | `{"detail":"Price for SRV-R740-01 in USD is already inactive"}` |
| A3 | AC3 | `POST /api/price-books/1/prices/1/reactivate` | 409 | `{"detail":"Price for CAB-CAT6A-50 in USD is already active"}` |
| A4 | AC7 | `GET /api/price-books/1/prices` and `GET /api/price-books/1` | 200 / 200 | `total` 11; the SRV-R740-01 USD item has `is_active` false; `price_count` 11 |
| A5 | AC7 | `POST /api/price-books/1/prices` `{"product_id":5,"currency":"USD","list_price":"1.00"}` | 409 | `msg` "SRV-R740-01 already has an inactive price in USD in this price book. Reactivate it instead." |
| A6 | AC2 | `POST /api/price-books/1/prices/11/reactivate` | 200 | `is_active` true, `deactivated_at` null, `currency` `EUR`, `list_price` `"1150.0000"` |
| A7 | AC4 | `POST /api/price-books/1/prices/4/deactivate`, then `POST /api/price-books/1/prices/4/reactivate` | 200, 409 | second: `{"detail":"Product SRV-EDGE-02 is inactive"}` |
| A8 | AC5 | `POST /api/price-books/2/prices/5/deactivate` | 404 | `{"detail":"Price 5 not found in price book 2"}` |
| A9 | AC5 | `POST /api/price-books/1/prices/999/reactivate` | 404 | `{"detail":"Price 999 not found in price book 1"}` |
| A10 | AC5 | `POST /api/price-books/99/prices/5/deactivate` | 404 | `{"detail":"Price book 99 not found"}` |
| A11 | AC6 | `DELETE /api/price-books/1/prices/5` (curl `-X DELETE`; not in Swagger) | 405 | `{"detail":"Method Not Allowed"}` |
| A12 | AC1, AC2 | `POST /api/price-books/1/prices/5/reactivate`, then `GET /api/price-books/1/prices/5` | 200, 200 | `is_active` true, `deactivated_at` null, `list_price` `"1250.0000"` (round trip) |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC1 | A1 | `SELECT id, product_id, currency, list_price, is_active, deactivated_at IS NOT NULL, deactivated_at = updated_at FROM price_book_entries WHERE id = 5;` | `5|5|USD|1250.0000|0|1|1` |
| S2 | AC3 | A2, A3 | `SELECT id, updated_at FROM price_book_entries WHERE id IN (1, 5) ORDER BY id;` (run once before A2 and again after A3) | both runs return the same `updated_at` values (no write) |
| S3 | AC7 | A5 | `SELECT COUNT(*) FROM price_book_entries WHERE price_book_id = 1 AND product_id = 5 AND currency = 'USD';` | `1` (no duplicate) |
| S4 | AC2 | A6 | `SELECT is_active, deactivated_at FROM price_book_entries WHERE id = 11;` | `1|` (NULL) |
| S5 | AC4 | A7 | `SELECT is_active, deactivated_at IS NOT NULL FROM price_book_entries WHERE id = 4;` | `0|1` (deactivated; the 409 reactivation wrote nothing) |
| S6 | AC5, AC6 | A8–A11 | `SELECT COUNT(*) FROM price_book_entries;` and `SELECT COUNT(*) FROM price_book_entries WHERE id = 5;` | `20` and `1` (nothing deleted, nothing created) |
| S7 | AC1–AC7 | all API steps | `SELECT COUNT(*) FROM price_book_entries WHERE (is_active = 1 AND deactivated_at IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL);` | `0` (flag and timestamp consistent) |
| S8 | AC9 | U3 | `SELECT is_active, deactivated_at IS NULL FROM price_book_entries WHERE id = 5;` | `1|1` (Cancel and Escape wrote nothing) |
| S9 | AC10 | U4 | `SELECT is_active, deactivated_at IS NOT NULL, list_price FROM price_book_entries WHERE id = 5;` | `0|1|1250.0000` |
| S10 | AC11 | U5 | `SELECT is_active, deactivated_at FROM price_book_entries WHERE id = 11;` | `1|` (NULL) |
| S11 | AC11 | U7 | `SELECT is_active FROM price_book_entries WHERE id = 4;` | `0` |
| S12 | AC12 | U8 | `SELECT list_price, is_active FROM price_book_entries WHERE id = 7;` | `499.0000|1` (unsaved edit not stored; status back to active) |
| S13 | AC8 | U1 | `SELECT COUNT(*) FROM price_book_entries WHERE is_active = 0;` | `1` (only seed price 11; opening the dialog writes nothing) |

### UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC8 | Open `http://localhost:5173/price-books/1/prices/5/edit`, click "Deactivate" | Dialog over a dimmed page: "Deactivate the USD price of SRV-R740-01?", text "It will no longer be used for pricing from this price book. You can reactivate it at any time.", "Cancel" (focused) and "Deactivate"; DevTools: `role="alertdialog"`; Network: no request; Tab cycles only inside the dialog |
| U2 | AC9 | Click "Cancel" | Dialog closes; status "Active" in panel and table; focus on "Deactivate" |
| U3 | AC9 | Click "Deactivate", press Escape; click "Deactivate" again and click the dimmed area, then "Cancel" | Escape closes the dialog; clicking outside does not; nothing changed |
| U4 | AC10, AC7 | Click "Deactivate", then "Deactivate" in the dialog | Banner "Price for SRV-R740-01 in USD deactivated"; badges "Inactive" (panel and row); button "Reactivate" with focus; the table still has "11 prices" |
| U5 | AC11 | Open the `SRV-R740-01` `EUR` row (`/price-books/1/prices/11/edit`), click "Reactivate" | No dialog; banner "Price for SRV-R740-01 in EUR reactivated"; badges "Active"; button "Deactivate" |
| U6 | AC10 | Keyboard only: open `/price-books/1/prices/1/edit`, Tab to "Deactivate", Enter; Tab once, Enter | Dialog opens with focus on "Cancel"; after confirming, `CAB-CAT6A-50 USD` is "Inactive" and focus is on "Reactivate" |
| U7 | AC11, AC4 | Open `/price-books/1/prices/4/edit` (`SRV-EDGE-02`, EUR), "Deactivate" + confirm, then "Reactivate" | First banner "Price for SRV-EDGE-02 in EUR deactivated"; then error banner "Product SRV-EDGE-02 is inactive"; panel shows "Inactive" with "Reactivate" |
| U8 | AC12 | Open `/price-books/1/prices/7/edit` (`SUP-PRM-1Y`), type `450` without saving, "Deactivate" + confirm, then "Reactivate", then "Cancel" | After deactivating, the field still shows `450` and "Save" is still enabled; the row keeps `499.00 USD` (nothing saved) |
| U9 | AC11 | Open `/price-books/1/prices/3/edit` (`NET-SW48-POE`, Active). In Swagger call `POST /api/price-books/1/prices/3/deactivate`. Back in the app (no reload) click "Deactivate" and confirm | Error banner "Price for NET-SW48-POE in USD is already inactive"; panel refreshes to "Inactive" with "Reactivate" |
| U10 | AC13 | Open `/price-books/1/prices/2/edit` (`LIC-VPN-100`, still active), click "Deactivate" to open the dialog, run **axe DevTools** in the 4 theme/density combinations (automated: `vitest-axe`) | 0 violations |
| U11 | AC6 | On `/price-books/1` look at every row; right-click a row | No delete or status control in the table; the only status action is the panel's Deactivate / Reactivate |
| U12 | AC10, AC11 | DevTools › Network › "3G": open `/price-books/1/prices/9/edit` (`SW-ERP-ENT`), "Deactivate" + confirm, and while it runs press "+ Add price", another row and Escape | Nothing switches or closes until it ends; exactly one `POST`; then the "deactivated" banner. Turn throttling off |
| U13 | AC9 | On `/price-books/1` open the `UPS-3KVA-RM` row, click "Deactivate", press the browser's Back button | The dialog and the panel close, the page is not dimmed and can be used; no request was sent; the row is still "Active" |

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Hard delete (never); bulk deactivate; scheduled deactivation dates.
- Effect on pricing: an inactive price is simply not found by the lookup (023); the Pricing epic uses that.
- Automatically deactivating a product's prices when the product is deactivated (006 stays unchanged; see Open questions).
- History of deactivations (no price change log in this epic).

## Open questions
Proposed defaults in bold. Nothing is decided until Gate 1.
1. **Confirmation dialog before deactivating a price** (as for products in 006; categories in 007 have none). Default: **yes**, because it changes what gets priced.
2. **Reactivating the price of an inactive product is blocked** (`409 "Product SRV-EDGE-02 is inactive"`). Default: **blocked**; reactivate the product first.
3. **Deactivating a product leaves its prices as they are** (the lookup in 023 refuses inactive products anyway). Default: **leave them**.
