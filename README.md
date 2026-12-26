# CPQ System

A standalone Configure, Price, Quote web app. The MVP covers the **product catalog** and the **pricing engine**.

- **Stack:** React 18 + TypeScript + StyleX + react-aria-components on the frontend; FastAPI + SQLAlchemy + Alembic on SQLite on the backend.
- **Rules and workflow:** see [CLAUDE.md](CLAUDE.md).
- **Look and components:** see [docs/design/style-guide.md](docs/design/style-guide.md).

## Staging

- **Repository:** https://github.com/masterbarragan/cpq-system (private).
- **URL:** https://cpq-staging-160000359021.us-east4.run.app (Swagger UI at `/docs`). Deployed from `main` by GitHub Actions (`.github/workflows/ci.yml`) to Cloud Run, with Supabase Postgres.
- **Team-only:** there is no login and anyone with the URL can change the data. Do not share it outside the team. To restore the sample data: Actions › **staging reseed** › Run workflow (branch `main`).
- Setup, reseed, Data API step, backup and pause handling: [docs/deploy/staging.md](docs/deploy/staging.md).

## Slices ↔ Jira

Each slice spec in [`docs/slices/`](docs/slices/) is the source of truth, and its Jira ticket mirrors it. Jira project: [PLAY](https://masterbarragan.atlassian.net/jira/software/projects/PLAY).

| Slice | Type | Title | Epic | Jira | Depends on | Status |
|---|---|---|---|---|---|---|
| [001](docs/slices/001-spike-design-system.md) | Spike | Implement the chosen D2 Graphite Blue look in StyleX + React Aria and lock the design tokens | Design system ([PLAY-48](https://masterbarragan.atlassian.net/browse/PLAY-48)) | [PLAY-49](https://masterbarragan.atlassian.net/browse/PLAY-49) | – | committed |
| [002](docs/slices/002-view-product-list.md) | Story | View the product list (app skeleton + catalog table from the DB) | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-52](https://masterbarragan.atlassian.net/browse/PLAY-52) | 001 | committed |
| [003](docs/slices/003-search-sort-filter-products.md) | Story | Search, sort and filter the product list | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-53](https://masterbarragan.atlassian.net/browse/PLAY-53) | 001, 002 | committed |
| [004](docs/slices/004-create-product.md) | Story | Create a product | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-54](https://masterbarragan.atlassian.net/browse/PLAY-54) | 001, 002 | committed |
| [005](docs/slices/005-edit-product.md) | Story | Edit a product's SKU, name and category | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-56](https://masterbarragan.atlassian.net/browse/PLAY-56) | 001, 002, 004, 007 | committed |
| [006](docs/slices/006-deactivate-reactivate-product.md) | Story | Deactivate and reactivate a product (soft delete) | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-57](https://masterbarragan.atlassian.net/browse/PLAY-57) | 001, 002, 005 | committed |
| [007](docs/slices/007-manage-categories.md) | Story | Manage product categories (list, create, rename, deactivate/reactivate) | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-55](https://masterbarragan.atlassian.net/browse/PLAY-55) | 001, 002, 004 | committed |
| [008](docs/slices/008-product-change-log.md) | Story | Product change log (History in the edit panel) | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-58](https://masterbarragan.atlassian.net/browse/PLAY-58) | 001, 002, 005, 006, 007 | committed |
| [009](docs/slices/009-spike-cloud-run-supabase.md) | Spike | Can Cloud Run reach Supabase Postgres through both poolers, with the Data API closed to anonymous access? | Online deployment ([PLAY-60](https://masterbarragan.atlassian.net/browse/PLAY-60)) | [PLAY-61](https://masterbarragan.atlassian.net/browse/PLAY-61) | – | committed |
| [010](docs/slices/010-single-container-and-postgres.md) | Story | Run the whole app from one container, on SQLite or Postgres | Online deployment ([PLAY-60](https://masterbarragan.atlassian.net/browse/PLAY-60)) | [PLAY-63](https://masterbarragan.atlassian.net/browse/PLAY-63) | 001, 002, 009 | committed |
| [011](docs/slices/011-deploy-catalog-to-staging.md) | Story | Deploy the catalog to staging via GitLab CI | Online deployment ([PLAY-60](https://masterbarragan.atlassian.net/browse/PLAY-60)) | [PLAY-64](https://masterbarragan.atlassian.net/browse/PLAY-64) | 009, 010 | committed |
| [012](docs/slices/012-move-repo-and-ci-to-github.md) | Story | Move the repo to GitHub and deploy staging with GitHub Actions | Online deployment ([PLAY-60](https://masterbarragan.atlassian.net/browse/PLAY-60)) | [PLAY-68](https://masterbarragan.atlassian.net/browse/PLAY-68) | 011 | committed |
| [013](docs/slices/013-retire-gitlab.md) | Story | Retire GitLab after the first green GitHub deploy | Online deployment ([PLAY-60](https://masterbarragan.atlassian.net/browse/PLAY-60)) | [PLAY-69](https://masterbarragan.atlassian.net/browse/PLAY-69) | 012 | committed |
| [014](docs/slices/014-spike-exact-money-storage.md) | Spike | How do we store, return and display Numeric(18, 4) money exactly, on SQLite and on Postgres? | Price books ([PLAY-91](https://masterbarragan.atlassian.net/browse/PLAY-91)) | [PLAY-92](https://masterbarragan.atlassian.net/browse/PLAY-92) | – | committed |
| [015](docs/slices/015-view-price-book-list.md) | Story | View the price book list (names, validity dates, status) | Price books ([PLAY-91](https://masterbarragan.atlassian.net/browse/PLAY-91)) | [PLAY-93](https://masterbarragan.atlassian.net/browse/PLAY-93) | 001, 002 | committed |
| [016](docs/slices/016-create-price-book.md) | Story | Create a price book | Price books ([PLAY-91](https://masterbarragan.atlassian.net/browse/PLAY-91)) | [PLAY-94](https://masterbarragan.atlassian.net/browse/PLAY-94) | 001, 002, 015 | committed |
| [017](docs/slices/017-view-price-book-prices.md) | Story | View the prices of a price book (currencies, Money and exact-value display) | Price books ([PLAY-91](https://masterbarragan.atlassian.net/browse/PLAY-91)) | [PLAY-95](https://masterbarragan.atlassian.net/browse/PLAY-95) | 001, 002, 014, 015 | committed |
| [018](docs/slices/018-add-price.md) | Story | Add a price to a price book | Price books ([PLAY-91](https://masterbarragan.atlassian.net/browse/PLAY-91)) | [PLAY-96](https://masterbarragan.atlassian.net/browse/PLAY-96) | 001, 002, 014, 015, 017 | committed |
| [019](docs/slices/019-change-price.md) | Story | Change a price in a price book | Price books ([PLAY-91](https://masterbarragan.atlassian.net/browse/PLAY-91)) | [PLAY-97](https://masterbarragan.atlassian.net/browse/PLAY-97) | 001, 002, 014, 015, 017, 018 | spec-approved |
| [020](docs/slices/020-deactivate-reactivate-price.md) | Story | Deactivate and reactivate a price (soft delete) | Price books ([PLAY-91](https://masterbarragan.atlassian.net/browse/PLAY-91)) | [PLAY-98](https://masterbarragan.atlassian.net/browse/PLAY-98) | 001, 002, 014, 015, 017, 019 | spec-approved |
| [021](docs/slices/021-edit-price-book.md) | Story | Edit a price book's name and validity dates | Price books ([PLAY-91](https://masterbarragan.atlassian.net/browse/PLAY-91)) | [PLAY-99](https://masterbarragan.atlassian.net/browse/PLAY-99) | 001, 002, 015, 016, 017 | spec-approved |
| [022](docs/slices/022-deactivate-reactivate-price-book.md) | Story | Deactivate and reactivate a price book (soft delete) | Price books ([PLAY-91](https://masterbarragan.atlassian.net/browse/PLAY-91)) | [PLAY-100](https://masterbarragan.atlassian.net/browse/PLAY-100) | 001, 002, 015, 017, 021 | spec-approved |
| [023](docs/slices/023-look-up-price.md) | Story | Look up the list price of a product in a price book on a date | Price books ([PLAY-91](https://masterbarragan.atlassian.net/browse/PLAY-91)) | [PLAY-101](https://masterbarragan.atlassian.net/browse/PLAY-101) | 001, 002, 014, 015, 017 | spec-approved |
| [024](docs/slices/024-keep-new-product-draft.md) | Story | Ask before a row click discards an unsaved new product | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-86](https://masterbarragan.atlassian.net/browse/PLAY-86) | 004, 005, 006 | committed |
| [025](docs/slices/025-keep-unsaved-product-edit.md) | Story | Ask before a row click discards unsaved changes to a product | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-87](https://masterbarragan.atlassian.net/browse/PLAY-87) | 005, 006, 008, 024 | committed |
| [026](docs/slices/026-keep-unsaved-category-input.md) | Story | Ask before a row click discards unsaved category input | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-103](https://masterbarragan.atlassian.net/browse/PLAY-103) | 007, 024 | spec-approved |
| [027](docs/slices/027-reject-invisible-name-characters.md) | Story | Reject invisible and direction characters in names | Price books ([PLAY-91](https://masterbarragan.atlassian.net/browse/PLAY-91)) | [PLAY-104](https://masterbarragan.atlassian.net/browse/PLAY-104) | 004, 005, 007, 016 | spec-approved |
| [028](docs/slices/028-show-times-in-local-time.md) | Story | Show times in the user's local time instead of UTC | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-105](https://masterbarragan.atlassian.net/browse/PLAY-105) | 005, 008 | spec-approved |
| [029](docs/slices/029-rounded-prices-not-announced-as-buttons.md) | Story | Stop announcing rounded prices as buttons to screen readers | Price books ([PLAY-91](https://masterbarragan.atlassian.net/browse/PLAY-91)) | [PLAY-106](https://masterbarragan.atlassian.net/browse/PLAY-106) | 017 | spec-approved |
| [030](docs/slices/030-simultaneous-edits-keep-history-right.md) | Story | Keep History right when changes to a product arrive at the same time | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-102](https://masterbarragan.atlassian.net/browse/PLAY-102) | 005, 006, 008 | spec-approved |
| [031](docs/slices/031-step-counts-recover-after-outage.md) | Story | Bring the step counts back once the API answers again | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-74](https://masterbarragan.atlassian.net/browse/PLAY-74) | 003, 007, 015, 017 | spec-approved |
| [032](docs/slices/032-refuse-changes-from-other-sites.md) | Story | Refuse changes sent from other websites | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-90](https://masterbarragan.atlassian.net/browse/PLAY-90) | 004, 005, 006, 007, 016 | spec-approved |

**Build order for the catalog:** 002 → 003 → 004 → 007 → 005 → 006 → 008 → 024 → 025 → 026. 028 (needs 005 and 008), 030 (needs 005, 006 and 008), 031 (needs 003, 007, 015 and 017) and 032 (needs 004, 005, 006, 007 and 016) can be built at any time. Categories (007) come before editing (005), so the edit form can hide inactive categories.

**Build order for online deployment:** 009 (done) → 010 → 011 (done, on GitLab) → 012 (move to https://github.com/masterbarragan/cpq-system and GitHub Actions) → 013 (retire GitLab).

**Build order for price books:** 014 (spike) → 015 → 016 → 017 → 018 → 019 → 020 → 021 → 022 → 023. 015 and 016 store no money, so they can be built while the spike runs. 027 needs only 016 and the catalog, so it can be built at any time. 029 needs only 017, so it can also be built at any time.

**Not yet specced:** the Pricing epic. Prices live only in price books; the notes are in [docs/backlog/price-books-notes.md](docs/backlog/price-books-notes.md).

> The workflow commands keep this table in sync with the slice frontmatter: `/spec` adds rows on approval, and `/build`, `/revise` and `/approve` update the Status column.
