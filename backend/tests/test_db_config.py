"""DATABASE_URL selection, normaliser, engine options, Alembic URL precedence, fail-fast."""

import os
import subprocess
import sys
from pathlib import Path
from typing import Any
from urllib.parse import quote

import pytest
from sqlalchemy import Float, Numeric, create_engine, inspect
from sqlalchemy.engine import make_url
from sqlalchemy.pool import NullPool

from alembic import command
from app import db
from app.catalog import models  # noqa: F401  (registers tables)
from tests.conftest import BACKEND_DIR, ENV_VARS, alembic_config

PASSWORD = "p@ss/w:rd%#?"
ENCODED = quote(PASSWORD, safe="")


def test_encoded_password_constant() -> None:
    assert ENCODED == "p%40ss%2Fw%3Ard%25%23%3F"


@pytest.mark.parametrize("prefix", ["postgres://", "postgresql://", "postgresql+psycopg://"])
def test_normaliser_postgres_forms(prefix: str) -> None:
    assert db.normalise_url(f"{prefix}u:p@h:5432/d") == "postgresql+psycopg://u:p@h:5432/d"


def test_normaliser_sqlite_untouched_and_query_kept() -> None:
    assert db.normalise_url("sqlite:///x.db") == "sqlite:///x.db"
    out = db.normalise_url("postgres://u:p@h:6543/postgres?sslmode=require")
    assert out == "postgresql+psycopg://u:p@h:6543/postgres?sslmode=require"


def test_engine_options_postgres(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, Any] = {}
    real = db.create_engine

    def spy(url: str, **kw: Any) -> Any:
        captured.update(kw)
        return real(url, **kw)

    monkeypatch.setattr(db, "create_engine", spy)
    engine = db.make_engine("postgres://u:p@127.0.0.1:1/x")
    try:
        assert engine.dialect.driver == "psycopg"
        assert isinstance(engine.pool, NullPool)
    finally:
        engine.dispose()
    assert captured["poolclass"] is NullPool
    assert captured["connect_args"]["prepare_threshold"] is None


def test_default_is_sqlite_in_backend_dir() -> None:
    assert db.database_url() == f"sqlite:///{(BACKEND_DIR / 'cpq.db').as_posix()}"
    assert db.get_engine().dialect.name == "sqlite"


def test_legacy_cpq_database_url_is_ignored(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CPQ_DATABASE_URL", "postgresql://u:p@127.0.0.1:1/x")
    assert db.database_url() == db.DEFAULT_DB_URL
    assert db.migration_database_url() == db.DEFAULT_DB_URL


def test_migration_url_precedence(monkeypatch: pytest.MonkeyPatch) -> None:
    assert db.migration_database_url() == db.DEFAULT_DB_URL
    monkeypatch.setenv("DATABASE_URL", "postgres://a:b@app-host/d")
    assert db.migration_database_url() == "postgresql+psycopg://a:b@app-host/d"
    monkeypatch.setenv("MIGRATION_DATABASE_URL", "postgresql://m:n@mig-host/d")
    assert db.migration_database_url() == "postgresql+psycopg://m:n@mig-host/d"
    assert db.database_url() == "postgresql+psycopg://a:b@app-host/d"


def test_alembic_prefers_migration_url_over_unreachable_database_url(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    target = tmp_path / "mig.db"
    monkeypatch.setenv("MIGRATION_DATABASE_URL", f"sqlite:///{target.as_posix()}")
    monkeypatch.setenv("DATABASE_URL", "postgresql://nobody:x@does-not-exist.invalid:5432/x")
    command.upgrade(alembic_config(), "head")
    engine = create_engine(f"sqlite:///{target.as_posix()}")
    try:
        assert "alembic_version" in inspect(engine).get_table_names()
    finally:
        engine.dispose()


def test_special_char_password_round_trips() -> None:
    url = f"postgres://postgres:{ENCODED}@cpq-pg:5432/postgres"
    assert make_url(db.normalise_url(url)).password == PASSWORD
    # the escaped form env.py hands to Alembic's config parser round-trips to the same URL
    cfg = alembic_config()
    cfg.set_main_option("sqlalchemy.url", db.normalise_url(url).replace("%", "%%"))
    assert make_url(cfg.get_main_option("sqlalchemy.url") or "").password == PASSWORD


def test_alembic_env_escapes_percent(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """env.py accepts the special-char password (offline mode: renders SQL, opens no connection).
    Without the % -> %% escape Alembic's config parser raises ValueError."""
    monkeypatch.setenv("DATABASE_URL", f"postgres://postgres:{ENCODED}@cpq-pg:5432/postgres")
    command.upgrade(alembic_config(), "head", sql=True)
    assert "CREATE TABLE categories" in capsys.readouterr().out


def _run(args: list[str], extra_env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    env = {k: v for k, v in os.environ.items() if k not in ENV_VARS}
    env.update(extra_env)
    return subprocess.run(
        [sys.executable, *args],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )


REQUIRE = {"CPQ_REQUIRE_DATABASE_URL": "1"}


def test_importing_app_needs_no_database() -> None:
    r = _run(["-c", "import app.main"], REQUIRE)
    # importing the app alone must not need a DB (Alembic shares db.py); uvicorn serving does
    assert r.returncode == 0, r.stderr


def test_fail_fast_uvicorn() -> None:
    r = _run(["-m", "uvicorn", "app.main:app", "--port", "8099"], REQUIRE)
    assert r.returncode != 0
    assert "DATABASE_URL is required but not set" in r.stderr


def test_fail_fast_seed() -> None:
    r = _run(["-m", "app.seed", "--reset"], REQUIRE)
    assert r.returncode != 0
    assert "DATABASE_URL is required but not set" in r.stderr


def test_fail_fast_alembic() -> None:
    r = _run(["-m", "alembic", "upgrade", "head"], REQUIRE)
    assert r.returncode != 0
    assert "MIGRATION_DATABASE_URL or DATABASE_URL is required but not set" in r.stderr


def test_alembic_with_only_migration_url_does_not_need_database_url(tmp_path: Path) -> None:
    target = tmp_path / "m.db"
    r = _run(
        ["-m", "alembic", "upgrade", "head"],
        {**REQUIRE, "MIGRATION_DATABASE_URL": f"sqlite:///{target.as_posix()}"},
    )
    assert r.returncode == 0, r.stderr
    assert target.exists()


def test_money_type_guard() -> None:
    """No float money; any Numeric column must be Numeric(18, 4)."""
    bad: list[str] = []
    for table in db.Base.metadata.tables.values():
        for col in table.columns:
            t = col.type
            if isinstance(t, Float):  # Float, REAL, DOUBLE, DOUBLE_PRECISION
                bad.append(f"{table.name}.{col.name}: float type {t!r}")
            elif isinstance(t, Numeric) and (t.precision, t.scale) != (18, 4):
                bad.append(f"{table.name}.{col.name}: Numeric({t.precision}, {t.scale})")
    assert bad == []
