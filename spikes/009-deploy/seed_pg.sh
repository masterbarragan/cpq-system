#!/bin/sh
# Runs the repo's real seed against DATABASE_URL (transaction pooler). Usage: sh seed_pg.sh [--reset]
set -a; . ./.env; set +a
SPIKE=$(pwd)
CPQ_DATABASE_URL=$("$SPIKE/.venv/Scripts/python.exe" -c "import sys; sys.path.insert(0,'.'); from spike_app.dbutil import normalise_url; import os; print(normalise_url(os.environ['DATABASE_URL']))")
export CPQ_DATABASE_URL
cd ../../backend && PYTHONPATH=. "$SPIKE/.venv/Scripts/python.exe" -m app.seed "$@"
