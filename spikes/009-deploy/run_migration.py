"""Run the REAL repo Alembic migrations against MIGRATION_DATABASE_URL.

Usage: python run_migration.py <upgrade|downgrade|current|check> [rev]
Local: loads ./.env. Cloud Run Job: env var is injected from Secret Manager.
The repo's env.py reads CPQ_DATABASE_URL, so we set that (env.py is not edited).
"""

import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
BACKEND = Path(os.environ.get("BACKEND_DIR", HERE.parent.parent / "backend"))
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(BACKEND))

if (HERE / ".env").exists():
    from dotenv import load_dotenv

    load_dotenv(HERE / ".env")

from spike_app.dbutil import normalise_url  # noqa: E402

os.environ["CPQ_DATABASE_URL"] = normalise_url(os.environ["MIGRATION_DATABASE_URL"])
os.chdir(BACKEND)

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402

cfg = Config(str(BACKEND / "alembic.ini"))
cfg.set_main_option("script_location", str(BACKEND / "alembic"))
action = sys.argv[1]
rev = sys.argv[2] if len(sys.argv) > 2 else "head"
if action == "upgrade":
    command.upgrade(cfg, rev)
elif action == "downgrade":
    command.downgrade(cfg, rev)
elif action == "current":
    command.current(cfg, verbose=False)
elif action == "check":
    from alembic.autogenerate import compare_metadata
    from alembic.migration import MigrationContext
    from sqlalchemy import create_engine

    from app import db as app_db
    from app.catalog import models  # noqa: F401

    eng = create_engine(os.environ["CPQ_DATABASE_URL"])
    with eng.connect() as conn:
        ctx = MigrationContext.configure(conn, opts={"compare_type": True})
        for d in compare_metadata(ctx, app_db.Base.metadata):
            print("DIFF:", d)
        print("compare_metadata done")
print("migration action done:", action, rev)
