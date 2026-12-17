---
id: 008
type: story
epic: Product catalog
title: Product change log (History in the edit panel)
status: committed
approved_on: 2026-12-17
jira: PLAY-58
jira_epic: PLAY-51
depends_on: [001, 002, 005, 006, 007]
---

> **Build order:** last slice of the epic. Order: 002 → 003 → 004 → 007 → 005 → 006 → **008**.

## User story
As a **catalog manager**, I want to see a read-only history of every change to a product's SKU, name, category and status, so that I can tell what changed and when (including when it was deactivated or reactivated) without asking a developer.

## Acceptance criteria
- **AC1 (edits are logged):** Given the seeded catalog, When I `PATCH /api/products/5 {"name": "Rack Server R740xd, 2x Xeon Silver, 128 GB", "category_id": 4}`, Then exactly 2 change entries are stored for product 5: `name` `Rack Server R740, 2x Xeon Silver, 128 GB` → `Rack Server R740xd, 2x Xeon Silver, 128 GB` and `category` `Hardware` → `Storage`, both with the same `changed_at`, equal to the product's new `updated_at` (UTC).
- **AC2 (SKU change is logged):** `PATCH /api/products/5 {"sku": "SRV-R740-02"}` stores one entry `sku` `SRV-R740-01` → `SRV-R740-02`.
- **AC3 (status changes are logged):** `POST /api/products/5/deactivate` stores `is_active` `true` → `false`; `POST /api/products/5/reactivate` stores `is_active` `false` → `true`; each `changed_at` equals the `updated_at` the call returns. This is the history of deactivations/reactivations (006 keeps only the current `deactivated_at`).
- **AC4 (only real changes are logged):** Nothing is stored when nothing changes: a no-op `PATCH` (own SKU, same name after trimming, same category), any `422`, `409` (duplicate SKU, wrong-state deactivate/reactivate) or `404`. Creating a product (`POST /api/products`, also with `is_active: false`) and seeding store no entries.
- **AC5 (category values are snapshots):** The category entry stores the category **name at the time of the change**. After renaming Storage (id 4) to "Storage Systems" (slice 007), the AC1 entry still reads `Hardware` → `Storage`.
- **AC6 (read API):** `GET /api/products/5/changes` → `200 {"items": [...], "total": n}` with `id`, `field`, `old_value`, `new_value`, `changed_at`, newest first (tie-breaker: `id` descending). A product without changes → `{"items": [], "total": 0}`; unknown product → `404 {"detail": "Product 999 not found"}`. The log is read-only: `POST` / `PATCH` / `DELETE` on `/api/products/5/changes` → `405`.
- **AC7 (History in the edit panel):** The edit panel (`/catalog/:id/edit`) shows a read-only section "History" below the form: a list of entries, newest first, each with the time `YYYY-MM-DD HH:mm UTC` and the text "<Field>: <old> → <new>", with field labels SKU, Name, Category, Status and status values "Active" / "Inactive". A product without entries shows "No changes yet".
- **AC8 (History refreshes):** After a successful Save, Deactivate (confirmed) or Reactivate in the panel, the new entries appear at the top of History without a page reload; a cancelled deactivation dialog or a failed save adds nothing.
- **AC9 (accessibility):** History is an ordered list with an accessible name ("Change history"), not a Tab stop; text meets contrast AA in both themes; axe reports 0 violations with History filled and empty.

## Data model changes
Migration `0004_product_changes` (`0003` is `0003_category_status`):

`product_changes` (append-only)
| Column | Type | Notes |
|---|---|---|
| `id` | INTEGER PK | |
| `product_id` | INTEGER NOT NULL FK → `products.id` | |
| `field` | VARCHAR(20) NOT NULL | CHECK `field IN ('sku', 'name', 'category', 'is_active')` |
| `old_value` | VARCHAR(120) NOT NULL | text form: SKU / name as stored; category **name** at change time; `is_active` as `true`/`false` |
| `new_value` | VARCHAR(120) NOT NULL | same encoding |
| `changed_at` | DATETIME NOT NULL | UTC; equals the product's `updated_at` written in the same transaction |

