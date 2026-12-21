# UAT — Slice 024: Ask before a row click discards an unsaved new product

**Jira:** [PLAY-86](https://masterbarragan.atlassian.net/browse/PLAY-86) · **Spec:** [docs/slices/024-keep-new-product-draft.md](../slices/024-keep-new-product-draft.md)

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

- **Order:** run the UI block first, in order. Run A1, S1 and S2 right after U5, because U7 and U8 create products.
- **SQL steps:** run from `backend/` as `uv run python -m sqlite3 cpq.db "<query>"`. Results print as tuples.
- **Afterwards:** `uv run python -m app.seed --reset` removes the `TST-` products.

Rows U10 and U11 were added during the build (also in the spec's QA steps).

**Run by Claude on 2026-12-21** in the app's browser pane: every row passed. The marks below are from that run and don't replace the human's approval.

Mark each row ✅ or ❌, and add a note for anything that looks off.

## UI

| # | AC | Steps | Expected on screen | ✅/❌ | Notes |
|---|---|---|---|------|-------|
| U1 | AC1, AC6 | Open `http://localhost:5173/catalog/new` with DevTools › Network open. Type SKU `tst-draft-01` and Name `Draft server`, then click the `SRV-R740-01` row | Dialog "Discard the new product?" with "What you typed has not been saved and will be lost."; "Keep editing" has focus; URL still `/catalog/new`; the New product panel is visible behind the dimmed page; no request other than `GET` | ✅ |  |
| U2 | AC2 | Click outside the dialog, then click "Keep editing". Click the row again and press Escape | Clicking outside does nothing; both other ways close the dialog; SKU `TST-DRAFT-01` and Name `Draft server` are still there; focus is on the `SRV-R740-01` row | ✅ |  |
| U3 | AC3 | Click the `SRV-R740-01` row, then "Discard" | URL `/catalog/5/edit`; "Edit product" shows `SRV-R740-01` and `Rack Server R740, 2x Xeon Silver, 128 GB`; the count is still "10 products" | ✅ |  |
| U4 | AC1, AC3 | Open `http://localhost:5173/catalog/new?q=srv`, type SKU `TST-DRAFT-02`. Using only the keyboard, move to the `SRV-EDGE-02` row and press Enter; in the dialog press Tab, then Enter | The same dialog opens; Tab goes to "Discard"; "Edit product" opens for `SRV-EDGE-02`; the URL is `/catalog/4/edit?q=srv` and the search still says `srv` | ✅ |  |
| U5 | AC1, AC2 | Open `/catalog/new`, change only Category to "Software" and click a row, then "Keep editing". Set Category back to "Hardware", switch Active off, click a row, then "Keep editing" | The dialog opens both times; the changed Category, then the switched-off Active, are kept | ✅ |  |
| U6 | AC4 | Open `/catalog/new` and click the `SRV-R740-01` row. Then open `/catalog/new` again, type `ABC` in SKU, clear it, and click the row | "Edit product" opens at once both times, no dialog | ✅ |  |
| U7 | AC4 | Open `/catalog/new`, save SKU `TST-SAVED-01`, Name `Saved server`; after the banner "Product TST-SAVED-01 created", click a row | "Edit product" opens at once, no dialog | ✅ |  |
| U8 | AC5 | DevTools › Network › throttle to "3G". Open `/catalog/new`, enter SKU `TST-SLOW-01`, Name `Slow server`, click "Save" and click a row straight away | No dialog and the panel stays; then the banner "Product TST-SLOW-01 created"; exactly one `POST`. Turn throttling off | ✅ | the `POST` was held back in the page instead of throttling to 3G |
| U9 | AC1 | With the dialog open, run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | 0 violations, in dark and light | ✅ | axe-core 0 violations, compact density, light and dark |
| U10 | AC1 | DevTools › Network › "Offline". On `/catalog/new` enter SKU `TST-FAIL-01`, Name `Failing server`, click "Save"; after the red banner click a row, then "Keep editing". Turn Offline off | The dialog opens after the failed save; the typed values are still there | ✅ | network failure simulated in the page instead of DevTools Offline |
| U11 | AC1 | Open `/catalog`, click "+ New product", type SKU `TST-BACK-01`, click a row, then press the browser's Back button with the dialog open. Click "+ New product" again | Back closes the dialog and the panel (URL `/catalog`); the new panel opens empty, with no dialog | ✅ |  |

## API

This slice adds no endpoint, so these rows only check that nothing was created and that the existing calls still work.

| # | AC | Request | Expected status | Expected response | ✅/❌ | Notes |
|---|---|---|---|---|------|-------|
| A1 | AC3, AC6 | After U1–U5: `GET /api/products?q=TST-DRAFT` | 200 | `total` 0, `items` empty | ✅ |  |
| A2 | AC3 | `GET /api/products/5` | 200 | `sku` `SRV-R740-01`, `name` `Rack Server R740, 2x Xeon Silver, 128 GB`: the same values the Edit panel shows in U3 | ✅ |  |
| A3 | AC3 (error case) | `GET /api/products/999` | 404 | `{"detail":"Product 999 not found"}` (unchanged) | ✅ |  |

## Backend / SQL

| # | AC | After step | Query | Expected | ✅/❌ | Notes |
|---|---|---|---|---|------|-------|
| S1 | AC3, AC6 | U5 | `SELECT COUNT(*) FROM products;` | `10` | ✅ |  |
| S2 | AC2, AC3, AC6 | U5 | `SELECT COUNT(*) FROM products WHERE sku LIKE 'TST-DRAFT%';` | `0` | ✅ |  |
| S3 | AC4, AC5 | U8 | `SELECT sku FROM products WHERE sku LIKE 'TST-%' ORDER BY sku;` | `TST-SAVED-01`, `TST-SLOW-01` (each saved once) | ✅ |  |

## Not part of this slice

- Cancel, Escape, Back, the top navigation and reload still discard the input without asking.
- Editing a product (PLAY-87) and the Categories screen (PLAY-103) still discard unsaved input on a row click.
