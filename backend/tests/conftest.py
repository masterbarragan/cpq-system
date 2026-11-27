import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from alembic import command
from app.db import get_session, make_engine, normalise_url
from app.main import app

BACKEND_DIR = Path(__file__).resolve().parent.parent
PG_SKIP_REASON = "CPQ_TEST_POSTGRES_URL not set"
PG_REQUIRED_MESSAGE = "CPQ_REQUIRE_PG_TESTS=1 but CPQ_TEST_POSTGRES_URL is not set"

ENV_VARS = (
    "DATABASE_URL",
    "MIGRATION_DATABASE_URL",
    "CPQ_DATABASE_URL",
    "CPQ_REQUIRE_DATABASE_URL",
    "CPQ_STATIC_DIR",
    "CPQ_VERSION",
)


def pytest_runtest_setup(item: pytest.Item) -> None:
    """CI sets CPQ_REQUIRE_PG_TESTS=1 so a missing Postgres can never pass as "skipped"."""
    if (
        os.environ.get("CPQ_REQUIRE_PG_TESTS") == "1"
        and not os.environ.get("CPQ_TEST_POSTGRES_URL")
        and item.get_closest_marker("postgres")
    ):
        pytest.fail(PG_REQUIRED_MESSAGE, pytrace=False)


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    if os.environ.get("CPQ_TEST_POSTGRES_URL") or os.environ.get("CPQ_REQUIRE_PG_TESTS") == "1":
        return
    skip = pytest.mark.skip(reason=PG_SKIP_REASON)
    for item in items:
        if item.get_closest_marker("postgres"):
            item.add_marker(skip)


@pytest.fixture(autouse=True)
def clean_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every test starts without any CPQ / database env var."""
    for name in ENV_VARS:
        monkeypatch.delenv(name, raising=False)


def alembic_config() -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    return cfg


@pytest.fixture
def db_url(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> str:
    """Fresh SQLite file migrated with the real Alembic migrations."""
    url = f"sqlite:///{(tmp_path / 'test.db').as_posix()}"
    monkeypatch.setenv("DATABASE_URL", url)
    command.upgrade(alembic_config(), "head")
    return url


@pytest.fixture
def session(db_url: str) -> Iterator[Session]:
    engine = make_engine(db_url)
    with sessionmaker(bind=engine, expire_on_commit=False)() as s:
        yield s
    engine.dispose()


@pytest.fixture
def client(session: Session) -> Iterator[TestClient]:
    def _override() -> Iterator[Session]:
        yield session

    app.dependency_overrides[get_session] = _override
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def pg_url() -> str:
    """Empty Postgres schema (public dropped and recreated). Only used by postgres-marked tests."""
    url = os.environ["CPQ_TEST_POSTGRES_URL"]
    database = make_url(normalise_url(url)).database or ""
    if "test" not in database:
        pytest.fail(
            f"Refusing to DROP SCHEMA public: CPQ_TEST_POSTGRES_URL database {database!r} "
            "must contain 'test'."
        )

    engine = create_engine(normalise_url(url), isolation_level="AUTOCOMMIT")
    with engine.connect() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))
    engine.dispose()
    return url
