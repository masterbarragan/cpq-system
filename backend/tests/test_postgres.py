"""Postgres variants. Run only when CPQ_TEST_POSTGRES_URL is set (see conftest)."""

from typing import Any

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from alembic import command
from app.catalog import models  # noqa: F401
from app.catalog.models import Category, Product, utcnow
from app.db import Base, make_engine, normalise_url
from app.main import create_app
from app.seed import seed
from tests.conftest import alembic_config

pytestmark = pytest.mark.postgres


@pytest.fixture
def migrated(pg_url: str, monkeypatch: pytest.MonkeyPatch) -> str:
    monkeypatch.setenv("DATABASE_URL", pg_url)
    command.upgrade(alembic_config(), "head")
    return pg_url


def _scalar(url: str, sql: str) -> Any:
    engine = create_engine(normalise_url(url))
    try:
        with engine.connect() as conn:
            return conn.execute(text(sql)).scalar_one()
    finally:
        engine.dispose()


def test_drift_without_ignore_list(migrated: str) -> None:
    engine = create_engine(normalise_url(migrated))
    try:
        with engine.connect() as conn:
            ctx = MigrationContext.configure(conn, opts={"compare_type": True})
            assert compare_metadata(ctx, Base.metadata) == []
    finally:
        engine.dispose()


def test_head_and_functional_index(migrated: str) -> None:
    assert _scalar(migrated, "SELECT version_num FROM alembic_version") == "0002"
    assert _scalar(
        migrated,
        "SELECT indexdef FROM pg_indexes WHERE schemaname='public' "
        "AND indexname='ux_categories_name_ci'",
    ) == (
        "CREATE UNIQUE INDEX ux_categories_name_ci ON public.categories "
        "USING btree (lower((name)::text))"
    )
    n_money = _scalar(
        migrated,
        "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public' "
        "AND data_type IN ('numeric','real','double precision')",
    )
    assert n_money == 0


def test_case_insensitive_category_rejected(migrated: str) -> None:
    engine = make_engine(migrated)
    try:
        with Session(engine) as s:
            s.add(Category(name="Hardware", created_at=utcnow()))
            s.commit()
            s.add(Category(name="hardware", created_at=utcnow()))
            with pytest.raises(IntegrityError, match="ux_categories_name_ci"):
                s.commit()
    finally:
        engine.dispose()


