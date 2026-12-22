import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.catalog.models import Category, Product, utcnow
from app.seed import seed

CATEGORY_ROWS = [
    (1, "Hardware"),
    (2, "Software"),
    (3, "Networking"),
    (4, "Storage"),
    (5, "Services"),
    (6, "Accessories"),
    (7, "Power"),
]


def counts(s: Session) -> tuple[int, int, int]:
    n_cat = s.scalar(select(func.count()).select_from(Category))
    n_prod = s.scalar(select(func.count()).select_from(Product))
    n_sku = s.scalar(select(func.count(func.distinct(Product.sku))))
    return n_cat, n_prod, n_sku


def test_seed_reset_twice_is_stable(session: Session) -> None:
    seed(session, reset=True)
    seed(session, reset=True)
    assert counts(session) == (7, 10, 10)


def test_seed_without_reset_is_idempotent(session: Session) -> None:
    seed(session)
    seed(session)
    assert counts(session) == (7, 10, 10)


def test_seed_categories_fixed_ids(session: Session) -> None:
    seed(session, reset=True)
    rows = session.execute(select(Category.id, Category.name).order_by(Category.id)).all()
    assert [tuple(r) for r in rows] == CATEGORY_ROWS


def test_seed_empty(session: Session) -> None:
    seed(session, reset=True, empty=True)
    assert counts(session) == (7, 0, 0)


def test_seed_active_inactive_and_no_orphans(session: Session) -> None:
    seed(session, reset=True)
    inactive = session.execute(
        select(Product.sku, Product.deactivated_at).where(Product.is_active.is_(False))
    ).all()
    assert sorted(r[0] for r in inactive) == ["SRV-EDGE-02", "UPS-3KVA-RM"]
    assert all(r[1] is not None for r in inactive)
    active_clean = session.scalar(
        select(func.count())
        .select_from(Product)
        .where(Product.is_active.is_(True), Product.deactivated_at.is_(None))
    )
    assert active_clean == 8
    orphans = session.scalar(
        text(
            "SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id "
            "WHERE c.id IS NULL"
        )
    )
    assert orphans == 0


def test_category_name_unique_case_insensitive(session: Session) -> None:
    seed(session, reset=True, empty=True)
    session.add(Category(name="hardware", created_at=utcnow()))
    with pytest.raises(IntegrityError):
        session.flush()
    session.rollback()


def test_index_exists(session: Session) -> None:
    sql = session.execute(
        text("SELECT sql FROM sqlite_master WHERE type='index' AND name='ux_categories_name_ci'")
    ).scalar_one()
    assert "lower(name)" in sql


def test_sku_unique_and_fk_enforced(session: Session) -> None:
    seed(session, reset=True)
    now = utcnow()
    session.add(
        Product(sku="CAB-CAT6A-50", name="d", category_id=1, created_at=now, updated_at=now)
    )
    with pytest.raises(IntegrityError):
        session.flush()
    session.rollback()
    session.add(Product(sku="NEW-1", name="x", category_id=999, created_at=now, updated_at=now))
    with pytest.raises(IntegrityError):
        session.flush()
    session.rollback()


def test_migrations_reach_head_0006_on_sqlite(session: Session) -> None:
    """Head is 0006 (prices); the RLS revision is a no-op on SQLite."""
    assert session.scalar(text("SELECT version_num FROM alembic_version")) == "0006"
    tables = session.scalars(text("SELECT name FROM sqlite_master WHERE type='table'")).all()
    assert sorted(tables) == [
        "alembic_version",
        "categories",
        "currencies",
        "price_book_entries",
        "price_books",
        "product_changes",
        "products",
    ]


def test_seed_categories_active_and_updated_at_equals_created_at(session: Session) -> None:
    seed(session, reset=True)
    rows = session.execute(
        text(
            "SELECT id, is_active, deactivated_at IS NULL, updated_at = created_at "
            "FROM categories ORDER BY id"
        )
    ).all()
    assert [tuple(r) for r in rows] == [(i, 1, 1, 1) for i in range(1, 8)]


def test_seed_reset_removes_extra_categories_and_next_ids(session: Session) -> None:
    seed(session, reset=True)
    now = utcnow()
    session.add(Category(name="Cabling", created_at=now, updated_at=now))
    session.commit()
    session.execute(text("UPDATE categories SET is_active = 0, deactivated_at = updated_at"))
    session.commit()
    seed(session, reset=True)
    rows = session.execute(text("SELECT id, name, is_active FROM categories ORDER BY id")).all()
    assert [tuple(r) for r in rows] == [(i, n, 1) for i, n in CATEGORY_ROWS]
    cat = Category(name="Next", created_at=now, updated_at=now)
    session.add(cat)
    session.flush()
    assert cat.id == 8
    prod = Product(sku="NEXT-1", name="x", category_id=1, created_at=now, updated_at=now)
    session.add(prod)
    session.flush()
    assert prod.id == 11
    session.rollback()


def test_seed_without_reset_keeps_existing_category_state(session: Session) -> None:
    seed(session, reset=True)
    session.execute(text("UPDATE categories SET is_active = 0 WHERE id = 6"))
    session.commit()
    seed(session)
    assert session.scalar(text("SELECT is_active FROM categories WHERE id = 6")) == 0
    assert counts(session) == (7, 10, 10)
