---
description: Migrate, seed, and start the API and frontend so the human can test in the UI
---

1. Backend (in `backend/`): `uv sync`, `uv run alembic upgrade head`, `uv run python -m app.seed`.
2. Start both servers with the browser pane's `preview_start`, using the configurations in `.claude/launch.json` (`api` on :8000, `web` on :5173). Don't use a blocking shell command.
3. Check `http://localhost:8000/api/health` responds and the frontend loads. Check the server logs for errors.
4. Report:
   - App: http://localhost:5173
   - API docs (Swagger): http://localhost:8000/docs
   - the UAT checklist of the slice currently `awaiting-uat`, if there is one