def test_upgrade_downgrade_upgrade(pg_url: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MIGRATION_DATABASE_URL", pg_url)
    cfg = alembic_config()
    command.upgrade(cfg, "head")
    command.downgrade(cfg, "base")
    tables = _scalar(
        pg_url, "SELECT string_agg(tablename, ',') FROM pg_tables WHERE schemaname='public'"
    )
    assert tables == "alembic_version"
    command.upgrade(cfg, "head")
    assert _scalar(pg_url, "SELECT COUNT(*) FROM pg_tables WHERE schemaname='public'") == 3


def test_every_public_table_has_rls(migrated: str) -> None:
    engine = create_engine(normalise_url(migrated))
    try:
        with engine.connect() as conn:
            rows = conn.execute(
                text(
                    "SELECT c.relname, c.relrowsecurity FROM pg_class c "
                    "JOIN pg_namespace n ON n.oid = c.relnamespace "
                    "WHERE n.nspname='public' AND c.relkind='r' ORDER BY c.relname"
                )
            ).all()
    finally:
        engine.dispose()
    assert [r[0] for r in rows] == ["alembic_version", "categories", "products"]
    assert [r[0] for r in rows if not r[1]] == [], "tables without row level security"


def test_seed_twice_sequences_and_next_ids(migrated: str) -> None:
    engine = make_engine(migrated)
    try:
        with Session(engine) as s:
            seed(s, reset=True)
            seed(s, reset=True)
            assert s.scalar(select(func.count()).select_from(Category)) == 7
            assert s.scalar(select(func.count()).select_from(Product)) == 10
            prod_seq = s.execute(text("SELECT last_value, is_called FROM products_id_seq")).one()
            cat_seq = s.execute(text("SELECT last_value, is_called FROM categories_id_seq")).one()
            assert tuple(prod_seq) == (10, True)
            assert tuple(cat_seq) == (7, True)
            cat = Category(name="QA Temp", created_at=utcnow())
            s.add(cat)
            s.flush()
            assert cat.id == 8
            now = utcnow()
            prod = Product(sku="QA-TMP-1", name="t", category_id=1, created_at=now, updated_at=now)
            s.add(prod)
            s.flush()
            assert prod.id == 11
            s.rollback()
    finally:
        engine.dispose()


def test_seed_reset_empty_sets_product_sequence_to_one(migrated: str) -> None:
    engine = make_engine(migrated)
    try:
        with Session(engine) as s:
            seed(s, reset=True)
            seed(s, reset=True, empty=True)
            assert s.scalar(select(func.count()).select_from(Product)) == 0
            seq = s.execute(text("SELECT last_value, is_called FROM products_id_seq")).one()
            assert tuple(seq) == (1, False)
            now = utcnow()
            prod = Product(sku="FIRST-1", name="t", category_id=1, created_at=now, updated_at=now)
            s.add(prod)
            s.flush()
            assert prod.id == 1
            s.rollback()
    finally:
        engine.dispose()


def test_app_reads_with_rls_on(migrated: str) -> None:
    engine = make_engine(migrated)
    with Session(engine) as s:
        seed(s, reset=True)
    engine.dispose()
    c = TestClient(create_app())
    assert c.get("/api/health").json()["db"] == "postgresql"
    assert c.get("/api/products").json()["total"] == 10


def _pg_client(url: str) -> TestClient:
    engine = make_engine(url)
    with Session(engine) as s:
        seed(s, reset=True)
        s.execute(
            text("UPDATE products SET name = :n WHERE sku = 'CAB-CAT6A-50'"),
            {"n": "100%_Pure\\Cable"},
        )
        s.commit()
    engine.dispose()
    return TestClient(create_app())


def _pg_skus(c: TestClient, **params: str) -> list[str]:
    r = c.get("/api/products", params=params)
    assert r.status_code == 200
    return [p["sku"] for p in r.json()["items"]]


def test_search_escaping_literal(migrated: str) -> None:
    c = _pg_client(migrated)
    assert _pg_skus(c, q="%") == ["CAB-CAT6A-50"]
    assert _pg_skus(c, q="_") == ["CAB-CAT6A-50"]
    assert _pg_skus(c, q="\\") == ["CAB-CAT6A-50"]
    assert _pg_skus(c, q="u_e") == []
    assert _pg_skus(c, q="LIC") == ["LIC-VPN-100", "SW-ERP-ENT"]
    assert _pg_skus(c, q="  srv  ") == ["SRV-EDGE-02", "SRV-R740-01"]


def test_case_insensitive_sorts_match_sqlite_order(migrated: str) -> None:
    c = _pg_client(migrated)
    name_asc = _pg_skus(c, sort="name", order="asc")
    # "100%_Pure..." (digit) sorts before letters under binary order.
    assert name_asc[0] == "CAB-CAT6A-50"
    assert name_asc[1:] == [
        "NET-SW48-POE",
        "SRV-EDGE-02",
        "SW-ERP-ENT",
        "STO-NAS-24T",
        "SVC-INST-DAY",
        "SUP-PRM-1Y",
        "SRV-R740-01",
        "UPS-3KVA-RM",
        "LIC-VPN-100",
    ]
    assert _pg_skus(c, sort="category", order="asc")[0] == "CAB-CAT6A-50"
    assert _pg_skus(c, sort="category", order="desc")[0] == "STO-NAS-24T"
    assert _pg_skus(c, sort="status", order="asc")[-2:] == ["SRV-EDGE-02", "UPS-3KVA-RM"]
    assert _pg_skus(c, sort="sku", order="desc")[0] == "UPS-3KVA-RM"
    assert _pg_skus(c, status="inactive") == ["SRV-EDGE-02", "UPS-3KVA-RM"]


def test_create_product_duplicate_sku_409_and_other_errors(migrated: str) -> None:
    c = _pg_client(migrated)
    body = {"sku": "SRV-R750-01", "name": "Rack Server R750", "category_id": 1}
    r = c.post("/api/products", json=body)
    assert r.status_code == 201
    assert r.json()["id"] == 11
    assert r.headers["location"] == "/api/products/11"
    for sku in ("SRV-R740-01", "UPS-3KVA-RM", "SRV-R750-01"):  # active, inactive, just created
        r = c.post("/api/products", json={**body, "sku": sku})
        assert r.status_code == 409
        assert r.json() == {
            "detail": [
                {"loc": ["body", "sku"], "msg": f"SKU {sku} already exists", "type": "duplicate"}
            ]
        }
    # The connection is usable after the rollback and the next id continues the sequence.
    r = c.post("/api/products", json={**body, "sku": "SRV-R750-02"})
    assert r.status_code == 201
    assert _scalar(migrated, "SELECT COUNT(*) FROM products") == 12
    bad = c.post("/api/products", json={**body, "sku": "srv-r750-03", "category_id": 99})
    assert bad.status_code == 422
    assert c.get("/api/categories").json()["items"][0] == {"id": 6, "name": "Accessories"}


def test_sku_constraint_name_is_what_the_service_expects(migrated: str) -> None:
    from app.catalog.service import PG_SKU_CONSTRAINT

    assert (
        _scalar(
            migrated,
            "SELECT conname FROM pg_constraint WHERE conrelid = 'public.products'::regclass "
            "AND contype = 'u'",
        )
        == PG_SKU_CONSTRAINT
    )


def test_create_product_nul_in_name_is_422_not_500(migrated: str) -> None:
    c = _pg_client(migrated)
    c = TestClient(c.app, raise_server_exceptions=False)
    r = c.post("/api/products", json={"sku": "NUL-TEST-1", "name": "a\u0000b", "category_id": 1})
    assert r.status_code == 422
    assert r.json()["detail"][0]["msg"] == "Name contains invalid characters"
    assert _scalar(migrated, "SELECT COUNT(*) FROM products") == 10
    ok = c.post("/api/products", json={"sku": "NUL-TEST-2", "name": "Café 🚀", "category_id": 1})
    assert ok.status_code == 201
