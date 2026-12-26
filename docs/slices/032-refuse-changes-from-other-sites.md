---
id: 032
type: story
epic: Product catalog
title: Refuse changes sent from other websites
status: spec-approved
jira: PLAY-90
jira_epic: PLAY-51
depends_on: [004, 005, 006, 007, 016]
---

## User story
As a **catalog manager**, I want the app to refuse changes sent by other websites, so that a page I happen to visit can't change products or categories through my browser.

Origin: bug PLAY-90. Any web page can deactivate or reactivate a product through a visitor's browser, and a category too. The app has no login, so nothing else stops it.

## Acceptance criteria
A **change** is any `/api` request that isn't `GET`, `HEAD` or `OPTIONS`. **Another site** is any address other than the app's own, including a subdomain or another port.

- **AC1 (products):** Given an active product, When another site sends `POST /api/products/{id}/deactivate`, Then the answer is 403 and the product stays active, with no `deactivated_at` and no History entry. The same goes for `reactivate` on an inactive product.
- **AC2 (every change):** The same 403 answers every other change from another site: creating and editing products, creating, renaming, deactivating and reactivating categories, and creating price books. Endpoints added later are covered without extra code.
- **AC3 (the check comes first):** The 403 comes before any other check, so an unknown id or an invalid body from another site also gets 403. The body is always `{"detail": "Requests from other sites are not allowed"}`.
- **AC4 (the app still works):** Creating, editing, deactivating and reactivating work as before in the app (locally through the dev server, and on staging) and in Swagger UI.
- **AC5 (tools still work):** A change with neither an `Origin` nor a `Sec-Fetch-Site` header, as sent by curl, scripts and API tests, works as before.
- **AC6 (reading is unchanged):** `GET` requests answer as before, whatever their origin, and still carry no `access-control-*` headers. `OPTIONS` still answers 405.
- **AC7 (categories):** Given an active category, When another site sends `POST /api/categories/{id}/deactivate`, Then the answer is 403 and the category stays active, with no `deactivated_at`. The same goes for `reactivate` on an inactive category, and for creating or renaming a category: none is added and no name changes. In the app, all four keep working.

## Data model changes
None.

## API contract
No new endpoints. Every `/api` change can now also answer:

`403` `{"detail": "Requests from other sites are not allowed"}`

**The rule**, in one middleware in `backend/app/main.py` (or a small module it uses), for changes only:

| The request has | Allowed when |
|---|---|
| `Sec-Fetch-Site` | it is `same-origin` or `none` (`none` means the user started it, not a page) |
| no `Sec-Fetch-Site`, but `Origin` | the host and port in `Origin` equal the `Host` header; `null` is refused |
| neither | always: it didn't come from a web page in a current browser |

- `Sec-Fetch-Site` is read first because the browser sets it and a page can't change it. The local dev server also needs this: it rewrites `Host` to `localhost:8000` while `Origin` stays `http://localhost:5173`.
- Only the host and port are compared, not `http`/`https`, because Cloud Run ends HTTPS before the app.
- There is no list of allowed sites to configure.

**This is not a login.** Someone who can reach the app can still change data with the app itself or with a tool such as curl.

## UI
None. No screen, text or request of the app changes.

**Tried before writing this spec:** the rule was put in front of a copy of the app. A page on another address sent the requests of AC1 with `fetch` and with a plain HTML form, and all got 403 with the data unchanged. The same changes sent from the app's own page through the dev server, and from the Swagger UI page, worked.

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

Swagger UI can't send another `Origin`, so the API steps use `curl.exe` in PowerShell. Seed data used: product 1 `CAB-CAT6A-50` (active), product 4 `SRV-EDGE-02` (inactive), category 5 `Services` (active), category 7 `Power` (active). Run in this order: A1–A12, S1–S2, A13–A14, S4, A15, then U1–U4, S3, U5–U6, S5.

### API
Start each command with `curl.exe -i -X <method> <url>` and add the headers with `-H`. "Refused" means 403 with `{"detail": "Requests from other sites are not allowed"}`.

| # | AC | Request (base `http://localhost:8000/api`) | Headers | Expected |
|---|---|---|---|---|
| A1 | AC1 | `POST /products/1/deactivate` | `Origin: https://evil.example`, `Content-Type: application/x-www-form-urlencoded` | Refused |
| A2 | AC1 | `POST /products/4/reactivate` | `Origin: https://evil.example`, `Content-Type: text/plain` | Refused |
| A3 | AC1 | `POST /products/1/deactivate` | `Sec-Fetch-Site: cross-site` | Refused |
| A4 | AC1 | `POST /products/1/deactivate` | `Sec-Fetch-Site: same-site` | Refused |
| A5 | AC1 | `POST /products/1/deactivate` | `Origin: null` | Refused |
| A6 | AC2, AC7 | `POST /categories/5/deactivate`, then `POST /categories/5/reactivate` | `Origin: https://evil.example` | Refused, both |
| A7 | AC2, AC3, AC7 | `POST /products`, `POST /categories`, `POST /price-books`, `PATCH /products/1`, `PATCH /categories/5`, each with `-d "{}"` | `Origin: https://evil.example`, `Content-Type: application/json` | Refused, all five (not 422) |
| A8 | AC3 | `POST /products/999/deactivate` | `Origin: https://evil.example` | Refused (not 404) |
| A9 | AC6 | `GET /products/1` | `Origin: https://evil.example` | 200, `is_active` true, `deactivated_at` null, no `access-control-*` header |
| A10 | AC6 | `OPTIONS /products/1/deactivate` | `Origin: https://evil.example`, `Access-Control-Request-Method: POST` | 405, no `access-control-*` header |
| A11 | AC5 | `POST /products/999/deactivate` | none | 404, as before |
| A12 | AC4 | `POST /products/999/deactivate` | `Origin: http://localhost:8000` | 404: the app's own address passes the check |
| A13 | AC5, AC7 | `POST /categories/7/deactivate` (prepares A14) | none | 200, `is_active` false |
| A14 | AC7 | `POST /categories/7/reactivate` | `Origin: https://evil.example`, `Content-Type: text/plain` | Refused |
| A15 | AC5, AC7 | `POST /categories/7/reactivate` (restores the data) | none | 200, `is_active` true, `deactivated_at` null |

