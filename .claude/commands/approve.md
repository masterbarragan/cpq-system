---
description: Record the human's UAT approval for a slice and pass Gate 3 (commit)
argument-hint: <slice id>
---

Slice: $ARGUMENTS

This command is the human's approval. Only ever run it when the human typed it. Never run it on your own initiative.

1. Check that the slice `status` is `awaiting-uat`, or `awaiting-review` for a spike. If it isn't, stop and explain.
   For a **spike**, skip step 2 and commit only `docs/spikes/` and `spikes/`. For the **design spike**, first record the human's chosen option in CLAUDE.md (the Stack row and "Look & feel"), and have frontend-dev write `docs/design/style-guide.md`. Commit those too.
2. Run the full test suite one last time (pytest and Vitest; this project has no Playwright, E2E is standalone QA). If anything fails, **don't** commit. Report it and set `status: changes-requested`.
3. Set `status: uat-approved` and add `approved_on: <today's date>` to the frontmatter.
4. If the folder isn't a git repo yet, ask the human whether to `git init`.
5. Show the human `git status` and a proposed commit message:
   ```
   feat(slice-NNN): <title>

   <2–4 bullet summary>
   Spec: docs/slices/NNN-*.md · UAT: docs/uat/NNN-*.md
   ```
   **🛑 GATE 3:** ask for a final "yes" before committing. On yes: stage the slice's files explicitly (never `git add -A` without checking), commit, then set `status: committed` and update the slice's Status cell in the README.md "Slices ↔ Jira" table. Include README.md in the commit. Comment the commit hash on the slice's Jira ticket (`jira:`).
   - **Story:** **don't** move it to Done. It stays in its current status, because standalone QA still has to test it on the deployed staging app. The comment says "Committed in `<hash>`; stays open until standalone QA passes on staging." Only the human moves a story to Done, after QA passes.
   - **Spike:** move it to Done. Spikes aren't QA-tested.
   - **Epic:** never moved to Done by this command. It closes once all its tickets are Done.
6. Suggest the next slice: the next `draft`/`spec-approved` one in `docs/slices/`, or a `/spec` idea that follows from this one.
