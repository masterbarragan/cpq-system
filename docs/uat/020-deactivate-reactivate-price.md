# UAT — Slice 020: Deactivate and reactivate a price

**Jira:** [PLAY-98](https://masterbarragan.atlassian.net/browse/PLAY-98) · **Spec:** [docs/slices/020-deactivate-reactivate-price.md](../slices/020-deactivate-reactivate-price.md)

**App:** http://localhost:5173/price-books/1 · **API docs:** http://localhost:8000/docs

## Setup

Claude migrates, seeds and starts both servers at Gate 2. To do it yourself:

```powershell
# terminal 1 (from backend/)
uv run alembic upgrade head
uv run python -m app.seed --reset
uv run uvicorn app.main:app --reload --port 8000
# terminal 2 (from frontend/)
npm run dev
```

- **Order:** API first, in order, with S1–S7 at the step named in "After step". Then run `uv run python -m app.seed --reset` again and do the UI block with S8–S13. Re-seed at the end.
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`, one statement at a time. Results print as tuples (`None` = NULL).

Mark each row ✅ or ❌, and add a note for anything that looks off.

**Run by Claude on 2026-12-26** on the local app, at the human's request: every row passed. The marks below are from that run and don't replace the human's approval.

## API

| # | AC | Request | Status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| A1 | AC1 | `POST /api/price-books/1/prices/5/deactivate` | 200 | `is_active` false, `deactivated_at` = `updated_at` (not null), `list_price` `"1250.0000"`, `currency` `USD` | ✅ | |
| A2 | AC3 | `POST /api/price-books/1/prices/5/deactivate` again | 409 | `{"detail":"Price for SRV-R740-01 in USD is already inactive"}` | ✅ | |
| A3 | AC3 | `POST /api/price-books/1/prices/1/reactivate` | 409 | `{"detail":"Price for CAB-CAT6A-50 in USD is already active"}` | ✅ | |
| A4 | AC7 | `GET /api/price-books/1/prices` and `GET /api/price-books/1` | 200 / 200 | `total` 11; the SRV-R740-01 USD item has `is_active` false; `price_count` 11 | ✅ | |
| A5 | AC7 | `POST /api/price-books/1/prices` `{"product_id":5,"currency":"USD","list_price":"1.00"}` | 409 | `msg` "SRV-R740-01 already has an inactive price in USD in this price book. Reactivate it instead." | ✅ | |
| A6 | AC2 | `POST /api/price-books/1/prices/11/reactivate` | 200 | `is_active` true, `deactivated_at` null, `currency` `EUR`, `list_price` `"1150.0000"` | ✅ | |
| A7 | AC4 | `POST /api/price-books/1/prices/4/deactivate`, then `POST /api/price-books/1/prices/4/reactivate` | 200, 409 | second: `{"detail":"Product SRV-EDGE-02 is inactive"}` | ✅ | |
| A8 | AC5 | `POST /api/price-books/2/prices/5/deactivate` | 404 | `{"detail":"Price 5 not found in price book 2"}` | ✅ | |
| A9 | AC5 | `POST /api/price-books/1/prices/999/reactivate` | 404 | `{"detail":"Price 999 not found in price book 1"}` | ✅ | |
| A10 | AC5 | `POST /api/price-books/99/prices/5/deactivate` | 404 | `{"detail":"Price book 99 not found"}` | ✅ | |
| A11 | AC6 | `DELETE /api/price-books/1/prices/5` (curl `-X DELETE`; not in Swagger) | 405 | `{"detail":"Method Not Allowed"}` | ✅ | |
| A12 | AC1, AC2 | `POST /api/price-books/1/prices/5/reactivate`, then `GET /api/price-books/1/prices/5` | 200, 200 | `is_active` true, `deactivated_at` null, `list_price` `"1250.0000"` (round trip) | ✅ | |

## Backend / SQL

| # | AC | After step | Query | Expected | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| S1 | AC1 | A1 | `SELECT id, product_id, currency, list_price, is_active, deactivated_at IS NOT NULL, deactivated_at = updated_at FROM price_book_entries WHERE id = 5;` | `(5, 5, 'USD', '1250.0000', 0, 1, 1)` | ✅ | |
| S2 | AC3 | A2, A3 | `SELECT id, updated_at FROM price_book_entries WHERE id IN (1, 5) ORDER BY id;` (run once before A2 and again after A3) | both runs return the same `updated_at` values (no write) | ✅ | |
| S3 | AC7 | A5 | `SELECT COUNT(*) FROM price_book_entries WHERE price_book_id = 1 AND product_id = 5 AND currency = 'USD';` | `1` (no duplicate) | ✅ | |
| S4 | AC2 | A6 | `SELECT is_active, deactivated_at FROM price_book_entries WHERE id = 11;` | `(1, None)` (NULL) | ✅ | |
| S5 | AC4 | A7 | `SELECT is_active, deactivated_at IS NOT NULL FROM price_book_entries WHERE id = 4;` | `(0, 1)` (deactivated; the 409 reactivation wrote nothing) | ✅ | |
| S6 | AC5, AC6 | A8–A11 | `SELECT COUNT(*) FROM price_book_entries;` and `SELECT COUNT(*) FROM price_book_entries WHERE id = 5;` | `20` and `1` (nothing deleted, nothing created) | ✅ | |
| S7 | AC1–AC7 | all API steps | `SELECT COUNT(*) FROM price_book_entries WHERE (is_active = 1 AND deactivated_at IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL);` | `0` (flag and timestamp consistent) | ✅ | |
| S8 | AC9 | U3 | `SELECT is_active, deactivated_at IS NULL FROM price_book_entries WHERE id = 5;` | `(1, 1)` (Cancel and Escape wrote nothing) | ✅ | |
| S9 | AC10 | U4 | `SELECT is_active, deactivated_at IS NOT NULL, list_price FROM price_book_entries WHERE id = 5;` | `(0, 1, '1250.0000')` | ✅ | |
| S10 | AC11 | U5 | `SELECT is_active, deactivated_at FROM price_book_entries WHERE id = 11;` | `(1, None)` (NULL) | ✅ | |
| S11 | AC11 | U7 | `SELECT is_active FROM price_book_entries WHERE id = 4;` | `0` | ✅ | |
| S12 | AC12 | U8 | `SELECT list_price, is_active FROM price_book_entries WHERE id = 7;` | `('499.0000', 1)` (unsaved edit not stored; status back to active) | ✅ | |
| S13 | AC8 | U1 | `SELECT COUNT(*) FROM price_book_entries WHERE is_active = 0;` | `1` (only seed price 11; opening the dialog writes nothing) | ✅ | |

## UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|
| U1 | AC8 | Open `http://localhost:5173/price-books/1/prices/5/edit`, click "Deactivate" | Dialog over a dimmed page: "Deactivate the USD price of SRV-R740-01?", text "It will no longer be used for pricing from this price book. You can reactivate it at any time.", "Cancel" (focused) and "Deactivate"; DevTools: `role="alertdialog"`; Network: no request; Tab cycles only inside the dialog | ✅ | |
| U2 | AC9 | Click "Cancel" | Dialog closes; status "Active" in panel and table; focus on "Deactivate" | ✅ | |
| U3 | AC9 | Click "Deactivate", press Escape; click "Deactivate" again and click the dimmed area, then "Cancel" | Escape closes the dialog; clicking outside does not; nothing changed | ✅ | |
| U4 | AC10, AC7 | Click "Deactivate", then "Deactivate" in the dialog | Banner "Price for SRV-R740-01 in USD deactivated"; badges "Inactive" (panel and row); button "Reactivate" with focus; the table still has "11 prices" | ✅ | |
| U5 | AC11 | Open the `SRV-R740-01` `EUR` row (`/price-books/1/prices/11/edit`), click "Reactivate" | No dialog; banner "Price for SRV-R740-01 in EUR reactivated"; badges "Active"; button "Deactivate" | ✅ | |
| U6 | AC10 | Keyboard only: open `/price-books/1/prices/1/edit`, Tab to "Deactivate", Enter; Tab once, Enter | Dialog opens with focus on "Cancel"; after confirming, `CAB-CAT6A-50 USD` is "Inactive" and focus is on "Reactivate" | ✅ | |
| U7 | AC11, AC4 | Open `/price-books/1/prices/4/edit` (`SRV-EDGE-02`, EUR), "Deactivate" + confirm, then "Reactivate" | First banner "Price for SRV-EDGE-02 in EUR deactivated"; then error banner "Product SRV-EDGE-02 is inactive"; panel shows "Inactive" with "Reactivate" | ✅ | |
| U8 | AC12 | Open `/price-books/1/prices/7/edit` (`SUP-PRM-1Y`), type `450` without saving, "Deactivate" + confirm, then "Reactivate", then "Cancel" | After deactivating, the field still shows `450` and "Save" is still enabled; the row keeps `499.00 USD` (nothing saved) | ✅ | |
| U9 | AC11 | Open `/price-books/1/prices/3/edit` (`NET-SW48-POE`, Active). In Swagger call `POST /api/price-books/1/prices/3/deactivate`. Back in the app (no reload) click "Deactivate" and confirm | Error banner "Price for NET-SW48-POE in USD is already inactive"; panel refreshes to "Inactive" with "Reactivate" | ✅ | The other change was sent from the same page, outside the app |
| U10 | AC13 | Open `/price-books/1/prices/2/edit` (`LIC-VPN-100`, still active), click "Deactivate" to open the dialog, run **axe DevTools** in the 4 theme/density combinations (automated: `vitest-axe`) | 0 violations | ✅ | axe-core run in the page, contrast included |
| U11 | AC6 | On `/price-books/1` look at every row; right-click a row | No delete or status control in the table; the only status action is the panel's Deactivate / Reactivate | ✅ | |
| U12 | AC10, AC11 | DevTools › Network › "3G": open `/price-books/1/prices/9/edit` (`SW-ERP-ENT`), "Deactivate" + confirm, and while it runs press "+ Add price", another row and Escape | Nothing switches or closes until it ends; exactly one `POST`; then the "deactivated" banner. Turn throttling off | ✅ | Slow network simulated in the page |
| U13 | AC9 | On `/price-books/1` open the `UPS-3KVA-RM` row, click "Deactivate", press the browser's Back button | The dialog and the panel close, the page is not dimmed and can be used; no request was sent; the row is still "Active" | ✅ | |
