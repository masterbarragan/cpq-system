---
description: Apply the human's UAT feedback to a slice, re-test, and return to Gate 2
argument-hint: <slice id> <feedback>
---

Input: $ARGUMENTS  (the first token is the slice id, the rest is the human's feedback)

1. Set the slice `status: changes-requested`, then `in-progress`. Append the feedback under a `## UAT feedback — round N` heading in the slice file so there's a history.
2. Classify each feedback item:
   - **Bug / doesn't meet an AC** → fix it.
   - **Changes or adds requirements** → update the spec's acceptance criteria first and show the human the diff. If it's significant, stop for Gate 1 again.
   - **Out of scope** → suggest a new slice via `/spec` and don't build it now.
   - **Jira:** add the feedback as a comment on the slice's ticket (`jira:`) and move it back to In Progress. If ACs changed, update the ACs in the ticket description after the human has seen the diff. QA test steps stay in the docs, never in Jira. Out-of-scope items become new slices with their own tickets, via `/spec`.
3. Route fixes to **backend-dev** and/or **frontend-dev**, then re-run pytest and Vitest yourself, update the UAT checklist (marking the rows that changed), and put every new or changed row into the spec's QA test steps too, then **code-reviewer**. No QA agents: QA is standalone.
4. Restart or refresh the running app and confirm the affected screen renders.
5. Set `status: awaiting-uat` (and update the Status cell in the README.md "Slices ↔ Jira" table) and present what changed per feedback item, plus the rows of the UAT checklist to re-test.

**🛑 GATE 2 — STOP HERE** again and wait for `/approve` or another `/revise`.
