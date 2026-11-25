"""Spike helpers: URL normaliser + engine factory (psycopg 3, NullPool, no prepared statements)."""

from sqlalchemy import Engine, create_engine
from sqlalchemy.pool import NullPool


def normalise_url(url: str) -> str:
    """postgres:// and postgresql:// -> postgresql+psycopg://  (other schemes untouched)."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix) :]
    return url


def make_engine(url: str, *, prepare_none: bool = True) -> Engine:
    connect_args = {"prepare_threshold": None} if prepare_none else {}
    return create_engine(normalise_url(url), poolclass=NullPool, connect_args=connect_args)
