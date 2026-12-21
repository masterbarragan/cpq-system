"""Fails when models.py and the Alembic migrations drift apart."""

from pathlib import Path

import pytest
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import create_engine

from alembic import command
from app.catalog import models  # noqa: F401  (registers tables)
from app.db import Base

BACKEND_DIR = Path(__file__).resolve().parent.parent
# Functional indexes: not reflected by autogenerate on SQLite.
IGNORED_INDEXES = {"ux_categories_name_ci", "ux_price_books_name_ci"}


def _is_ignored(diff: object) -> bool:
    if isinstance(diff, list):  # grouped modify_* ops
        return all(_is_ignored(d) for d in diff)
    if not isinstance(diff, tuple) or len(diff) < 2:
        return False
    if diff[0] in {"add_index", "remove_index"}:
        return getattr(diff[1], "name", None) in IGNORED_INDEXES
    return False


def test_models_match_migrations(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    url = f"sqlite:///{(tmp_path / 'drift.db').as_posix()}"
    monkeypatch.setenv("DATABASE_URL", url)
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", url)
    command.upgrade(cfg, "head")

    engine = create_engine(url)
    try:
        with engine.connect() as conn:
            ctx = MigrationContext.configure(conn, opts={"compare_type": True})
            diffs = [d for d in compare_metadata(ctx, Base.metadata) if not _is_ignored(d)]
    finally:
        engine.dispose()
    assert diffs == [], f"models.py and migrations differ: {diffs}"
