"""SQLAlchemy 2.0 engine/session setup. SQLite for local dev, PostgreSQL (psycopg 3) online.

Environment:
- DATABASE_URL: app + seed database. Unset -> SQLite ``backend/cpq.db``.
- MIGRATION_DATABASE_URL: Alembic only, wins over DATABASE_URL.
- CPQ_REQUIRE_DATABASE_URL=1: fail fast instead of falling back to SQLite.
"""

import os
from collections.abc import Iterator
from pathlib import Path
from typing import Any

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import NullPool

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_URL = f"sqlite:///{(BACKEND_DIR / 'cpq.db').as_posix()}"

DATABASE_URL_REQUIRED_MSG = "DATABASE_URL is required but not set"
MIGRATION_URL_REQUIRED_MSG = "MIGRATION_DATABASE_URL or DATABASE_URL is required but not set"

# Seconds psycopg waits to connect. Keeps /api/health under its 10 s budget on a black-holed host.
CONNECT_TIMEOUT_SECONDS = 5


def normalise_url(url: str) -> str:
    """postgres:// and postgresql:// -> postgresql+psycopg:// (psycopg 3). Others untouched."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix) :]
    return url


def _require_url() -> bool:
    return os.environ.get("CPQ_REQUIRE_DATABASE_URL") == "1"


def database_url() -> str:
    """URL for the app and the seed (normalised). Raises if required and unset."""
    url = os.environ.get("DATABASE_URL")
    if not url:
        if _require_url():
            raise RuntimeError(DATABASE_URL_REQUIRED_MSG)
        return DEFAULT_DB_URL
    return normalise_url(url)


def migration_database_url() -> str:
    """URL for Alembic: MIGRATION_DATABASE_URL > DATABASE_URL > SQLite (normalised)."""
    url = os.environ.get("MIGRATION_DATABASE_URL") or os.environ.get("DATABASE_URL")
    if not url:
        if _require_url():
            raise RuntimeError(MIGRATION_URL_REQUIRED_MSG)
        return DEFAULT_DB_URL
    return normalise_url(url)


class Base(DeclarativeBase):
    pass


def make_engine(url: str | None = None) -> Engine:
    url = normalise_url(url) if url else database_url()
    if url.startswith("sqlite"):
        engine = create_engine(url)

        @event.listens_for(engine, "connect")
        def _fk_pragma(dbapi_conn: Any, _record: Any) -> None:
            cur = dbapi_conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            cur.close()

        return engine
    # prepare_threshold=None: no server-side prepared statements (transaction poolers break them).
    return create_engine(
        url,
        poolclass=NullPool,
        connect_args={"prepare_threshold": None, "connect_timeout": CONNECT_TIMEOUT_SECONDS},
    )


_engines: dict[str, Engine] = {}


def get_engine() -> Engine:
    """Engine for the current DATABASE_URL, created lazily (so Alembic can import this module
    without DATABASE_URL being set) and cached per URL."""
    url = database_url()
    if url not in _engines:
        _engines[url] = make_engine(url)
    return _engines[url]


class LazySession(Session):
    def get_bind(self, *args: Any, **kwargs: Any) -> Engine:  # type: ignore[override]
        return self.bind or get_engine()


SessionLocal = sessionmaker(class_=LazySession, expire_on_commit=False)


def get_session() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session
