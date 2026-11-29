# CPQ System

A standalone Configure, Price, Quote web app. The MVP covers the **product catalog** and the **pricing engine**.

- **Stack:** React 18 + TypeScript + StyleX + react-aria-components on the frontend; FastAPI + SQLAlchemy + Alembic on SQLite on the backend.
- **Rules and workflow:** see [CLAUDE.md](CLAUDE.md).
- **Look and components:** see [docs/design/style-guide.md](docs/design/style-guide.md).

## Staging

- **Repository:** https://github.com/masterbarragan/cpq-system (private). GitLab stays as a fallback until slice 013.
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
| [004](docs/slices/004-create-product.md) | Story | Create a product | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-54](https://masterbarragan.atlassian.net/browse/PLAY-54) | 001, 002 | spec-approved |
| [005](docs/slices/005-edit-product.md) | Story | Edit a product's SKU, name and category | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-56](https://masterbarragan.atlassian.net/browse/PLAY-56) | 001, 002, 004, 007 | spec-approved |
| [006](docs/slices/006-deactivate-reactivate-product.md) | Story | Deactivate and reactivate a product (soft delete) | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-57](https://masterbarragan.atlassian.net/browse/PLAY-57) | 001, 002, 005 | spec-approved |
| [007](docs/slices/007-manage-categories.md) | Story | Manage product categories (list, create, rename, deactivate/reactivate) | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-55](https://masterbarragan.atlassian.net/browse/PLAY-55) | 001, 002, 004 | spec-approved |
| [008](docs/slices/008-product-change-log.md) | Story | Product change log (History in the edit panel) | Product catalog ([PLAY-51](https://masterbarragan.atlassian.net/browse/PLAY-51)) | [PLAY-58](https://masterbarragan.atlassian.net/browse/PLAY-58) | 001, 002, 005, 006, 007 | spec-approved |
| [009](docs/slices/009-spike-cloud-run-supabase.md) | Spike | Can Cloud Run reach Supabase Postgres through both poolers, with the Data API closed to anonymous access? | Online deployment ([PLAY-60](https://masterbarragan.atlassian.net/browse/PLAY-60)) | [PLAY-61](https://masterbarragan.atlassian.net/browse/PLAY-61) | – | committed |
| [010](docs/slices/010-single-container-and-postgres.md) | Story | Run the whole app from one container, on SQLite or Postgres | Online deployment ([PLAY-60](https://masterbarragan.atlassian.net/browse/PLAY-60)) | [PLAY-63](https://masterbarragan.atlassian.net/browse/PLAY-63) | 001, 002, 009 | committed |
| [011](docs/slices/011-deploy-catalog-to-staging.md) | Story | Deploy the catalog to staging via GitLab CI | Online deployment ([PLAY-60](https://masterbarragan.atlassian.net/browse/PLAY-60)) | [PLAY-64](https://masterbarragan.atlassian.net/browse/PLAY-64) | 009, 010 | committed |
| [012](docs/slices/012-move-repo-and-ci-to-github.md) | Story | Move the repo to GitHub and deploy staging with GitHub Actions | Online deployment ([PLAY-60](https://masterbarragan.atlassian.net/browse/PLAY-60)) | [PLAY-68](https://masterbarragan.atlassian.net/browse/PLAY-68) | 011 | committed |
| [013](docs/slices/013-retire-gitlab.md) | Story | Retire GitLab after the first green GitHub deploy | Online deployment ([PLAY-60](https://masterbarragan.atlassian.net/browse/PLAY-60)) | [PLAY-69](https://masterbarragan.atlassian.net/browse/PLAY-69) | 012 | spec-approved |

**Build order for the catalog:** 002 → 003 → 004 → 007 → 005 → 006 → 008. Categories (007) come before editing (005), so the edit form can hide inactive categories.

**Build order for online deployment:** 009 (done) → 010 → 011 (done, on GitLab) → 012 (move to https://github.com/masterbarragan/cpq-system and GitHub Actions) → 013 (retire GitLab). 012 needs the GitHub repo, the GCP GitHub provider and the repository variables first.

**Not yet specced:** the Price books and Pricing epics. Prices live only in price books; the notes are in [docs/backlog/price-books-notes.md](docs/backlog/price-books-notes.md).

> The workflow commands keep this table in sync with the slice frontmatter: `/spec` adds rows on approval, and `/build`, `/revise` and `/approve` update the Status column.
