# Spike 009 only. Build context is a staged dir (see deploy.sh) with backend/ and spike files.
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 BACKEND_DIR=/app/backend PYTHONPATH=/app:/app/backend
WORKDIR /app
RUN pip install --no-cache-dir "alembic>=1.20.1" "fastapi>=0.165.0" "sqlalchemy>=2" "uvicorn>=0.54.0" "psycopg[binary]>=3.2"
COPY backend/app /app/backend/app
COPY backend/alembic /app/backend/alembic
COPY backend/alembic.ini /app/backend/alembic.ini
COPY spike_app /app/spike_app
COPY run_migration.py /app/run_migration.py
CMD ["sh", "-c", "uvicorn spike_app.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
