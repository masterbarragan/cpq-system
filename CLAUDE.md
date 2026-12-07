# CPQ System — Configure, Price, Quote

Standalone CPQ web app. **MVP scope: product catalog + pricing engine.**
Configuration rules, quotes, approvals and PDF export are explicitly *out of scope* until the MVP is approved.

## Stack

| Layer     | Tech |
|-----------|------|
| Frontend  | React 18 + TypeScript, Vite, TanStack Query, React Router. **StyleX** (`@stylexjs/unplugin` for Vite) for styling and tokens, **react-aria-components** for components (Table, Form, Select, Switch, Tooltip). Fonts are self-hosted via `@fontsource/manrope` + `@fontsource/dm-mono`. Decided in spike 001. Not Tailwind + shadcn. |
| Backend   | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic |
| DB        | SQLite for local dev (`backend/cpq.db`); keep SQL portable to PostgreSQL |
| Tooling   | `uv` (Python deps), `ruff` (lint+format), `npm` (frontend) |
| Tests     | `pytest` (backend), Vitest + Testing Library + `vitest-axe` (frontend). **No Playwright/E2E in this project**: E2E belongs to standalone QA (see Workflow). |

## Repository and CI

- Code lives on GitHub: `masterbarragan/cpq-system` (private, GitHub Free). GitLab is a fallback until slice 013 retires it.
- CI/CD is GitHub Actions in `.github/workflows/` (`ci.yml`, `staging-reseed.yml`, `keepalive.yml`). A push to `main` deploys staging, keyless through GCP Workload Identity Federation.
- GitHub access goes through the **`gh` CLI**, authenticated by the human. There is no GitHub MCP server.
- Free-plan limits, accepted: no Environments, no branch protection or rulesets, no required status checks. Anyone with write access can push to `main` and that deploys, so keep collaborators to the team. A red check does not block a merge; the deploy gate is `needs:` inside the run. The real lock on GCP is the OIDC attribute condition (this repo id, `refs/heads/main`).

## Layout

```
backend/
  app/
    main.py            # FastAPI app, routers mounted under /api
    catalog/           # products, options, price books: models, schemas, router, service
    pricing/           # PURE pricing engine — no DB, no HTTP (see rules below)
    db.py
  alembic/
  tests/
frontend/
  src/
    api/               # typed API client (one file per backend router)
    features/catalog/
    features/pricing/
    components/        # shared UI
docs/
  slices/              # one spec file per slice or spike: NNN-short-name.md (source of truth for workflow state)
  uat/                 # UAT checklists handed to the human / QA
  spikes/              # spike findings + recommendation
spikes/                # throwaway spike prototypes (never imported by the app)
```

## Commands

```powershell
# backend (from backend/)
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8000     # API + Swagger UI at http://localhost:8000/docs
uv run pytest
uv run ruff check . ; uv run ruff format --check .

# frontend (from frontend/)
npm install
npm run dev                                          # http://localhost:5173 (proxies /api -> :8000)
npm run test
npm run lint ; npm run typecheck
```

## Domain rules (non-negotiable)

- **Money is never a float.** Python: `Decimal`; DB: `Numeric(18, 4)`; API: string-encoded decimals; frontend: format only, never do pricing math in the UI.
- Every price carries a **currency** (ISO 4217). No implicit currency conversion.
- Rounding happens **once**, at the final line total, `ROUND_HALF_UP` to the currency's minor units. Intermediate steps keep full precision.
- **`backend/app/pricing/` is a pure function core**: input = product/price-book data + quantity + context; output = a `PriceBreakdown` (waterfall of every step: list price → each adjustment with reason → net). No DB access, no I/O, 100% unit-tested. Services load data and call it.
- The breakdown is always returned to the UI — users must be able to see *why* a price is what it is.
- **Precision display:** money is shown with the currency's minor units (2 decimals, 0 for JPY). Full-precision intermediate values appear on hover **and** keyboard focus, never only via `title`.
- Catalog entities are soft-deleted / deactivated, never hard-deleted (historical quotes will reference them later).

## Look & feel

