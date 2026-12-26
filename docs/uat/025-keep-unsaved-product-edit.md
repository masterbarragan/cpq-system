# UAT — Slice 025: Ask before a row click discards unsaved changes to a product

**Jira:** [PLAY-87](https://masterbarragan.atlassian.net/browse/PLAY-87) · **Spec:** [docs/slices/025-keep-unsaved-product-edit.md](../slices/025-keep-unsaved-product-edit.md)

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

- **Port on 2026-12-26:** another local project (`space-admin`, in Docker) is using port 8000, so for this session Claude started the API on **8001** and pointed the web app at it. Use http://localhost:8001/docs for the API rows. If you start the servers yourself with the commands above, port 8000 must be free first.
- **Order:** run the UI block first, in order. Run A1, A2, S1 and S2 right after U5, because U7, U8 and U9 save changes.
- **Added during the build:** row U12 (also in the spec's QA steps).
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`. Results print as tuples.
- **Afterwards:** `uv run python -m app.seed --reset` restores the seed data.

**Run by Claude on 2026-12-26** in the app's browser pane: every row passed. The marks below are from that run and don't replace the human's approval.

Mark each row ✅ or ❌, and add a note for anything that looks off.

## UI

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|---|---|
| U1 | AC1, AC7 | Open `http://localhost:5173/catalog/5/edit` with DevTools › Network open. Change SKU to `srv-r740-99` and Name to `Unsaved edit`, then click the `LIC-VPN-100` row | Dialog "Discard your changes to SRV-R740-01?" (the stored SKU) with "What you changed has not been saved and will be lost."; "Keep editing" has focus; URL still `/catalog/5/edit`; no request other than `GET` | ✅ |  |
| U2 | AC2 | Click outside the dialog, then click "Keep editing". Click the row again and press Escape | Clicking outside does nothing; both other ways close the dialog; SKU `SRV-R740-99` and Name `Unsaved edit` are still there; focus is on the `LIC-VPN-100` row | ✅ |  |
| U3 | AC5 | Click the `SRV-R740-01` row (the one being edited) | No dialog; the changes stay | ✅ |  |
| U4 | AC3 | Click the `LIC-VPN-100` row, then "Discard". Then click the `SRV-R740-01` row | "Edit product" shows `LIC-VPN-100`, URL `/catalog/2/edit`; then `SRV-R740-01` opens at once with its original SKU and name, and History reads "No changes yet" | ✅ |  |
| U5 | AC1, AC3 | Open `http://localhost:5173/catalog/5/edit?q=srv` and change only Category to "Software". Using only the keyboard, move to the `SRV-EDGE-02` row and press Enter; in the dialog press Tab, then Enter | The dialog opens; Tab goes to "Discard"; "Edit product" opens for `SRV-EDGE-02`; the URL is `/catalog/4/edit?q=srv` | ✅ | Category picked with the arrow keys |
| U6 | AC4 | Open `/catalog/5/edit` and click the `LIC-VPN-100` row. Then type ` X` at the end of Name, delete it again, and click the `SRV-R740-01` row. Then add one space at the end of Name and click the `LIC-VPN-100` row. Then open `/catalog/999/edit` and click a row | The clicked product opens at once every time, no dialog | ✅ |  |
| U7 | AC4 | Open `/catalog/6/edit`, change Name to `NAS Appliance 24 TB, 4-bay, saved` and click "Save"; after the banner "Product STO-NAS-24T updated", click another row | The clicked product opens at once, no dialog | ✅ |  |
| U8 | AC6 | DevTools › Network › throttle to "3G". Open `/catalog/7/edit`, change Name to `Premium Support, 1 year, 24x7, slow`, click "Save" and click another row straight away | No dialog and the panel stays; then the banner "Product SUP-PRM-1Y updated"; exactly one `PATCH`. Turn throttling off | ✅ | the `PATCH` was held back 3 s in the page instead of throttling to 3G |
| U9 | AC6 | Throttle to "3G" again. On `/catalog/10/edit` click "Reactivate" and click another row straight away | No dialog and the panel stays; then the banner "Product UPS-3KVA-RM reactivated". Turn throttling off | ✅ | the request was held back 3 s in the page instead of throttling to 3G |
| U10 | AC1 | DevTools › Network › "Offline". On an open Edit product panel change Name and click "Save"; after the red banner click another row, then "Keep editing". Turn Offline off | The dialog opens after the failed save; the change is still there | ✅ | network failure simulated in the page instead of DevTools Offline |
| U11 | AC1 | With the dialog open, run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | 0 violations, in dark and light | ✅ | axe-core 0 violations, compact density, dark and light |
| U12 | AC1 | Open `/catalog`, click the `SRV-R740-01` row, change Name to `Back test`, click the `LIC-VPN-100` row, then press the browser's Back button with the dialog open. Click the `SRV-R740-01` row again | Back closes the dialog and the panel (URL `/catalog`); the panel opens again with the stored name, with no dialog | ✅ | run on `STO-NAS-24T` instead of `SRV-R740-01`; same result |

## API

This slice adds no endpoint, so these rows only check that nothing was written and that the existing calls still work.

| # | AC | Request | Expected status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| A1 | AC3, AC7 | After U1–U5: `GET /api/products/5` | 200 | `sku` `SRV-R740-01`, `name` `Rack Server R740, 2x Xeon Silver, 128 GB`, `category` `{"id": 1, "name": "Hardware"}`, `updated_at` equal to `created_at` | ✅ |  |
| A2 | AC3, AC7 | `GET /api/products/5/changes` | 200 | `{"items": [], "total": 0}` | ✅ |  |
| A3 | AC3 (error case) | `GET /api/products/999` | 404 | `{"detail":"Product 999 not found"}` (unchanged) | ✅ |  |

## Backend / SQL

| # | AC | After step | Query | Expected | ✅/❌ | Notes |
|---|---|---|---|---|---|---|
| S1 | AC3, AC7 | U5 | `SELECT sku, name, category_id, updated_at = created_at FROM products WHERE id IN (2, 5) ORDER BY id;` | `LIC-VPN-100\|VPN Gateway License, 100 seats\|2\|1` and `SRV-R740-01\|Rack Server R740, 2x Xeon Silver, 128 GB\|1\|1` | ✅ |  |
| S2 | AC3, AC7 | U5 | `SELECT COUNT(*) FROM product_changes;` | `0` | ✅ |  |
| S3 | AC4, AC6 | U8 | `SELECT product_id, field, new_value FROM product_changes ORDER BY id;` | exactly two rows: `6\|name\|NAS Appliance 24 TB, 4-bay, saved` and `7\|name\|Premium Support, 1 year, 24x7, slow` | ✅ | run after U9, so it also showed U9's row `10\|is_active\|true` |

## Not part of this slice

- "+ New product", Cancel, Escape, Back, the top navigation and reload still discard the changes without asking.
- The Categories screen (PLAY-103, slice 026) still discards unsaved input on a row click.
