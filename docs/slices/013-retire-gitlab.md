---
id: 013
type: story
epic: Online deployment
title: Retire GitLab after the first green GitHub deploy
status: committed
approved_on: 2026-12-21
jira: PLAY-69
jira_epic: PLAY-60
depends_on: [012]
---

## User story
As **the owner of the CPQ project**, I want the old GitLab project and its access to GCP shut down once GitHub Actions has deployed staging green, so that there is exactly one repository and one deploy path to staging, nothing can deploy from a stale copy, and the GitLab history stays readable as an archive.

This slice adds no business feature and changes no app code, schema or screen. It removes things:
- **GCP:** the GitLab WIF provider `gitlab` and its `workloadIdentityUser` binding on `cpq-ci-deployer`; the pool's display name becomes neutral.
- **Repo:** `.gitlab-ci.yml` is deleted (it stays in history); docs stop describing GitLab as current.
- **GitLab (human, in the GitLab UI):** pause the keep-alive schedule, archive the project. **Archive, never delete**: the archived project keeps the 011 pipeline history (e.g. #3124204929) that Jira and slice 011 reference.

It is QA-testable on its own: after it, GitHub still deploys and reseeds, GitLab can no longer run anything or receive pushes, and only GitHub can deploy to GCP. The standalone QA project's own provider `gitlab-cpq-qa` (PLAY-89) stays: it can only reseed staging.

## Preconditions (before `/build 013`)
1. Slice 012 is **committed** and its first `main` run of `CI` deployed staging green (012 AC2: `/api/health` `version` = a GitHub-run 8-char SHA).
2. At least one **scheduled** (event `schedule`, not manual) `keepalive` run on GitHub is green (012 U19). This proves the GitHub cron fires before the GitLab one is paused, so the Supabase project never goes 7 days without traffic.
3. No GitLab pipeline is running or pending (GitLab › Build › Pipelines).

## UAT phases
Removing the provider and the GitLab UI steps are not commits, so they happen in **Phase 1** (during the build, before `/approve`): the GCP commands are run by the owner (or by the build session with the owner's explicit go-ahead), the GitLab steps by the owner. Deleting `.gitlab-ci.yml` and the doc changes are a commit, so their checks are **Phase 2** (after `/approve 013` and the push).

## Acceptance criteria
- **AC1 (preconditions proven):** Given the 012 deploy and keep-alive, Then before anything is removed:
  - the latest `CI` run on `main` is `success` and `GET $S/api/health` `version` equals its 8-char head SHA
  - `keepalive` has ≥ 1 green run with event `schedule`
  - _Coverage: API A1, A2 · SQL S1 (staging schema at head) · UI U1_
- **AC2 (only GitHub can deploy; cpq-qa can only reseed):** Given the commands in the Contract, Then:
  - the `roles/iam.workloadIdentityUser` binding for `principalSet://iam.googleapis.com/projects/160000359021/locations/global/workloadIdentityPools/cpq-gitlab/attribute.project_path/masterbarragan/cpq-system` is removed from `cpq-ci-deployer`; the GitHub principalSet binding remains and is the only `workloadIdentityUser` member
  - provider `gitlab` is deleted: `providers list` (default view) shows only `github` and `gitlab-cpq-qa`, both `ACTIVE`; `--show-deleted` shows `gitlab` as `DELETED` (GCP keeps it for 30 days, then purges it; within those 30 days `undelete` is the rollback)
  - the pool `cpq-gitlab` keeps its id (ids can't be renamed) and gets display name **`CPQ CI`**
  - `cpq-ci-deployer`'s other roles, the other service accounts (including `cpq-qa-reseeder` and its binding), secrets and Cloud Run resources are unchanged; still 0 user-managed keys
  - GitHub still authenticates afterwards: a `staging reseed` run on `main` is green, and "Re-run all jobs" on the latest `main` `CI` run is green (same SHA, so `version` is unchanged)
  - _Coverage: API A3, A4 · gcloud S2, S3, S4, S10 (SQL n/a: IAM state, no table) · SQL S5 (data after the reseed) · UI U2, U3, U4_
- **AC3 (GitLab can run nothing and accepts no pushes; history stays readable):** Given the owner's GitLab steps (Contract, in that order), Then on https://gitlab.com/masterbarragan/cpq-system:
  - the project description reads `Moved to https://github.com/masterbarragan/cpq-system (archived <date>)`
  - pipeline schedule "staging keep-alive" is **inactive** (paused, not deleted)
  - the project is **archived**: the banner "This project is archived. Its data is read-only." shows; `git push` to it is rejected
  - the repository, merge requests and the 011 pipelines (#3124204929, #3124294728) are still viewable
  - the project's visibility stays **public** (owner's decision, 2026-12-21)
  - no GitLab pipeline is created after the project is archived
  - _Coverage: API A5, A6 · git S6 (SQL n/a: GitLab state, no table) · UI U5, U6, U7_
- **AC4 (repo cleanup, and the cleanup itself runs nothing):**
  - `.gitlab-ci.yml` is deleted from `main` (still in history: `git show ad9df28:.gitlab-ci.yml` works)
  - the local clone has no `gitlab` remote (`git remote -v` lists only `origin` → GitHub)
  - the 013 commit touches only non-code paths (`.gitlab-ci.yml`, `*.md`, `docs/`), so by 012 AC5 it creates **no** `CI` run, and staging `version` is unchanged
  - _Coverage: API A7, A8 · git S7, S8 (SQL n/a) · UI U8_
- **AC5 (docs):**
  - `docs/deploy/staging.md`: the GitLab blocks of 1.5 and 1.6 (marked "retired in 013" by 012) are replaced by one short "History: GitLab (slice 011, retired in 013)" note in 1.6 with the retirement date and the 30-day rollback (`gcloud iam workload-identity-pools providers undelete gitlab …`, re-add the binding, unarchive the GitLab project, bring it up to date); the pool is described as `cpq-gitlab` (display name `CPQ CI`); the `gitlab-cpq-qa` section (PLAY-89) stays
  - `README.md` and `CLAUDE.md`: no GitLab mention except, in the README, the "Build order for online deployment" history line and the titles of slices 011 and 013 in the table
  - slice 011, its UAT, slices/spike 009 and 010: untouched (they keep 012's pointer)
  - _Coverage: API: n/a (documentation) · git S9 · UI U9_

## Decisions
1. **Order: prove GitHub first, then retire.** AC1 is a gate inside the slice, not just a frontmatter dependency, because the keep-alive cron must have fired at least once on GitHub before the GitLab one stops.
2. **Delete the GitLab provider, not just disable it.** `delete` keeps it recoverable for 30 days (`undelete`), which is the rollback window; after that only cpq-qa's own provider remains besides GitHub's. Binding removed first, so even an undeleted provider grants nothing until the binding is re-added on purpose.
3. **Archive, never delete the GitLab project.** Slice 011 and Jira PLAY-64 link GitLab pipelines; the archive keeps them viewable. GitLab CI/CD variables are left as they are (none is secret, and the archived project can't run pipelines).
4. **Pause, not delete, the GitLab schedule**, before archiving (an archived project's settings are read-only). **CI/CD stays on** (owner, 2026-12-21): per GitLab's source, turning it off denies `read_build`, which would hide the 011 pipelines this slice wants to keep viewable. Archiving already stops new pipelines, and the GCP access is gone.
5. **Keep the pool id `cpq-gitlab`.** Pool ids are immutable; recreating the pool would change `GCP_WIF_PROVIDER` and the principalSet for no gain. Only the display name changes.
6. **Keep `gitlab-cpq-qa`** (owner, 2026-12-21). It was added by PLAY-89 after this spec was approved. It uses a separate service account that can only run the seed job, so it is not a deploy path.
7. **The GitLab project stays public** (owner, 2026-12-21), knowing that the archived code and docs, including the staging URL, are readable without a login.

## Contract

### GCP (owner, or the build session with the owner's go-ahead; Phase 1)
```bash
P=cpq-project-515816; PN=160000359021
# 1. Binding first, then the provider
gcloud iam service-accounts remove-iam-policy-binding cpq-ci-deployer@$P.iam.gserviceaccount.com \
  --role=roles/iam.workloadIdentityUser --project $P \
  --member="principalSet://iam.googleapis.com/projects/$PN/locations/global/workloadIdentityPools/cpq-gitlab/attribute.project_path/masterbarragan/cpq-system"
gcloud iam workload-identity-pools providers delete gitlab --location=global --workload-identity-pool=cpq-gitlab --project $P --quiet
# 2. Neutral display name
gcloud iam workload-identity-pools update cpq-gitlab --location=global --project $P --display-name="CPQ CI"
```
Rollback within 30 days: `gcloud iam workload-identity-pools providers undelete gitlab --location=global --workload-identity-pool=cpq-gitlab --project $P`, then re-add the binding (`add-iam-policy-binding`, same member). Full steps, including GitLab's outdated `main`: `docs/deploy/staging.md` 1.6.

### GitLab UI (owner, Phase 1, in this order)
1. **Description:** Settings › General › Naming, description, topics › Project description = `Moved to https://github.com/masterbarragan/cpq-system (archived <YYYY-MM-DD>)` › Save changes.
2. **Pause the schedule:** Build › Pipeline schedules › "staging keep-alive" › Edit (pencil) › untick **Activated** › Save changes. (Don't delete it.)
3. **Archive:** Settings › General › Advanced › **Archive project** › Archive project › confirm.

### Repo (commit, Phase 2)
- delete `.gitlab-ci.yml`
- `docs/deploy/staging.md`, `README.md`, `CLAUDE.md` per AC5
- local: `git remote remove gitlab`

### API
No new endpoints, no workflow change. Staging contracts as in 012.

## Pricing examples
Not applicable: no pricing behaviour.

## Data model changes
None.

## UI
No product UI change. QA uses the GitLab, GitHub and GCP web UIs and the existing staging app.

## QA test steps

**Setup**
- `$GH` = `masterbarragan/cpq-system`; `$S` = `https://cpq-staging-160000359021.us-east4.run.app` (team-only); `$GL` = `masterbarragan%2Fcpq-system` (URL-encoded GitLab path).
- Tools: `gh`, `git`, `gcloud` (project `cpq-project-515816`), `curl.exe` in PowerShell. GitLab REST calls need a GitLab personal access token with `read_api` in `$env:GLT` (QA's own; delete it after QA).
- `\|` inside a table command is an escaped `|`: remove the backslash if you copy from the raw file.
- SQL: Supabase Dashboard › project › SQL Editor.
- **Reseed before the data checks:** GitHub › Actions › **staging reseed** › Run workflow › `main`.

### API
| # | AC | Phase | Request (method, URL, body) | Expected status | Expected response (key fields) |
|---|---|---|---|---|---|
| A1 | AC1 | 1 | `gh api "repos/$GH/actions/runs?branch=main&event=push&per_page=1" --jq '.workflow_runs[0] \| {name, head_sha, conclusion}'`; `curl.exe -s $S/api/health` | 200 / 200 | `CI`, `success`; health `version` = `head_sha[0:8]` |
| A2 | AC1 | 1 | `gh run list -R $GH --workflow keepalive --event schedule --limit 1 --json conclusion,createdAt` | (exit 0) | one entry, `success` |
| A3 | AC2 | 1 (after GCP commands) | `gh workflow run "staging reseed" -R $GH --ref main`, wait, `gh run list -R $GH --workflow "staging reseed" --limit 1 --json conclusion`; then `curl.exe -s $S/api/products`; error case `curl.exe -s -i $S/api/does-not-exist` | 200 / 404 | `success`; `total` 10, `items[0].sku` `CAB-CAT6A-50` / `{"detail":"Not Found"}` JSON |
| A4 | AC2 | 1 | `gh run rerun <latest main CI run id> -R $GH`, wait, `gh run view <id> -R $GH --json conclusion,jobs --jq '.conclusion, (.jobs[] \| [.name, .conclusion] \| @tsv)'`; `curl.exe -s $S/api/health` | (exit 0) / 200 | `success`, `release:staging` `success`; `version` unchanged from A1 |
| A5 | AC3 | 1 | `curl.exe -s -H "PRIVATE-TOKEN: $env:GLT" "https://gitlab.com/api/v4/projects/$GL"` (look at `archived`, `description`); `curl.exe -s -H "PRIVATE-TOKEN: $env:GLT" "https://gitlab.com/api/v4/projects/$GL/pipeline_schedules"`; then the same project URL without the token; error case `curl.exe -s -i "https://gitlab.com/api/v4/projects/$GL/pipeline_schedules/1" -H "PRIVATE-TOKEN: invalid"` | 200 / 200 / 200 / 401 | `"archived":true`, description starts `Moved to https://github.com/`; schedule "staging keep-alive" `"active":false`; without the token: 200 with the public fields only (the project is public, decision 7) |
| A6 | AC3 | 2 (after 2026-12-26 11:00 UTC, when the paused schedule would have run) | `curl.exe -s -H "PRIVATE-TOKEN: $env:GLT" "https://gitlab.com/api/v4/projects/$GL/pipelines?per_page=1"` | 200 | the newest pipeline's `created_at` is before the project was archived (on 2026-12-21 the newest was #3227884447, created 11:10 UTC) |
| A7 | AC4 | 2 | `gh api repos/$GH/contents/.gitlab-ci.yml?ref=main` | 404 | `"message":"Not Found"` |
| A8 | AC4 | 2 | `gh api repos/$GH/commits/<013 commit SHA>/check-runs --jq .total_count`; `curl.exe -s $S/api/health` | 200 / 200 | `0`; `version` unchanged from A1 |

### Backend / SQL (and gcloud / git where SQL doesn't apply)
SQL applies only to staging data (S1, S5). IAM, GitLab and repo state have no table to query, so those rows use `gcloud` or `git`, as stated.

| # | AC | Phase / after | Query or command (exact) | Expected rows / values |
|---|---|---|---|---|
| S1 | AC1 | 1 | SQL: `SELECT version_num FROM alembic_version;` | exactly 1 row: `0004` (head of the deployed commit `8bc31a28`) |
| S2 | AC2 | 1 | gcloud: `gcloud iam workload-identity-pools providers list --location=global --workload-identity-pool=cpq-gitlab --project cpq-project-515816 --format='value(name.basename(),state)'`; same with `--show-deleted` | `github ACTIVE` and `gitlab-cpq-qa ACTIVE`; with `--show-deleted`: also `gitlab DELETED` |
| S3 | AC2 | 1 | gcloud: `gcloud iam service-accounts get-iam-policy cpq-ci-deployer@cpq-project-515816.iam.gserviceaccount.com --project cpq-project-515816 --format=json` | `roles/iam.workloadIdentityUser` has exactly one member: `principalSet://…/cpq-gitlab/attribute.repository/masterbarragan/cpq-system`; no `attribute.project_path` member |
| S10 | AC2 | 1 | gcloud: `gcloud iam service-accounts get-iam-policy cpq-qa-reseeder@cpq-project-515816.iam.gserviceaccount.com --project cpq-project-515816 --format=json` | exactly one member, for `roles/iam.workloadIdentityUser`: `principalSet://…/cpq-gitlab/attribute.project_id/89565368` (unchanged) |
| S4 | AC2 | 1 | gcloud: `gcloud iam workload-identity-pools describe cpq-gitlab --location=global --project cpq-project-515816 --format='value(displayName,state)'`; `foreach ($sa in 'cpq-ci-deployer','cpq-runtime','cpq-migrator','cpq-qa-reseeder') { gcloud iam service-accounts keys list --iam-account "$sa@cpq-project-515816.iam.gserviceaccount.com" --managed-by=user --project cpq-project-515816 }` | `CPQ CI	ACTIVE`; no keys |
| S5 | AC2 | 1 (A3) | SQL: `SELECT (SELECT COUNT(*) FROM categories), (SELECT COUNT(*) FROM products), (SELECT COUNT(DISTINCT sku) FROM products), (SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE c.id IS NULL);` | `7 \| 10 \| 10 \| 0` |
| S6 | AC3 | 1 | git: in any clone, `git push https://gitlab.com/masterbarragan/cpq-system.git HEAD:refs/heads/qa-archived-probe ; $LASTEXITCODE` | rejected (message says the project is archived / read-only, or "You are not allowed to push code to this project"); exit code not `0`; no branch created |
| S7 | AC4 | 2 | git: `git fetch origin ; git ls-tree origin/main --name-only \| Select-String '^\.gitlab-ci\.yml$'`; `git show ad9df28:.gitlab-ci.yml \| Select-Object -First 1` | no match; `# CPQ pipeline (slice 011). See docs/deploy/staging.md.` |
| S8 | AC4 | 2 | git: `git remote -v`; `git show --stat --format= <013 commit SHA>` | only `origin` → `https://github.com/masterbarragan/cpq-system.git`; the commit lists only `.gitlab-ci.yml`, `README.md`, `CLAUDE.md`, `docs/…` |
| S9 | AC5 | 2 | git: `git grep -n -i 'gitlab' -- README.md CLAUDE.md docs/deploy/staging.md` | README: only the build-order history line and the table rows of slices 011 and 013; CLAUDE.md: none; staging.md: the "History: GitLab" note with the date and the rollback commands, the pool id `cpq-gitlab`, the `gitlab-cpq-qa` provider (PLAY-89), and the slice 011 evidence in section 9. Nothing describes GitLab as a current deploy path |

### UI
| # | AC | Phase | Steps (click-by-click, exact URL) | Expected on screen |
|---|---|---|---|---|
| U1 | AC1 | 1 | `https://github.com/$GH/actions` › **CI** latest `main` run; then **keepalive** › filter "Event: schedule" | CI run all green; at least one green scheduled keepalive run |
| U2 | AC2 | 1 | GCP Console › IAM & Admin › Workload Identity Federation | pool display name "CPQ CI" (id `cpq-gitlab`); two providers, `github` and `gitlab-cpq-qa`, both Enabled; no `gitlab` in the list |
| U3 | AC2 | 1 | IAM & Admin › Service accounts › `cpq-ci-deployer` › Principals with access | one `Workload Identity User` principal set, the GitHub one; Keys tab: none |
| U4 | AC2 | 1 | After A3: open `$S/catalog` | "10 products"; row 1 `CAB-CAT6A-50` "Cat6A Patch Cable, 50-pack"; `SRV-EDGE-02` and `UPS-3KVA-RM` "Inactive" |
| U5 | AC3 | 1 | Open `https://gitlab.com/masterbarragan/cpq-system` | archived banner ("This project is archived. Its data is read-only."); description `Moved to https://github.com/masterbarragan/cpq-system (archived <date>)` |
| U6 | AC3 | 1 | Open `https://gitlab.com/masterbarragan/cpq-system/-/pipelines/3124204929`, then the same URL with `3124294728`, and Code › Repository › Commits | both 011 pipelines and their jobs still show (read-only); the newest commit on GitLab's `main` is still `ad9df280`, as at the 012 freeze |
| U7 | AC3 | 1 | Open `https://gitlab.com/masterbarragan/cpq-system/-/pipeline_schedules` | "staging keep-alive" listed as inactive (if GitLab hides this page on an archived project, A5 is the evidence) |
| U8 | AC4 | 2 | `https://github.com/$GH` file list on `main`; then Actions › "All workflows" | no `.gitlab-ci.yml`; no run for the 013 commit |
| U9 | AC5 | 2 | Open `docs/deploy/staging.md` and `README.md` on `https://github.com/$GH` | the AC5 content; the History note shows the date and the rollback steps |

## Automated tests (shipped in this slice)
None new. No app or workflow code changes. The existing pytest and Vitest suites are not run by the 013 commit (docs-only by 012 AC5); A4's re-run exercises them once more on the deployed SHA.

## Definition of Done
- [ ] GCP binding + provider removed and pool renamed; GitLab steps done by the owner; `.gitlab-ci.yml` deleted and docs updated, matching the contract
- [ ] pytest and Vitest (incl. `vitest-axe` a11y checks) green in A4's re-run. There is no Playwright here; E2E is standalone QA.
- [ ] GitHub reseed and deploy re-run green **after** the GitLab provider was removed
- [ ] code-reviewer: PASS
- [ ] Human UAT approved

## Out of scope
- Deleting the GitLab project, its CI/CD variables, or the GitLab account.
- Recreating or renaming the WIF pool id.
- Migrating GitLab issues, merge requests, wiki or pipeline history to GitHub.
- Anything 012 covers (workflows, variables, GitHub provider) and any app, schema or Cloud Run change.
- Purging the deleted provider before GCP's 30-day window ends.

## Open questions
None. Resolved by the human at Gate 1 (2026-11-29):
1. **GitHub repo:** `masterbarragan/cpq-system`.
2. **Epic:** reuse **Online deployment** (PLAY-60).
3. **GCP removal commands:** run by the build session only after the owner's explicit go-ahead in chat; output pasted into this file's build notes.
4. **GitLab CI/CD variables:** left as they are (not secret, unusable in an archived project).

## Build notes
**Spec amended 2026-12-21, with the owner's approval in chat:** AC2, AC3, AC5, decisions 2, 4, 6 and 7, the GitLab UI steps, and QA rows A5, A6, S1, S2, S4, S9, S10 (new), U2 and U5–U7. Reasons: cpq-qa got its own provider in the pool after Gate 1 (PLAY-89), the GitLab project turned out to be public, staging is now at migration `0004`, and the review found that turning CI/CD off would hide the 011 pipelines, so that step was dropped.

**Preconditions, checked 2026-12-21 before any removal:** latest `main` `CI` run 50100221875 `success` at `8bc31a28`, equal to the staging health `version`; `keepalive` green on schedule every day from 12 to 20 December; no GitLab or GitHub run in progress.

**GCP removal, run by the build session with the owner's go-ahead, 2026-12-21 15:27 UTC:**
```
$ gcloud iam service-accounts remove-iam-policy-binding cpq-ci-deployer@… (project_path principalSet)
Updated IAM policy for serviceAccount [cpq-ci-deployer@cpq-project-515816.iam.gserviceaccount.com].
$ gcloud iam workload-identity-pools providers delete gitlab …
Deleted workload identity pool provider [gitlab].
$ gcloud iam workload-identity-pools update cpq-gitlab … --display-name="CPQ CI"
Updated workload identity pool [cpq-gitlab].

$ providers list --show-deleted
github         ACTIVE
gitlab         DELETED   (purged 2027-01-20T15:27:40Z)
gitlab-cpq-qa  ACTIVE
```
A snapshot taken before and after (project IAM policy, 5 service account policies and their keys, secret names, Cloud Run services and jobs) differs only by the removed binding.

**Proof after the removal, 2026-12-21:** `CI` run 50100221875 re-run (attempt 2): all 5 jobs `success`, pytest 290 passed (0 skipped), Vitest 233 passed, staging `version` still `8bc31a28`. `staging reseed` run 50835007746: `success`; `/api/products` `total` 10, first SKU `CAB-CAT6A-50`; unknown API path returns 404 JSON.

**GitLab steps, done by the owner 2026-12-21:** checked afterwards by the build session: description set, schedule inactive, archived banner shown, both 011 pipelines and their jobs viewable, `main` still `ad9df280`, newest pipeline still #3227884447, push refused (`git push --dry-run`: "You can't push code to an archived project.", 403).