- Index on `(product_id, changed_at)`.
- Entries are written by the catalog service in the **same transaction** as the product update (one row per changed field, inserted in the order `sku`, `name`, `category`, `is_active`). If the update fails, no entry is written.
- No user identity yet (no auth in the MVP).
- `seed --reset` deletes all `product_changes` rows; the seed itself writes none.

## API contract

`GET /api/products/{id}/changes` → `200`
```json
{
  "items": [
    { "id": 4, "field": "is_active", "old_value": "false", "new_value": "true",  "changed_at": "2026-11-23T12:31:00Z" },
    { "id": 3, "field": "is_active", "old_value": "true",  "new_value": "false", "changed_at": "2026-11-23T12:30:00Z" },
    { "id": 2, "field": "category",  "old_value": "Hardware", "new_value": "Storage", "changed_at": "2026-11-23T11:02:13Z" },
    { "id": 1, "field": "name", "old_value": "Rack Server R740, 2x Xeon Silver, 128 GB", "new_value": "Rack Server R740xd, 2x Xeon Silver, 128 GB", "changed_at": "2026-11-23T11:02:13Z" }
  ],
  "total": 4
}
```
- Order: `changed_at` desc, then `id` desc. No query parameters, no pagination.
- Unknown product → `404 {"detail": "Product 999 not found"}`.
- Only `GET` is allowed: other methods → `405 {"detail": "Method Not Allowed"}`.
- Existing endpoints (`PATCH /api/products/{id}`, `POST …/deactivate`, `POST …/reactivate`) keep their contracts; they now also write entries.

## UI

