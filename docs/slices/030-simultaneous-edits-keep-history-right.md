---
id: 030
type: story
epic: Product catalog
title: Keep History right when changes to a product arrive at the same time
status: spec-approved
jira: PLAY-102
jira_epic: PLAY-51
depends_on: [005, 006, 008]
---

## User story
As a **catalog manager**, I want a product's History to be right even when two people change it at the same moment, so that I can trust it to show every change in the order it happened.

Origin: bug PLAY-102. Two edits sent at once both read the old value before either is saved, so both History entries start from the same value and one real change is lost.

## Acceptance criteria
"The entries chain" means that, for each field, every entry's old value is the new value of the entry before it, and the first one starts from the value before the changes.

- **AC1 (two edits at once):** Given a product named `QA start`, When `PATCH {"name":"QA left"}` and `PATCH {"name":"QA right"}` arrive at the same time, Then both return 200 and the two `name` entries chain, e.g. `QA start → QA right`, then `QA right → QA left`. The same holds for `sku` and `category_id`.
- **AC2 (the newest entry is the stored value):** After any changes that arrive at the same time, the newest entry of each field shows the value the product has now, and the newest entry's `changed_at` equals the product's `updated_at`.
- **AC3 (same value twice):** When two edits to the **same** new name arrive at the same time, Then both return 200 and History gets **one** entry, not two.
- **AC4 (edits and status changes together):** When edits and a "Deactivate" or "Reactivate" arrive at the same time, AC1 and AC2 hold for all of them. Of two simultaneous "Deactivate" requests, one returns 200 and the other 409, as in 006.
- **AC5 (time never goes backwards):** A change is never dated before the product's previous change, even if the server that saves it has a slower clock. History (newest first) therefore always shows the true order.
- **AC6 (the rest is unchanged):** The last edit to be saved still wins, with no conflict message. Validation, 404, 409 and 422 answers, the "nothing changed" case (no entry, same `updated_at`) and the response format stay as in 005, 006 and 008. History already stored is not changed.

## Data model changes
None. No migration.

## API contract
No change to requests, responses or status codes for `PATCH /api/products/{id}`, `POST /api/products/{id}/deactivate`, `POST /api/products/{id}/reactivate` and `GET /api/products/{id}/changes`. A request may now wait a moment for another change **to the same product** to finish.

## How it's fixed
In `backend/app/catalog/service.py`, for `update_product` and `set_product_active`:
1. **Lock, then read.** Take the product's row lock before reading its current values. PostgreSQL: `SELECT … FOR UPDATE OF products` (the `OF` is needed because the category is joined), re-reading any copy already in the session. SQLite has no row locks and ignores `FOR UPDATE`, so there the transaction starts with `BEGIN IMMEDIATE`.
2. **Take the time after the lock**, as the later of the server's clock and the product's `updated_at`. Entries with the same time are already ordered by id, newest first (008).
- The lock must be released on every way out, including "nothing changed" and the error answers.

**Tried before writing this spec**, in a prototype outside the repo, on both databases:

| Case (PostgreSQL, 30 runs each) | Wrong today | With the lock only | With the lock and the time rule |
|---|---|---|---|
| Two names at once | 27 | 0 | 0 |
| Same name twice | 26 | 0 | 0 |
| Four edits and a deactivate | 30 | 0 | 0 |
| Two names, server clocks up to 40 ms off | 28 | 15 | 0 |

SQLite gave the same picture (15 runs each). The last row matters because staging can run 2 instances.

## UI
No screen changes. The History in the Edit product panel shows the corrected entries.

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
App: http://localhost:5173/catalog · API docs: http://localhost:8000/docs · SQL, from `backend/`: `uv run python -m sqlite3 cpq.db "<query>"`.

Swagger UI can't send two requests at once, so rows A1–A4 use the browser console. Open the app, open DevTools › Console and paste this once (it also works on staging, where it leaves the `TST-RACE-…` products behind):
```js
api = (method, url, body) => fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
race = async (tag, requests, times = 10) => {
  const result = { products: 0, wrong: 0, statuses: {}, entries: new Set() };
  for (let i = 0; i < times; i++) {
    const { body: p } = await api('POST', '/api/products', { sku: `TST-RACE-${tag}${i}`, name: 'QA start', category_id: 1 });
    const answers = await Promise.all(requests.map(([method, path, body]) => api(method, `/api/products/${p.id}${path}`, body)));
    answers.forEach((a) => (result.statuses[a.status] = (result.statuses[a.status] || 0) + 1));
    const now = (await api('GET', `/api/products/${p.id}`)).body;
    const items = (await api('GET', `/api/products/${p.id}/changes`)).body.items;
    const value = { sku: p.sku, name: p.name, category: p.category.name, is_active: 'true' };
    let right = items[0].changed_at === now.updated_at;
    for (const c of [...items].reverse()) { right &&= c.old_value === value[c.field]; value[c.field] = c.new_value; }
    right &&= value.sku === now.sku && value.name === now.name && value.category === now.category.name && value.is_active === String(now.is_active);
    result.products++; result.wrong += right ? 0 : 1; result.entries.add(items.length);
  }
  return JSON.stringify({ ...result, entries: [...result.entries] });
};
```
`wrong` counts the products whose entries don't chain or don't end at the stored values.

