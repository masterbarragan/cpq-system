"""Migration 0003 (category status) on a populated database, SQLite and PostgreSQL.

On SQLite the batch rebuild of `categories` must not lose `ux_categories_name_ci` (reflection skips
expression indexes) nor the foreign key of `products`, nor any row.
"""

import sqlite3
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError

from alembic import command
from app.db import normalise_url
from tests.conftest import alembic_config

CATEGORIES = [(1, "Hardware"), (2, "software"), (3, "Élan"), (4, "Power")]
PRODUCTS = [(1, "AAA-1", 1), (2, "BBB-2", 1), (3, "CCC-3", 4)]
STAMP = "2026-11-20 08:30:00.123456"


def _populate(engine) -> None:
    with engine.begin() as conn:
        for cid, name in CATEGORIES:
            conn.execute(
                text("INSERT INTO categories (id, name, created_at) VALUES (:i, :n, :c)"),
                {"i": cid, "n": name, "c": STAMP},
            )
        for pid, sku, cid in PRODUCTS:
            conn.execute(
                text(
                    "INSERT INTO products (id, sku, name, category_id, is_active, created_at, "
                    "updated_at) VALUES (:i, :s, 'n', :c, true, :t, :t)"
                ),
                {"i": pid, "s": sku, "c": cid, "t": STAMP},
            )


# ---------------------------------------------------------------- SQLite


def _sqlite(path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(path)
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def _check_sqlite_integrity(path: Path, *, at_head: bool = True) -> None:
    conn = _sqlite(path)
    try:
        sql = conn.execute(
            "SELECT sql FROM sqlite_master WHERE type='index' AND name='ux_categories_name_ci'"
        ).fetchone()
        assert sql is not None, "ux_categories_name_ci was lost"
        assert "lower(name)" in sql[0] and "UNIQUE" in sql[0].upper()
        # it works: case-insensitive duplicate rejected, by that index
        with pytest.raises(sqlite3.IntegrityError, match="ux_categories_name_ci"):
            if "updated_at" in _columns(path):
                conn.execute(
                    "INSERT INTO categories (name, created_at, updated_at) "
                    "VALUES ('HARDWARE', 'x', 'x')"
                )
            else:
                conn.execute("INSERT INTO categories (name, created_at) VALUES ('HARDWARE', 'x')")
            conn.commit()
        conn.rollback()
        assert conn.execute("SELECT id, name FROM categories ORDER BY id").fetchall() == [
            (c[0], c[1]) for c in CATEGORIES
        ]
        assert conn.execute("SELECT id, sku, category_id FROM products ORDER BY id").fetchall() == [
            (p[0], p[1], p[2]) for p in PRODUCTS
        ]
        # the foreign key is intact: declared and enforced, no violation among existing rows
        fks = conn.execute("PRAGMA foreign_key_list(products)").fetchall()
        assert [(f[2], f[3], f[4]) for f in fks] == [("categories", "category_id", "id")]
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        with pytest.raises(sqlite3.IntegrityError, match="FOREIGN KEY"):
            conn.execute(
                "INSERT INTO products (sku, name, category_id, is_active, created_at, updated_at) "
                "VALUES ('ZZZ-9', 'n', 999, 1, 'x', 'x')"
            )
        conn.rollback()
        assert conn.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
        # no leftovers of the batch rebuild
        names = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        later = (
            {"price_books", "product_changes", "currencies", "price_book_entries"}
            if at_head
            else set()
        )
        assert names == {"alembic_version", "categories", "products"} | later
    finally:
        conn.close()


def _columns(path: Path) -> list[str]:
    conn = _sqlite(path)
    try:
        return [r[1] for r in conn.execute("PRAGMA table_info(categories)")]
    finally:
        conn.close()


def test_sqlite_upgrade_populated_0002_database(tmp_path: Path, monkeypatch) -> None:
    path = tmp_path / "pop.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{path.as_posix()}")
    cfg = alembic_config()
    command.upgrade(cfg, "0002")
    assert _columns(path) == ["id", "name", "created_at"]
    engine = create_engine(f"sqlite:///{path.as_posix()}")
    _populate(engine)
    engine.dispose()

    command.upgrade(cfg, "head")

    _check_sqlite_integrity(path)
    assert _columns(path) == [
        "id",
        "name",
        "created_at",
        "is_active",
        "deactivated_at",
        "updated_at",
    ]
    conn = _sqlite(path)
    try:
        rows = conn.execute(
            "SELECT is_active, deactivated_at IS NULL, updated_at = created_at, created_at "
            "FROM categories ORDER BY id"
        ).fetchall()
        assert rows == [(1, 1, 1, STAMP)] * 4
        info = {r[1]: r for r in conn.execute("PRAGMA table_info(categories)")}
        assert info["updated_at"][3] == 1  # NOT NULL
        assert info["is_active"][3] == 1 and info["is_active"][4] == "1"  # NOT NULL DEFAULT true
        assert info["deactivated_at"][3] == 0
        assert conn.execute("SELECT version_num FROM alembic_version").fetchall() == [("0006",)]
    finally:
        conn.close()


