# UAT — Slice 006: Deactivate and reactivate a product (soft delete)

**Jira:** [PLAY-57](https://masterbarragan.atlassian.net/browse/PLAY-57) · **Spec:** [docs/slices/006-deactivate-reactivate-product.md](../slices/006-deactivate-reactivate-product.md)

**App:** http://localhost:5173/catalog · **API docs:** http://localhost:8000/docs

## Setup

Claude migrates, seeds and starts both servers at Gate 2. To do it yourself, open a new terminal first, so `uv` is on your PATH.

```powershell
# terminal 1 (from backend/)
uv run alembic upgrade head
uv run python -m app.seed --reset
uv run uvicorn app.main:app --reload --port 8000
# terminal 2 (from frontend/)
npm run dev
```

- **Order:** start with the UI block, because the database starts freshly seeded (10 products; SRV-EDGE-02 and UPS-3KVA-RM inactive). Run each block in order, since later rows depend on earlier ones.
- **Reseed between blocks:** run `uv run python -m app.seed --reset` from `backend/` before the API block. The servers can keep running.
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`. Results print as tuples.

Row U11 was added during the build (also in the spec's QA steps). A10 uses curl, because Swagger does not list DELETE: `curl -i -X DELETE http://localhost:8000/api/products/5`.

Mark each row ✅ or ❌, and add a note for anything that looks off.

## UI

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|------|-------|
| U1 | AC7 | Open `http://localhost:5173/catalog/5/edit`, click "Deactivate" | Panel for `SRV-R740-01`; a dialog opens over a dimmed page: title "Deactivate SRV-R740-01?", text "It will no longer be offered. You can reactivate it at any time.", buttons "Cancel" (focused) and "Deactivate"; DevTools: `role="alertdialog"`; Network: no request yet; pressing Tab repeatedly cycles only between the two dialog buttons |  |  |
| U2 | AC8 | Click "Cancel" | Dialog closes; status still "Active" in panel and table; focus on the "Deactivate" button; Network: no `deactivate` request |  |  |
| U3 | AC8 | Click "Deactivate" again, press Escape; then click "Deactivate" again and click on the dimmed area outside the dialog | Escape closes the dialog with nothing changed; clicking outside does not close it (then press Cancel) |  |  |
| U4 | AC9, AC6 | Click "Deactivate", then "Deactivate" in the dialog | Dialog closes; banner "Product SRV-R740-01 deactivated"; panel badge and table row badge "Inactive"; the panel button now reads "Reactivate" and has focus |  |  |
| U5 | AC6 | Click "Cancel" (panel), then the "Inactive" status chip | 3 rows: `SRV-EDGE-02`, `SRV-R740-01`, `UPS-3KVA-RM` |  |  |
| U6 | AC10 | Open `http://localhost:5173/catalog/10/edit`, click "Reactivate" | No dialog; banner "Product UPS-3KVA-RM reactivated"; badges "Active"; button "Deactivate" |  |  |
| U7 | AC7, AC9 | Keyboard only: open `/catalog/1/edit`, Tab to "Deactivate", press Enter; in the dialog press Tab once (to "Deactivate") and Enter | Dialog opens with focus on "Cancel"; after confirming, same result as U4 for `CAB-CAT6A-50`; focus on the (now "Reactivate") button |  |  |
| U8 | AC11 | Open `http://localhost:5173/catalog/3/edit` (`NET-SW48-POE`, Active). Without closing it, in Swagger call `POST /api/products/3/deactivate`. Back in the app (no reload) click "Deactivate", then confirm | Error banner "Product NET-SW48-POE is already inactive"; the panel refreshes and shows "Inactive" with a "Reactivate" button |  |  |
| U9 | AC12, AC5 | On `/catalog`, look at every row and right-click a row; open any edit panel | No status or delete control in the table; the only status action is the panel's "Deactivate"/"Reactivate"; no "Delete" anywhere |  |  |
| U10 | AC7 | Open the screen in the browser and run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | axe 0 violations with the dialog open, in all 4 theme/density combinations |  |  |
| U11 | AC9 | Open `http://localhost:5173/catalog/2/edit` (`LIC-VPN-100`), change Name to `VPN Gateway License, 100 seats, draft` without saving, click "Deactivate" and confirm | Banner "Product LIC-VPN-100 deactivated"; Name still shows the unsaved `…, draft` text and "Save" is still enabled; the table row keeps the old name (nothing was saved). Then click "Reactivate" and "Cancel" |  |  |

## API

Use "Try it out" in http://localhost:8000/docs.

| # | AC | Request | Expected status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|------|-------|
| A1 | AC1 | `POST /api/products/5/deactivate` | 200 | `is_active` false, `deactivated_at` not null (= `updated_at`), `sku` `SRV-R740-01`, `name` unchanged |  |  |
| A2 | AC6 | `GET /api/products` | 200 | `total` 10; `SRV-R740-01` present with `is_active` false |  |  |
| A3 | AC6 | `GET /api/products?status=inactive` | 200 | `total` 3: `SRV-EDGE-02, SRV-R740-01, UPS-3KVA-RM` |  |  |
| A4 | AC3 | `POST /api/products/5/deactivate` again | 409 | `{"detail":"Product SRV-R740-01 is already inactive"}` |  |  |
| A5 | AC3 | `POST /api/products/4/deactivate` | 409 | `{"detail":"Product SRV-EDGE-02 is already inactive"}` |  |  |
| A6 | AC3 | `POST /api/products/1/reactivate` | 409 | `{"detail":"Product CAB-CAT6A-50 is already active"}` |  |  |
| A7 | AC2 | `POST /api/products/10/reactivate` | 200 | `is_active` true, `deactivated_at` null |  |  |
| A8 | AC4 | `POST /api/products/999/deactivate` | 404 | `{"detail":"Product 999 not found"}` |  |  |
| A9 | AC4 | `POST /api/products/999/reactivate` | 404 | `{"detail":"Product 999 not found"}` |  |  |
| A10 | AC5 | `DELETE /api/products/5` (curl `-X DELETE`; not listed in Swagger) | 405 | `{"detail":"Method Not Allowed"}` |  |  |
| A11 | AC1, AC2 | `POST /api/products/5/reactivate`, then `GET /api/products/5` | 200 | `is_active` true, `deactivated_at` null (round trip) |  |  |

## Backend / SQL

| # | AC | After step | Query | Expected | ✅/❌ | Notes |
|---|---|---|---|---|------|-------|
| S1 | AC1 | A1 | `SELECT id, sku, name, category_id, is_active, deactivated_at IS NOT NULL, deactivated_at = updated_at FROM products WHERE id = 5;` | `5|SRV-R740-01|Rack Server R740, 2x Xeon Silver, 128 GB|1|0|1|1` |  |  |
| S2 | AC3 | A4–A6 | `SELECT id, is_active, updated_at FROM products WHERE id IN (1, 4, 5) ORDER BY id;` | same `updated_at` values as before A4 (no write); `is_active` `1`, `0`, `0` |  |  |
| S3 | AC2 | A7 | `SELECT sku, is_active, deactivated_at FROM products WHERE id = 10;` | `UPS-3KVA-RM|1|` (NULL) |  |  |
| S4 | AC4 | A8, A9 | `SELECT COUNT(*) FROM products WHERE id = 999;` | `0` |  |  |
| S5 | AC5 | A10 | `SELECT COUNT(*) FROM products WHERE id = 5;` and `SELECT COUNT(*) FROM products;` | `1` and `10` |  |  |
| S6 | AC6 | A3 | `SELECT sku FROM products WHERE is_active = 0 ORDER BY sku;` | `SRV-EDGE-02`, `SRV-R740-01`, `UPS-3KVA-RM` |  |  |
| S7 | AC1–AC5 | all API steps | `SELECT COUNT(*) FROM products WHERE (is_active = 1 AND deactivated_at IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL);` | `0` (flag and timestamp always consistent) |  |  |
| S8 | AC8 | U3 | `SELECT is_active, deactivated_at IS NULL FROM products WHERE sku = 'SRV-R740-01';` | `1|1` (Cancel and Escape wrote nothing) |  |  |
| S9 | AC9 | U4 | `SELECT is_active, deactivated_at IS NOT NULL FROM products WHERE sku = 'SRV-R740-01';` | `0|1` |  |  |
| S10 | AC10 | U6 | `SELECT is_active, deactivated_at FROM products WHERE sku = 'UPS-3KVA-RM';` | `1|` (NULL) |  |  |
| S11 | AC11 | U8 | `SELECT is_active, deactivated_at IS NOT NULL FROM products WHERE sku = 'NET-SW48-POE';` | `0|1` (deactivated once, by the Swagger call; the failed UI confirm wrote nothing) |  |  |
| S12 | AC7, AC12 | n/a | N/A: the dialog and button placement are UI-only; S8 proves the dialog alone writes nothing. | |  |  |
