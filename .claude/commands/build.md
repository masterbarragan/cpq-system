---
description: Build an approved slice end to end (backend → frontend → tests + UAT checklist → review), start the app, and stop at Gate 2 (UAT)
argument-hint: <slice id, e.g. 001>
---

Slice: $ARGUMENTS

## 0. Pre-check
Find `docs/slices/$ARGUMENTS-*.md`. If its `status` isn't `spec-approved` or `changes-requested`, **stop** and tell the human. Spec approval comes first (Gate 1). Otherwise set `status: in-progress`.

Also check that every slice in `depends_on` is `committed`. If one isn't, stop and say which.

**Jira:** move the slice's ticket (`jira:`) to In Progress. The ticket stays in progress for every step below, because one ticket covers the whole vertical slice. If the slice has no `jira:` key, ask the human whether to create it first, as in `/spec` → "On approval".

**If `type: spike`:** skip steps 1–6 and do this instead:
1. Delegate the investigation to the most fitting dev agent: backend-dev for data or pricing questions, frontend-dev for UI questions. Any prototype code goes in `spikes/NNN-*/` only, and must respect the timebox.
2. Have it write `docs/spikes/NNN-*.md`: options, evidence, a recommendation, and the proposed changes to dependent slice specs.
   For the **design spike**, frontend-dev works in its "Design spike mode", and you show the human the screenshots of each option side by side. Start each prototype with `preview_start` too, so the human can click through them.
3. Set `status: awaiting-review`, comment the findings path on the Jira ticket, and present the recommendation.
4. **🛑 STOP:** the human reviews the findings. On approval, run `/approve NNN`, then re-run `/spec` on the affected slices if they need updating.

## 1. Backend
Delegate to **backend-dev** with the slice path. Wait for green pytest + ruff. If it reports a contract deviation, stop and bring it to the human.

## 2. Frontend
If the slice has a UI section, delegate to **frontend-dev** with the slice path and the backend report. Wait for green lint, typecheck and tests.

## 3. Tests + UAT checklist (no QA agents)
QA is standalone and outside this project (see CLAUDE.md), so **don't run or delegate to any QA agent**. Instead:
- Run the full suite yourself: backend `uv run pytest` and `uv run ruff check .`; frontend `npm run test`, `npm run lint` and `npm run typecheck`. If anything fails, send the exact output back to the responsible dev agent and repeat until green. Give up after 3 loops and report to the human.
- Check that every AC is covered by at least one pytest or Vitest test, and list any AC that has only manual QA steps.
- Write the UAT checklist `docs/uat/$ARGUMENTS-*.md` from the spec's QA steps: URLs, seed data, click-by-click steps, expected results, and a ✅/❌ column.
- Every check you add beyond the spec's QA steps (a review finding, a rule added during the build, an edge case) also goes into the spec's **QA test steps**, in the same table and format, with the next free number. The spec stays the source of truth for QA steps. They are never copied to Jira.

## 4. Review
Delegate to **code-reviewer**. On `BLOCK`, send the blockers to the responsible dev agent, then re-run step 3 and the review. Give up after 2 loops and report.

## 5. Bring up the app
Run the steps from `/run-app`: migrate, seed, start the API on :8000 and the frontend on :5173. Open the UI page from the UAT checklist in the browser pane and take one screenshot to confirm it actually renders. Leave the servers running.

## 6. Hand off
Set `status: awaiting-uat`, and update the slice's Status cell in the README.md "Slices ↔ Jira" table. Comment on the slice's Jira ticket: "Ready for QA/UAT, checklist: docs/uat/…, app: http://localhost:5173/…". Don't put QA test steps in the ticket, in the description or a comment: they stay in the spec and the checklist. If the build changed an AC, update the ACs in the description. Present:
- what was built (3–5 bullets)
- test results per suite + review verdict (and any nits that weren't fixed)
- **the UAT checklist path** and its URLs
- known limitations / deviations

**🛑 GATE 2 — STOP HERE.** Don't commit, and don't call the slice done. Ask the human to go through the UAT checklist in the UI and then run either:
- `/approve $ARGUMENTS`, or
- `/revise $ARGUMENTS <what's wrong>`
