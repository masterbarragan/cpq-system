---
description: Split a feature into vertical-slice specs (one complete, QA-testable Jira Story each, plus any spikes), stop at Gate 1, then create the Jira tickets on approval
argument-hint: <feature idea, or an existing slice id to rework>
---

Feature idea / slice: $ARGUMENTS

1. Delegate to the **cpq-analyst** subagent: give it the idea above and tell it to read CLAUDE.md and `docs/slices/` first, then split the feature into vertical slices (plus any spikes).
2. Once it returns, read every file yourself and check:
   - each `type: story` is a **complete vertical slice** (data + API + UI + tests). Reject any slice cut by layer and send it back.
   - each story has QA test steps that a QA engineer could run with only the spec and the running app, **covering all three levels for every AC** (they stay in the spec and never go into Jira):
     - **API**: the exact request (method, URL, JSON body, ready to paste into Swagger UI at `http://localhost:8000/docs` or into curl), the expected status code, and the key response fields, including the price breakdown where there is one. Include at least one error case (validation 422 or not found 404).
     - **Backend / SQL**: the exact `SELECT` queries to run against the dev DB (`sqlite3 backend/cpq.db`), and the rows and values expected after the action. This checks persistence: decimals stored exactly, currency set, soft-delete flags, no orphan rows.
     - **UI**: click-by-click steps at an exact URL with seed data, and the exact values expected on screen (formatted prices, the breakdown, empty and error states).
   - Send a story back to cpq-analyst if any AC is missing one of the three levels. The only allowed omission is UI for a story that has no screen, and that has to be stated explicitly.
   - the MVP boundary, thin slices, concrete pricing numbers, and that `depends_on` forms a sensible order
   - spikes have a clear question, a timebox, and list the slices they unblock
3. Present to the human:
   - **Epic**: the feature name
   - an ordered table of tickets: `NNN | Story/Spike | title | depends on | 1-line summary`
   - for each story: its acceptance criteria, verbatim, the API contract in brief, and a coverage line per AC (e.g. `AC1: API ✓ SQL ✓ UI ✓`)
   - the open questions, as a numbered list

**🛑 GATE 1 — STOP HERE.** Don't write any application code, and don't create any Jira issues yet. Ask the human to either:
- answer the questions or request changes (you update the specs and present them again), or
- approve by saying "approve spec NNN" (or "approve all" for the whole epic).

## On approval (only for the files the human approved)
1. Set `status: spec-approved` in each approved file's frontmatter.
2. In Jira project `PLAY`, following CLAUDE.md → Jira:
   - **Epic**: reuse it if another slice of the same `epic` already has `jira_epic`; otherwise create it.
   - **Story** for each `type: story`, with the Epic as parent. Description: user story, ACs verbatim, Definition of Done, spec path. **No "QA test steps" section in the ticket**, not even a pointer.
   - **Spike** (issue type id `10009`) for each `type: spike`, with the Epic as parent. Description: question, timebox, expected output.
   - labels `cpq` and `slice-NNN` on every issue
   - if a file already has `jira:`, **update** that issue instead of creating a duplicate
   - create in dependency order, and add "is blocked by" links between tickets for any `depends_on`
3. Write `jira:` and `jira_epic:` into each file's frontmatter, and add or update each slice's row in the **README.md "Slices ↔ Jira" table** (slice, type, title, epic, Jira key, depends on, status).
4. Show the created issues with links (`https://masterbarragan.atlassian.net/browse/<KEY>`), and say which `/build NNN` comes first. That's the first item with no unfinished dependencies, which is often a spike.