- The UI must look **original**, not like a stock template. Avoid the default Tailwind + shadcn look, the stock Material/Ant Design look, and generic "admin dashboard" templates.
- **Look chosen: "D2 · Graphite Blue"** from the design canvas (https://claude.ai/artifact/P6eVGsyo9TbWKFKHX2JdxP, artboard `GraphiteBlue`). It is dark first, uses Manrope + DM Mono, has rounded panels and pill shapes, a blue accent `#6FA8FF`, rose errors, and a numbered workflow stepper as the top navigation.
- **Decision record** (spike 001, approved 2026-11-23):
  - **Framework:** StyleX + react-aria-components.
  - **Tokens:** `defineVars` in `frontend/src/design/tokens.stylex.ts`, and `createTheme` for the light theme and comfortable density in `frontend/src/design/themes.ts`. The spike's versions are in `spikes/001-design/stylex-aria/src/`.
  - **Fonts:** Manrope for the UI, DM Mono for SKUs and numbers.
  - **Dark palette:**

    | Role | Hex |
    |---|---|
    | Background | `#0B1220` |
    | Surface | `#141D30` |
    | Border | `#27344F` |
    | Text | `#EEF3FB` |
    | Muted text | `#A5B3CC` |
    | Accent | `#6FA8FF` |
    | Text on accent | `#061430` |

  - **Light palette:** page `#EAF0F9`, white panels, accent `#2159D1`, text `#0F1B33`.
  - **`borderControl`:** inputs, selects and secondary buttons use this token, `#5E7396` dark / `#6E81A3` light, for WCAG 1.4.11.
  - **Theme classes** sit on `<html>`, so popovers inherit them.
- **`docs/design/style-guide.md` is the reference for every screen.** All screens use its tokens and patterns. No one-off colours, spacing or fonts.
- Original never means less usable: accessible (keyboard, focus states, contrast AA), dense enough for back-office work, and numbers right-aligned in tabular figures.

## Glossary

- **Product** — sellable item with a SKU. **Option** — add-on attached to a product.
- **Price book** — named list of prices per product, per currency, with validity dates.
- **Adjustment** — a pricing step (discount %, discount amount, volume tier, markup).
- **Volume tier** — quantity-range-based unit price or discount.
- **Slice** — a thin vertical feature (DB → API → UI → tests) that can be demoed and QA-tested on its own. One slice = one Jira Story.
- **Spike** — a timeboxed investigation that produces a decision, not shippable code. One spike = one Jira Spike.

---

## Workflow: human-in-the-loop (READ THIS EVERY SESSION)

The human is the **man in the middle**. Claude orchestrates subagents, but **must stop and wait at each gate**. Never skip a gate, never self-approve, never treat "looks fine" from a subagent as human approval.

Work is done in **slices**. Every slice passes all gates:

```
 /spec ──► GATE 1: spec approval ──► /build ──► GATE 2: UAT in the UI ──► /approve ──► GATE 3: commit
                ▲                                    │
                └──────────── /revise ◄──────────────┘   (feedback loops back)
```

| Gate | What the human sees | Claude must not… |
|------|---------------------|------------------|
| **1 — Spec** | `docs/slices/NNN-*.md`: user story, acceptance criteria, API contract, UI sketch, out-of-scope | write any app code before `status: spec-approved` |
| **2 — UAT** | running app (frontend + API), `docs/uat/NNN-*.md` checklist with URLs, sample data, and expected results | call a slice "done"; it is only `awaiting-uat` |
| **3 — Commit** | summary of changes, test results | `git commit` before the human runs `/approve` |

Every slice — including backend-only ones like the pricing engine — ends at Gate 2 with something the human can click: the React UI when it exists, otherwise Swagger UI at `/docs` with ready-to-paste request bodies.

### Slice status (frontmatter `status:` in the slice file)

`draft` → `spec-approved` → `in-progress` → `awaiting-uat` → `uat-approved` → `committed`
(`changes-requested` can follow `awaiting-uat`; it goes back to `in-progress`)

Only the human's command changes a status to `spec-approved` or `uat-approved`.

**Spikes** skip QA and UAT: `draft` → `spec-approved` → `in-progress` → `awaiting-review` (the human reads `docs/spikes/NNN-*.md`) → `uat-approved` → `committed`. Spike code is throwaway, lives under `spikes/`, and is never merged into `backend/` or `frontend/`.

### Slice size

A slice should be buildable and reviewable in one sitting: ≤ ~1 entity or 1 pricing rule type, its API, its screen, its tests. If a spec grows beyond that, split it.

### Subagents (`.claude/agents/`)

| Agent | Role |
|-------|------|
| `cpq-analyst` | Writes slice specs and acceptance criteria. No code. |
| `backend-dev` | FastAPI, SQLAlchemy, Alembic, pricing engine + pytest. |
| `frontend-dev` | React screens, API client, Vitest. |
| `code-reviewer` | Read-only review against this file's rules; reports, doesn't fix. |

**QA is a standalone activity, outside this project.** Claude never runs or delegates to QA agents here, and this repo contains no Playwright/E2E tests. Standalone QA tests each slice independently from its documentation: the QA test steps at API / SQL / UI level in `docs/slices/NNN-*.md` and the UAT checklist in `docs/uat/NNN-*.md`. **QA test steps never go into Jira.**
Within this project:
- **Dev agents** ship pytest and Vitest tests, including `vitest-axe` checks.
- **The orchestrating session** writes the Gate 2 UAT checklist `docs/uat/NNN-*.md` from the spec's QA steps (URLs, steps, expected results) for the human.

The main session orchestrates; subagents do not talk to each other. Pass each one the slice file path; the slice file is the shared contract.

### Jira

- Site: `masterbarragan.atlassian.net` · cloudId `9c06cd3f-e11b-4b24-8a8c-ef4e19f3434b` · project **`PLAY`**. Use the Atlassian MCP tools.
- **One ticket = one vertical slice, and it's complete.** A Story ticket covers DB → API → UI → tests and is **fully testable by QA on its own**. Never split a slice into tickets by layer (no "Backend" / "Frontend" tickets). If a slice is too big for one ticket, split it into thinner vertical slices instead.
- **Epic = the feature** the human asked for in `/spec` (e.g. "Product catalog"). It groups the slices that `/spec` produced.
- **Story = one slice file** (`docs/slices/NNN-*.md`, `type: story`). Its description holds:
  1. the user story
  2. all acceptance criteria, verbatim
  3. Definition of Done: backend + UI + migrations + pytest/Vitest tests green, review passed, UAT approved. Standalone QA runs separately.
  4. `Spec: docs/slices/NNN-*.md`

  The QA test steps (**API**, **Backend / SQL**, **UI**, for every AC) live **only in the docs**: the spec's "QA test steps" section and the UAT checklist. The ticket has no "QA test steps" section, not even a pointer to them. Never copy them into a ticket's description or comments.
- **Spike = the only exception** (`type: spike`). It's a timeboxed investigation that answers a question (e.g. "which PDF library", "how to model tiered pricing") and is not QA-tested. Its deliverable is a findings doc in `docs/spikes/NNN-*.md` with a recommendation. It's created with the **Spike** issue type (id `10009`) and summary `Spike: …`. Its description: the question, the timebox, and the expected output.
- Summaries: `[CPQ-NNN] <slice title>`. Labels: `cpq`, `slice-NNN`. Every Story/Spike has the Epic as its parent.
- **Tickets are created only after Gate 1 approval**, never for a `draft` spec. The spec file is the source of truth; Jira mirrors its user story and ACs, not its QA steps.
- **README.md "Slices ↔ Jira" table:** one row per slice (slice, type, title, epic, Jira key, depends on, status). The commands keep it in sync with the frontmatter.
- Frontmatter keys after creation: `jira: PLAY-13` (the slice's own ticket) and `jira_epic: PLAY-12`.
- Status sync (find transitions with `listJiraIssueTransitions`):
  - `/build` start → ticket In Progress
  - Gate 2 → comment the QA/UAT checklist path on the ticket
  - `/revise` → feedback as a comment, ticket back to In Progress
  - `/approve` → the commit hash as a comment
    - **Story:** stays open (not Done) until standalone QA passes on the deployed staging app. The human moves it to Done after QA.
    - **Spike:** Done.
  - Epic → Done once all its tickets are Done (after QA), never just because its slices are committed
  - If Jira is unreachable, carry on and tell the human what didn't sync.

### Commands (`.claude/commands/`)

`/spec <idea>` · `/build <slice>` · `/revise <slice> <feedback>` · `/approve <slice>` · `/status` · `/run-app`

## Conventions

- API routes: `/api/<resource>` plural nouns, JSON, Pydantic schemas separate from ORM models.
- Every schema change gets an Alembic migration. Never edit an applied migration.
- Backend: type hints everywhere, `ruff` clean. Frontend: strict TS, no `any`.
- Tests ship in the same slice as the code. A slice with failing tests never reaches Gate 2.
- Seed data lives in `backend/app/seed.py` and must make every UAT checklist runnable.
