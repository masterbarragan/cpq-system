---
description: Show every slice, its gate status, and what's waiting on the human
---

Read the frontmatter of every file in `docs/slices/` and show a table:

Group the slices by `epic`:

| Slice | Type (story/spike) | Title | Status | Jira | Depends on | Waiting on | Next command |

- `awaiting-review` (spike) → waiting on human → read `docs/spikes/NNN-*.md`, then `/approve`

- `draft` → waiting on human (Gate 1) → "approve spec NNN" or feedback
- `spec-approved` / `changes-requested` → waiting on Claude → `/build NNN`
- `in-progress` → Claude (it may have been interrupted, so check for partial work)
- `awaiting-uat` → waiting on human (Gate 2) → test using `docs/uat/NNN-*.md`, then `/approve` or `/revise`
- `uat-approved` → waiting on human (Gate 3) → confirm the commit
- `committed` → done

Below the table, say whether the API (:8000) and frontend (:5173) are currently running. Don't change anything.