```
| Edit product                              |
| SKU *    [SRV-R740-02]                    |
| Name *   [Rack Server R740xd…]            |
| Category*[Storage ▾]                      |
| Status   (Active)                         |
| [Deactivate]            [Cancel] [Save]   |
| ───────────────────────────────────────── |
| History                                   |
| 2026-11-23 12:31 UTC  Status: Inactive → Active |
| 2026-11-23 12:30 UTC  Status: Active → Inactive |
| 2026-11-23 11:05 UTC  SKU: SRV-R740-01 → SRV-R740-02 |
| 2026-11-23 11:02 UTC  Category: Hardware → Storage |
| 2026-11-23 11:02 UTC  Name: Rack Server R740, 2x… → Rack Server R740xd, 2x… |
```
- Section `<section aria-labelledby>` with H3 "History" (`data-testid="history"`), list `<ol aria-label="Change history">`, items `history-entry`; empty text "No changes yet" (`history-empty`). Divider + spacing from tokens; time and SKU values in DM Mono, time in `textMuted`; long values wrap (no truncation), the panel scrolls.
- Time formatting: from the API's UTC string to `YYYY-MM-DD HH:mm UTC` (no local time-zone conversion).
- Loaded with `GET /api/products/:id/changes` (TanStack Query key per product), invalidated after Save / Deactivate / Reactivate succeed. Loading: 3 skeleton lines; load error: inline error text "Could not load history" with "Retry" (`role="alert"`).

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
App: http://localhost:5173/catalog · API docs: http://localhost:8000/docs · DB: `sqlite3 backend/cpq.db`. Run the API block in order; re-seed with `--reset` before the UI block.

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC6 | `GET /api/products/5/changes` | 200 | `{"items":[],"total":0}` |
| A2 | AC6 | `GET /api/products/999/changes` | 404 | `{"detail":"Product 999 not found"}` |
| A3 | AC1 | `PATCH /api/products/5` `{"name":"Rack Server R740xd, 2x Xeon Silver, 128 GB","category_id":4}`, then `GET /api/products/5/changes` | 200, 200 | `total` 2; `items[0]` `{"field":"category","old_value":"Hardware","new_value":"Storage"}`, `items[1]` `{"field":"name","old_value":"Rack Server R740, 2x Xeon Silver, 128 GB","new_value":"Rack Server R740xd, 2x Xeon Silver, 128 GB"}`; both `changed_at` = the PATCH response's `updated_at` |
| A4 | AC2 | `PATCH /api/products/5` `{"sku":"SRV-R740-02"}`, then `GET …/5/changes` | 200, 200 | `total` 3; `items[0]` `{"field":"sku","old_value":"SRV-R740-01","new_value":"SRV-R740-02"}` |
| A5 | AC3 | `POST /api/products/5/deactivate`, then `GET …/5/changes` | 200, 200 | `total` 4; `items[0]` `{"field":"is_active","old_value":"true","new_value":"false"}`, `changed_at` = deactivate response `updated_at` |
| A6 | AC3 | `POST /api/products/5/reactivate`, then `GET …/5/changes` | 200, 200 | `total` 5; `items[0]` `{"field":"is_active","old_value":"false","new_value":"true"}` |
| A7 | AC4 | `PATCH /api/products/5` `{"sku":"SRV-R740-02","name":"  Rack Server R740xd, 2x Xeon Silver, 128 GB  ","category_id":4}` | 200 | product unchanged; `GET …/5/changes` `total` still 5 |
| A8 | AC4 | `PATCH /api/products/5` `{"name":""}` (422); `PATCH /api/products/5` `{"sku":"UPS-3KVA-RM"}` (409); `POST /api/products/5/reactivate` (409); `PATCH /api/products/999` `{"name":"X"}` (404) | 422, 409, 409, 404 | `GET …/5/changes` `total` still 5 |
| A9 | AC4 | `POST /api/products` `{"sku":"SRV-OLD-01","name":"Legacy Tower Server","category_id":1,"is_active":false}`, then `GET /api/products/11/changes` | 201, 200 | `{"items":[],"total":0}` |
| A10 | AC4 | `GET /api/products/10/changes` (seeded inactive `UPS-3KVA-RM`) | 200 | `{"items":[],"total":0}` |
| A11 | AC5 | `PATCH /api/categories/4` `{"name":"Storage Systems"}`, then `GET /api/products/5/changes` | 200, 200 | the category entry still `{"old_value":"Hardware","new_value":"Storage"}`; `total` still 5; `GET /api/products/5` shows `category.name` `Storage Systems` |
| A12 | AC6 | `POST /api/products/5/changes` with `{}`; `DELETE /api/products/5/changes` (curl `-X DELETE`) | 405, 405 | `{"detail":"Method Not Allowed"}` |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC4 | Setup | `SELECT COUNT(*) FROM product_changes;` | `0` (seed writes no entries) |
| S2 | AC1 | A3 | `SELECT field, old_value, new_value FROM product_changes WHERE product_id = 5 ORDER BY id;` | `name|Rack Server R740, 2x Xeon Silver, 128 GB|Rack Server R740xd, 2x Xeon Silver, 128 GB`, `category|Hardware|Storage` |
| S3 | AC1 | A3 | `SELECT COUNT(DISTINCT pc.changed_at), MAX(pc.changed_at) = p.updated_at FROM product_changes pc JOIN products p ON p.id = pc.product_id WHERE pc.product_id = 5;` | `1|1` (same timestamp, equal to `updated_at`) |
| S4 | AC2 | A4 | `SELECT field, old_value, new_value FROM product_changes WHERE product_id = 5 AND field = 'sku';` | `sku|SRV-R740-01|SRV-R740-02` |
| S5 | AC3 | A5, A6 | `SELECT field, old_value, new_value FROM product_changes WHERE product_id = 5 AND field = 'is_active' ORDER BY id;` | `is_active|true|false`, `is_active|false|true` |
| S6 | AC3 | A6 | `SELECT pc.changed_at = p.updated_at FROM product_changes pc JOIN products p ON p.id = pc.product_id WHERE pc.id = (SELECT MAX(id) FROM product_changes WHERE product_id = 5);` | `1` |
| S7 | AC4 | A7, A8 | `SELECT COUNT(*) FROM product_changes WHERE product_id = 5;` and `SELECT COUNT(*) FROM product_changes WHERE product_id = 999;` | `5` and `0` |
| S8 | AC4 | A9, A10 | `SELECT COUNT(*) FROM product_changes WHERE product_id IN (10, 11);` | `0` |
| S9 | AC5 | A11 | `SELECT old_value, new_value FROM product_changes WHERE product_id = 5 AND field = 'category';` | `Hardware|Storage` (not rewritten by the rename) |
| S10 | AC6 | all API steps | `SELECT COUNT(*) FROM product_changes pc LEFT JOIN products p ON p.id = pc.product_id WHERE p.id IS NULL;` and `SELECT COUNT(*) FROM product_changes WHERE field NOT IN ('sku', 'name', 'category', 'is_active');` | `0` and `0` |
| S11 | AC6 | A12 | `SELECT COUNT(*) FROM product_changes;` | `5` (nothing deleted) |
| S12 | AC4 | `uv run python -m app.seed --reset` | `SELECT COUNT(*) FROM product_changes;` | `0` |
| S13 | AC7, AC8 | U5 | `SELECT field, old_value, new_value FROM product_changes WHERE product_id = 5 ORDER BY id DESC;` | `sku|SRV-R740-01|SRV-R740-02`, `is_active|false|true`, `is_active|true|false`, `category|Hardware|Storage`, `name|Rack Server R740, 2x Xeon Silver, 128 GB|Rack Server R740, 2x Xeon Silver, 256 GB` |
| S14 | AC8 | U6 | same as S13 | still 5 rows (cancelled dialog and failed save wrote nothing) |