### API
| # | AC | Request | Expected status | Expected response |
|---|---|---|---|---|
| A1 | AC1, AC2 | Console: `await race('A', [['PATCH', '', {name: 'QA left'}], ['PATCH', '', {name: 'QA right'}]])` | 200 for all 20 | `{"products":10,"wrong":0,"statuses":{"200":20},"entries":[2]}` |
| A2 | AC3 | Console: `await race('B', [['PATCH', '', {name: 'QA same'}], ['PATCH', '', {name: 'QA same'}]])` | 200 for all 20 | `{"products":10,"wrong":0,"statuses":{"200":20},"entries":[1]}` |
| A3 | AC1, AC2, AC4 | Console: `await race('C', [['PATCH', '', {name: 'QA left'}], ['PATCH', '', {name: 'QA right'}], ['PATCH', '', {category_id: 2}], ['POST', '/deactivate']])` | 200 for all 40 | `{"products":10,"wrong":0,"statuses":{"200":40},"entries":[4]}` |
| A4 | AC4 | Console: `await race('D', [['POST', '/deactivate'], ['POST', '/deactivate']])` | 200 and 409, 10 of each | `{"products":10,"wrong":0,"statuses":{"200":10,"409":10},"entries":[1]}` |
| A5 | AC6 | `PATCH /api/products/5` `{"name":"Rack Server R740, 2x Xeon Silver, 128 GB"}` (the stored name) | 200 | `updated_at` equal to `created_at`; `GET /api/products/5/changes` has `total` 0 |
| A6 | AC6 (error cases) | `PATCH /api/products/5` `{"sku":"LIC-VPN-100"}`, then `PATCH /api/products/999` `{"name":"x"}`, then `PATCH /api/products/5` `{"name":"After the errors"}` | 409, 404, 200 | `SKU LIC-VPN-100 already exists`; `Product 999 not found`; the last one answers at once, so the errors left no lock behind |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC1, AC4 | A4 | `SELECT COUNT(*) FROM (SELECT old_value, LAG(new_value) OVER (PARTITION BY product_id, field ORDER BY changed_at, id) AS prev FROM product_changes) AS t WHERE prev IS NOT NULL AND old_value <> prev;` | `0`: no entry breaks the chain |
| S2 | AC2, AC5 | A4 | `SELECT COUNT(*) FROM products p WHERE EXISTS (SELECT 1 FROM product_changes c WHERE c.product_id = p.id) AND p.updated_at <> (SELECT MAX(c.changed_at) FROM product_changes c WHERE c.product_id = p.id);` | `0` |
| S3 | AC3, AC4 | A4 | `SELECT COUNT(*) FROM product_changes;` | `80` (20 + 10 + 40 + 10) |

### UI
| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC1, AC2 | After A1, open `http://localhost:5173/catalog?q=TST-RACE-A` and click any row | History has two Name entries. The lower one starts from `QA start`; the upper one starts from where the lower one ended and ends at the name shown in the Name field |
| U2 | AC6 | Open `/catalog/6/edit`, change Name to `NAS Appliance 24 TB, 4-bay, single` and save | Banner "Product STO-NAS-24T updated"; one new History entry `NAS Appliance 24 TB, 4-bay → NAS Appliance 24 TB, 4-bay, single` |

Afterwards run `uv run python -m app.seed --reset`.

## Definition of Done
- [ ] Backend fix implemented, matching the ACs (no migration, no API or UI change)
- [ ] pytest sends simultaneous requests on SQLite and on PostgreSQL (the Postgres tests run in CI), including clocks that differ; the tests fail without the fix. All of pytest and Vitest green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- **Warning a user that someone else changed the product** since they opened it. The last save still wins, silently (005).
- **Repairing History that is already wrong.** The lost step can't be known for sure, and the log is append-only (008).
- Categories and price books: they have no change history.
- A category deactivated at the same moment a product is moved into it.

## Decisions (by the human)
Approved with the spec on 2026-12-26:
1. **"Deactivate" and "Reactivate" follow the same rule as edits** (AC4), so a status change is never listed in the wrong order next to an edit.
2. **History entries that are already wrong stay as they are**, on staging too. A reseed clears them.

## Open questions
None.
