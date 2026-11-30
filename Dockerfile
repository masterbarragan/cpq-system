# syntax=docker/dockerfile:1
# One image: FastAPI API + Swagger + the built React app. SQLite by default, Postgres via DATABASE_URL.

# ---- Stage 1: build the frontend ----
FROM node:22-slim AS frontend
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- Stage 2: runtime ----
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.13.9 /uv /usr/local/bin/uv

# No CPQ_VERSION here: a build arg declared above a RUN rebuilds that layer whenever its value
# changes, so every commit would re-create the dependency layers (and ~67 MB in Artifact Registry).
ENV CPQ_STATIC_DIR=/app/frontend/dist \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    PATH="/app/backend/.venv/bin:${PATH}"

RUN groupadd --gid 10001 cpq && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin cpq

WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock backend/.python-version ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/alembic.ini ./
COPY backend/alembic ./alembic
COPY backend/app ./app
COPY --from=frontend /build/frontend/dist /app/frontend/dist
RUN chown cpq:cpq /app/backend

# Last, so a new version string does not invalidate the dependency layers.
ARG CPQ_VERSION=dev
ENV CPQ_VERSION=${CPQ_VERSION}

USER cpq
EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080} --proxy-headers --forwarded-allow-ips='*'"]