### UI
Run `uv run python -m app.seed --reset` first.

| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC7 | Open `http://localhost:5173/catalog/5/edit` | Below the form a "History" section with "No changes yet" |
| U2 | AC7, AC8 | Change Name to `Rack Server R740, 2x Xeon Silver, 256 GB` and Category to "Storage", click "Save" | Without reload, History shows 2 entries with the same time (`YYYY-MM-DD HH:mm UTC`): first "Category: Hardware → Storage", then "Name: Rack Server R740, 2x Xeon Silver, 128 GB → Rack Server R740, 2x Xeon Silver, 256 GB" (full text, wrapped) |
| U3 | AC8 | Click "Deactivate", confirm in the dialog | New top entry "Status: Active → Inactive" (3 entries) |
| U4 | AC8 | Click "Reactivate" | New top entry "Status: Inactive → Active" (4 entries) |
| U5 | AC8 | Select the SKU text, type `srv-r740-02`, Save | New top entry "SKU: SRV-R740-01 → SRV-R740-02" (5 entries) |
| U6 | AC8 | Click "Deactivate", then "Cancel" in the dialog; then change SKU to `UPS-3KVA-RM` and Save (409) | No new entry (still 5) |
| U7 | AC7 | Click "Cancel", open `http://localhost:5173/catalog/3/edit` | History "No changes yet" |
| U8 | AC5 | Go to Categories (`/catalog/categories`), rename "Storage" to `Storage Systems`, Save; open `/catalog/5/edit` | Category field shows "Storage Systems"; the History entry still reads "Category: Hardware → Storage" |
| U9 | AC9 | On `/catalog/5/edit` press Tab through the panel | Focus goes from the form buttons out of the panel without stopping on History entries; DevTools: `<ol aria-label="Change history">` |
| U10 | AC9 | Open the screen in the browser, run the **axe DevTools** extension (the automated check is `vitest-axe` in `npm run test`) | 0 axe violations with History empty and filled, in dark and light |
| U11 | AC7 | Make the browser window about 1280×720, open `/catalog/5/edit` (5 entries from U2–U5) | Every History entry can be reached by scrolling; the long Name entry wraps onto more lines, nothing is cut off; the page does not scroll sideways |

## Definition of Done
- [ ] Migration + API + UI implemented, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) all green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Who made the change (no users/auth in the MVP); comments or reasons.
- Logging product creation as an entry (see Open questions).
- Change history for categories (renames, deactivations).
- Filtering, searching, exporting or paginating the history; undo/revert from history.
- Showing history anywhere other than the edit panel.

## Decisions (by the human)
1. **Simple change log for products:** every change of `sku`, `name`, category or `is_active` records product, field, old value, new value and `changed_at` (UTC). No user identity yet.
2. **Shown read-only in the edit panel** as a "History" list, newest first.
3. **Own story slice after 006**, to keep 005 thin.
4. **Covers deactivate/reactivate events** (`is_active` changes), which satisfies the decision to keep the history of deactivations/reactivations (006 decision 2).
5. **Product creation is not logged** (approved 2026-11-23): a new product shows "No changes yet", and `created_at` already exists.
6. **Category changes store the category name at the time of the change** (approved 2026-11-23), so later renames don't rewrite history.

## Open questions

None.