### Backend / SQL
| # | AC | After step | Query | Expected |
|---|---|---|---|---|
| S1 | AC1 | A12 | `SELECT id, is_active, deactivated_at IS NULL FROM products WHERE id IN (1, 4);` | `(1, 1, 1)` and `(4, 0, 0)`: nothing changed |
| S2 | AC1, AC2, AC7 | A12 | `SELECT (SELECT COUNT(*) FROM products), (SELECT COUNT(*) FROM categories), (SELECT COUNT(*) FROM categories WHERE is_active = 1), (SELECT COUNT(*) FROM price_books), (SELECT COUNT(*) FROM product_changes);` | `(10, 7, 7, 6, 0)` |
| S3 | AC4 | U4 | `SELECT product_id, COUNT(*) FROM product_changes GROUP BY product_id;` | `(6, 2)` and `(7, 1)`: only the app's and Swagger UI's changes. Product 1 has none |
| S4 | AC7 | A14 | `SELECT id, name, is_active, deactivated_at IS NULL FROM categories WHERE id IN (5, 7);` | `(5, 'Services', 1, 1)` and `(7, 'Power', 0, 0)`: `Services` was never changed, and `Power` is still inactive |
| S5 | AC7 | U6 | `SELECT id, name, is_active, deactivated_at IS NULL FROM categories WHERE id IN (5, 7);` | `(5, 'Services', 1, 1)` and `(7, 'Power', 1, 1)` |

### UI
| # | AC | Steps | Expected on screen |
|---|---|---|---|
| U1 | AC1 | Open `http://127.0.0.1:8000/docs`. For the browser, `127.0.0.1` and `localhost` are two different sites. In DevTools › Console run `await fetch('http://localhost:8000/api/products/1/deactivate', {method: 'POST', mode: 'no-cors'})`. Then open `http://localhost:5173/catalog` | DevTools › Network shows 403 for the request. In the catalog, `CAB-CAT6A-50` is still "Active" |
| U2 | AC4 | On `http://localhost:5173/catalog`, open `STO-NAS-24T`, deactivate it, then reactivate it | Both work; the product ends "Active" and History shows both changes |
| U3 | AC4 | Create the category `TST Own site` in Categories, then the price book `TST Own site` in Price books | Both are created and listed |
| U4 | AC4 | On `http://localhost:8000/docs`, run `POST /api/products/{product_id}/deactivate` with `product_id` 7 | 200, `is_active` false |
| U5 | AC7 | Repeat U1 with `await fetch('http://localhost:8000/api/categories/5/deactivate', {method: 'POST', mode: 'no-cors'})`. Then open `http://localhost:5173/catalog/categories` | DevTools › Network shows 403 for the request. `Services` is still "Active" |
| U6 | AC4, AC7 | On `http://localhost:5173/catalog/categories`, rename `TST Own site` (from U3) to `TST Own site 2`. Then deactivate `Power` and reactivate it | All three work; `Power` ends "Active" |

On staging, for U1 and U5 use the console of `https://example.com` and the staging address, with a QA product and a QA category.

**Clean up:** run the seed command again.

## Definition of Done
- [ ] Backend implemented, matching the ACs (no migration, no frontend change)
- [ ] pytest covers AC1–AC7, including one test that goes through every `/api` change route of the app, so a new endpoint can't miss the rule; the existing Vitest suite stays green. There is no Playwright here; E2E is standalone QA.
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- A login or user permissions.
- Limits on how many requests someone can send.
- Refusing reads from other sites. The browser already hides those answers from other sites, because the app sends no `access-control-*` headers.
- Other security headers (such as one that stops other sites from showing the app in a frame).

## Decisions (by the human)
Approved with the spec on 2026-12-26:
1. **Cover every change, not only product deactivate and reactivate** (AC2). QA cases CPQ-98, CPQ-141 and CPQ-321 expect 422 for some requests from another site and will need 403.
2. **Requests with neither header stay allowed** (AC5), so curl, scripts and the API tests keep working.

Added on 2026-12-26, after the approval, at the human's request:
3. **Categories get their own criterion and QA steps** (AC7), at the same level as products. The rule itself doesn't change: AC2 already covered them.

## Open questions
None.