def test_sqlite_downgrade_then_upgrade_keeps_data_index_and_fk(tmp_path: Path, monkeypatch) -> None:
    path = tmp_path / "pop.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{path.as_posix()}")
    cfg = alembic_config()
    command.upgrade(cfg, "0002")
    engine = create_engine(f"sqlite:///{path.as_posix()}")
    _populate(engine)
    engine.dispose()
    command.upgrade(cfg, "head")
    # work done on the new columns before downgrading
    conn = _sqlite(path)
    conn.execute("UPDATE categories SET is_active = 0, deactivated_at = updated_at WHERE id = 4")
    conn.commit()
    conn.close()

    command.downgrade(cfg, "0002")
    _check_sqlite_integrity(path, at_head=False)
    assert _columns(path) == ["id", "name", "created_at"]
    conn = _sqlite(path)
    try:
        assert conn.execute("SELECT created_at FROM categories").fetchall() == [(STAMP,)] * 4
        assert conn.execute("SELECT version_num FROM alembic_version").fetchall() == [("0002",)]
    finally:
        conn.close()

    command.upgrade(cfg, "head")
    _check_sqlite_integrity(path)
    conn = _sqlite(path)
    try:
        assert (
            conn.execute(
                "SELECT is_active, deactivated_at IS NULL, updated_at = created_at FROM categories"
            ).fetchall()
            == [(1, 1, 1)] * 4
        )
    finally:
        conn.close()


def test_sqlite_upgrade_empty_database_has_index(tmp_path: Path, monkeypatch) -> None:
    path = tmp_path / "empty.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{path.as_posix()}")
    command.upgrade(alembic_config(), "head")
    conn = _sqlite(path)
    try:
        assert conn.execute(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='index' AND name='ux_categories_name_ci'"
        ).fetchone() == (1,)
    finally:
        conn.close()


def test_previous_app_version_reads_survive_the_migration(tmp_path: Path, monkeypatch) -> None:
    """The old app selects only categories.id/name/created_at and products columns."""
    path = tmp_path / "old.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{path.as_posix()}")
    cfg = alembic_config()
    command.upgrade(cfg, "0002")
    engine = create_engine(f"sqlite:///{path.as_posix()}")
    _populate(engine)
    command.upgrade(cfg, "head")
    with engine.connect() as conn:
        old_query = (
            "SELECT p.id, p.sku, c.id, c.name FROM products p JOIN categories c "
            "ON c.id = p.category_id ORDER BY lower(c.name), c.id"
        )
        assert len(conn.execute(text(old_query)).all()) == 3
        assert len(conn.execute(text("SELECT id, name, created_at FROM categories")).all()) == 4
    engine.dispose()


# ---------------------------------------------------------------- PostgreSQL


@pytest.mark.postgres
def test_postgres_upgrade_downgrade_populated(pg_url: str, monkeypatch) -> None:
    monkeypatch.setenv("MIGRATION_DATABASE_URL", pg_url)
    cfg = alembic_config()
    command.upgrade(cfg, "0002")
    engine = create_engine(normalise_url(pg_url))
    try:
        _populate(engine)

        def scalar(sql: str):
            with engine.connect() as conn:
                return conn.execute(text(sql)).scalar_one()

        def check_common(new_cols: bool) -> None:
            assert scalar(
                "SELECT indexdef FROM pg_indexes WHERE schemaname='public' "
                "AND indexname='ux_categories_name_ci'"
            ) == (
                "CREATE UNIQUE INDEX ux_categories_name_ci ON public.categories "
                "USING btree (lower((name)::text))"
            )
            with engine.begin() as conn:
                with pytest.raises(IntegrityError, match="ux_categories_name_ci"):
                    conn.execute(
                        text(
                            "INSERT INTO categories (id, name, created_at"
                            + (", updated_at" if new_cols else "")
                            + ") VALUES (100, 'HARDWARE', now()"
                            + (", now()" if new_cols else "")
                            + ")"
                        )
                    )
            assert scalar("SELECT COUNT(*) FROM categories") == 4
            assert scalar("SELECT COUNT(*) FROM products") == 3
            assert (
                scalar(
                    "SELECT COUNT(*) FROM pg_constraint WHERE conrelid='public.products'::regclass "
                    "AND contype='f' AND confrelid='public.categories'::regclass"
                )
                == 1
            )
            assert (
                scalar(
                    "SELECT COUNT(*) FROM products p LEFT JOIN categories c "
                    "ON c.id = p.category_id WHERE c.id IS NULL"
                )
                == 0
            )
            assert (
                scalar(
                    "SELECT relrowsecurity FROM pg_class WHERE oid='public.categories'::regclass"
                )
                is True
            )

        command.upgrade(cfg, "head")
        check_common(True)
        assert (
            scalar(
                "SELECT COUNT(*) FROM categories WHERE is_active AND deactivated_at IS NULL "
                "AND updated_at = created_at"
            )
            == 4
        )
        assert (
            scalar(
                "SELECT string_agg(column_name || ':' || is_nullable, ',' "
                "ORDER BY ordinal_position) FROM information_schema.columns "
                "WHERE table_schema='public' AND table_name='categories'"
            )
            == "id:NO,name:NO,created_at:NO,is_active:NO,deactivated_at:YES,updated_at:NO"
        )
        assert scalar("SELECT version_num FROM alembic_version") == "0006"

        command.downgrade(cfg, "0002")
        check_common(False)
        assert (
            scalar(
                "SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM "
                "information_schema.columns WHERE table_schema='public' AND table_name='categories'"
            )
            == "id,name,created_at"
        )

        command.upgrade(cfg, "head")
        check_common(True)
        assert (
            scalar("SELECT COUNT(*) FROM categories WHERE is_active AND updated_at = created_at")
            == 4
        )
    finally:
        engine.dispose()
