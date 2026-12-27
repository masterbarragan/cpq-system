"""Postgres variants. Run only when CPQ_TEST_POSTGRES_URL is set (see conftest)."""

from datetime import date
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
from app.catalog.models import Category, PriceBook, Product, utcnow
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


def _rows(url: str, sql: str) -> list[tuple]:
    engine = create_engine(normalise_url(url))
    try:
        with engine.connect() as conn:
            return [tuple(r) for r in conn.execute(text(sql)).all()]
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
    assert _scalar(migrated, "SELECT version_num FROM alembic_version") == "0006"
    assert _scalar(
        migrated,
        "SELECT indexdef FROM pg_indexes WHERE schemaname='public' "
        "AND indexname='ux_categories_name_ci'",
    ) == (
        "CREATE UNIQUE INDEX ux_categories_name_ci ON public.categories "
        "USING btree (lower((name)::text))"
    )
    # the only money column is numeric(18, 4); nothing is real / double precision
    assert _rows(
        migrated,
        "SELECT table_name, column_name, data_type, numeric_precision, numeric_scale "
        "FROM information_schema.columns WHERE table_schema='public' "
        "AND data_type IN ('numeric','real','double precision')",
    ) == [("price_book_entries", "list_price", "numeric", 18, 4)]


def test_prices_exact_values_order_counts_and_constraints(migrated: str) -> None:
    c = _pg_client(migrated)
    standard = c.get("/api/price-books/1/prices").json()
    assert standard["total"] == 11
    assert [i["id"] for i in standard["items"]] == [1, 2, 3, 4, 11, 5, 6, 7, 8, 9, 10]
    qa = c.get("/api/price-books/5/prices").json()["items"]
    assert [i["list_price"] for i in qa] == [
        "0.0050",
        "0.0049",
        "1234.5000",
        "99999999999999.9999",
        "0.0000",
    ]
    assert [i["currency"] for i in qa] == ["USD", "USD", "JPY", "USD", "GBP"]
    counts = [b["price_count"] for b in c.get("/api/price-books").json()["items"]]
    assert counts == [0, 2, 1, 1, 5, 11]
    assert c.get("/api/currencies").json()["total"] == 4
    assert _rows(
        migrated,
        "SELECT id, list_price::text, pg_typeof(list_price)::text FROM price_book_entries "
        "WHERE id IN (6, 15) ORDER BY id",
    ) == [(6, "3150.4950", "numeric"), (15, "99999999999999.9999", "numeric")]
    assert (
        _scalar(
            migrated,
            "SELECT pg_get_constraintdef(oid) FROM pg_constraint "
            "WHERE conname = 'ck_price_book_entries_list_price_nonneg'",
        )
        == "CHECK ((list_price >= (0)::numeric))"
    )
    insert = text(
        "INSERT INTO price_book_entries (price_book_id, product_id, currency, list_price, "
        "is_active, created_at, updated_at) VALUES (:b, :p, 'USD', :v, true, now(), now())"
    )
    engine = make_engine(migrated)
    try:
        with Session(engine) as s:
            for params, constraint in [
                ({"b": 1, "p": 5, "v": 1}, "ux_price_book_entries_book_product_currency"),
                ({"b": 6, "p": 1, "v": -1}, "ck_price_book_entries_list_price_nonneg"),
            ]:
                with pytest.raises(IntegrityError, match=constraint):
                    s.execute(insert, params)
                s.rollback()
    finally:
        engine.dispose()


def test_add_price_exact_values_and_409(migrated: str) -> None:
    c = _pg_client(migrated)
    url = "/api/price-books/6/prices"
    for product_id, value, stored in [
        (1, "99999999999999.9999", "99999999999999.9999"),
        (2, "-0.00", "0.0000"),
        (3, "01299.995", "1299.9950"),
    ]:
        body = {"product_id": product_id, "currency": "USD", "list_price": value}
        r = c.post(url, json=body)
        assert (r.status_code, r.json()["list_price"]) == (201, stored), r.text
        assert c.get(r.headers["location"]).json() == r.json()
    assert _rows(
        migrated,
        "SELECT id, list_price::text FROM price_book_entries WHERE id > 20 ORDER BY id",
    ) == [(21, "99999999999999.9999"), (22, "0.0000"), (23, "1299.9950")]
    r = c.post(
        "/api/price-books/1/prices",
        json={"product_id": 5, "currency": "EUR", "list_price": "1"},
    )
    assert (r.status_code, r.json()["detail"][0]["msg"]) == (
        409,
        "SRV-R740-01 already has an inactive price in EUR in this price book. "
        "Reactivate it instead.",
    )
    for product_id, currency in [(2**31, "USD"), (1, "US\u0000")]:
        body = {"product_id": product_id, "currency": currency, "list_price": "1"}
        assert c.post(url, json=body).status_code == 422
    assert c.get(f"/api/price-books/1/prices/{2**31}").status_code == 404


def test_price_index_violation_translated_when_lookup_misses(
    migrated: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.catalog import service

    c = _pg_client(migrated)
    real = service._find_price_state
    calls: list[int] = []

    def miss_once(*args: Any) -> bool | None:
        calls.append(1)
        return None if len(calls) == 1 else real(*args)

    monkeypatch.setattr(service, "_find_price_state", miss_once)
    body = {"product_id": 5, "currency": "USD", "list_price": "1.00"}
    r = c.post("/api/price-books/1/prices", json=body)
    assert (r.status_code, r.json()["detail"][0]["msg"]) == (
        409,
        "SRV-R740-01 already has a price in USD in this price book",
    )
    assert len(calls) == 2
    assert _scalar(migrated, "SELECT COUNT(*) FROM price_book_entries") == 20
    r = c.post("/api/price-books/1/prices", json={**body, "currency": "GBP"})
    assert r.status_code == 201  # the connection is usable after the rollback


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
    assert _scalar(pg_url, "SELECT COUNT(*) FROM pg_tables WHERE schemaname='public'") == 7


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
    assert [r[0] for r in rows] == [
        "alembic_version",
        "categories",
        "currencies",
        "price_book_entries",
        "price_books",
        "product_changes",
        "products",
    ]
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
            book_seq = s.execute(text("SELECT last_value, is_called FROM price_books_id_seq")).one()
            assert tuple(book_seq) == (6, True)
            price_seq = s.execute(
                text("SELECT last_value, is_called FROM price_book_entries_id_seq")
            ).one()
            assert tuple(price_seq) == (20, True)
            cat = Category(name="QA Temp", created_at=utcnow())
            s.add(cat)
            s.flush()
            assert cat.id == 8
            now = utcnow()
            prod = Product(sku="QA-TMP-1", name="t", category_id=1, created_at=now, updated_at=now)
            s.add(prod)
            s.flush()
            assert prod.id == 11
            book = PriceBook(name="QA Temp", valid_from=date(2026, 1, 1))
            s.add(book)
            s.flush()
            assert book.id == 7
            s.rollback()
    finally:
        engine.dispose()


def test_price_books_index_check_and_order(migrated: str) -> None:
    c = _pg_client(migrated)
    body = c.get("/api/price-books").json()
    assert [b["id"] for b in body["items"]] == [6, 2, 3, 4, 5, 1]
    assert body["total"] == 6
    assert _scalar(
        migrated,
        "SELECT indexdef FROM pg_indexes WHERE schemaname='public' "
        "AND indexname='ux_price_books_name_ci'",
    ) == (
        "CREATE UNIQUE INDEX ux_price_books_name_ci ON public.price_books "
        "USING btree (lower((name)::text))"
    )
    engine = make_engine(migrated)
    try:
        with Session(engine) as s:
            s.add(PriceBook(name="STANDARD", valid_from=date(2026, 1, 1)))
            with pytest.raises(IntegrityError, match="ux_price_books_name_ci"):
                s.commit()
            s.rollback()
            s.add(PriceBook(name="Bad", valid_from=date(2026, 2, 1), valid_to=date(2026, 1, 31)))
            with pytest.raises(IntegrityError, match="ck_price_books_validity"):
                s.commit()
    finally:
        engine.dispose()


def test_create_price_book_id_dates_and_409(migrated: str) -> None:
    c = _pg_client(migrated)
    body = {"name": "Partner 2027", "valid_from": "2027-01-01", "valid_to": "2027-12-31"}
    r = c.post("/api/price-books", json=body)
    assert (r.status_code, r.json()["id"]) == (201, 7)
    assert r.headers["location"] == "/api/price-books/7"
    assert r.json()["created_at"] == r.json()["updated_at"]
    for name, stored in [
        ("standard", "Standard"),
        ("  partner (RETIRED) ", "Partner (retired)"),
        ("PARTNER 2027", "Partner 2027"),
    ]:
        r = c.post("/api/price-books", json={**body, "name": name})
        assert (r.status_code, r.json()) == (409, _pg_book_duplicate(stored))
    # Unicode: the Python-side lookup gives the same answer as on SQLite
    assert c.post("/api/price-books", json={**body, "name": "Élan"}).json()["id"] == 8
    r = c.post("/api/price-books", json={**body, "name": "élan"})
    assert (r.status_code, r.json()) == (409, _pg_book_duplicate("Élan"))
    # the ends of the date range and a NUL byte never reach the database as errors
    r = c.post(
        "/api/price-books",
        json={"name": "Range", "valid_from": "0001-01-01", "valid_to": "9999-12-31"},
    )
    assert (r.status_code, r.json()["valid_from"], r.json()["valid_to"]) == (
        201,
        "0001-01-01",
        "9999-12-31",
    )
    assert c.post("/api/price-books", json={**body, "name": "a\u0000b"}).status_code == 422
    assert _scalar(migrated, "SELECT COUNT(*) FROM price_books") == 9
    assert _scalar(migrated, "SELECT COUNT(*) FROM price_books WHERE created_at <> updated_at") == 0


def test_price_book_index_violation_translated_when_lookup_misses(
    migrated: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.catalog import service

    c = _pg_client(migrated)
    monkeypatch.setattr(service, "_find_price_book_by_name", lambda *a, **k: None)
    r = c.post("/api/price-books", json={"name": "STANDARD", "valid_from": "2027-01-01"})
    # the stored name is looked up again after the rollback (SQL lower() fallback)
    assert (r.status_code, r.json()) == (409, _pg_book_duplicate("Standard"))
    assert _scalar(migrated, "SELECT COUNT(*) FROM price_books") == 6
    r = c.post("/api/price-books", json={"name": "After race", "valid_from": "2027-01-01"})
    assert r.status_code == 201  # the connection is usable; the failed insert used up id 7
    assert r.json()["id"] == 8


def _pg_book_duplicate(name: str) -> dict:
    return {
        "detail": [
            {
                "loc": ["body", "name"],
                "msg": f"Price book {name} already exists",
                "type": "duplicate",
            }
        ]
    }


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


def test_change_price_exact_values_and_no_op(migrated: str) -> None:
    c = _pg_client(migrated)
    url = "/api/price-books/1/prices/5"
    row = (
        "SELECT list_price::text, pg_typeof(list_price)::text, updated_at, created_at, "
        "product_id, currency, is_active FROM price_book_entries WHERE id = 5"
    )
    before = _rows(migrated, row)[0]
    r = c.patch(url, json={"list_price": "1299.995"})
    assert (r.status_code, r.json()["list_price"]) == (200, "1299.9950"), r.text
    assert c.get(url).json() == r.json()
    after = _rows(migrated, row)[0]
    assert after[:2] == ("1299.9950", "numeric")
    assert after[2] > before[2]
    assert after[3:] == before[3:]
    for value in ("1299.995", "1299.9950", "01299.995"):
        assert c.patch(url, json={"list_price": value}).json() == r.json()
    assert _rows(migrated, row)[0] == after  # no write
    for value, stored in [
        ("99999999999999.9999", "99999999999999.9999"),
        ("99999999999999.9998", "99999999999999.9998"),  # one step apart: not a no-op
        ("-0.00", "0.0000"),
    ]:
        assert c.patch(url, json={"list_price": value}).json()["list_price"] == stored
        assert _rows(migrated, row)[0][0] == stored
    body = {"list_price": "1"}
    assert c.patch("/api/price-books/2/prices/5", json=body).status_code == 404
    assert c.patch(f"/api/price-books/1/prices/{2**31}", json=body).status_code == 404
    assert c.patch(f"/api/price-books/{2**31}/prices/5", json=body).status_code == 404
    assert c.patch(url, json={"list_price": "1\u0000"}).status_code == 422
    assert _scalar(migrated, "SELECT COUNT(*) FROM price_book_entries") == 20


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
    first = c.get("/api/categories").json()["items"][0]
    assert (first["id"], first["name"]) == (6, "Accessories")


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


def test_categories_order_matches_sqlite_and_count_in_one_query(migrated: str) -> None:
    c = _pg_client(migrated)
    for name in ("_under", "Zeta", "alpha", "Äpfel", "10 items"):
        assert c.post("/api/categories", json={"name": name}).status_code == 201
    names = [x["name"] for x in c.get("/api/categories").json()["items"]]
    # binary order on lower(name): digits, "_" (0x5F), a-z, then non-ASCII (same as SQLite)
    assert names == [
        "10 items",
        "_under",
        "Accessories",
        "alpha",
        "Hardware",
        "Networking",
        "Power",
        "Services",
        "Software",
        "Storage",
        "Zeta",
        "Äpfel",
    ]
    items = c.get("/api/categories").json()["items"]
    assert [x["product_count"] for x in items][:3] == [0, 0, 1]
    # tie on lower(name) is impossible (unique), the order is therefore total
    assert c.get("/api/categories?status=inactive").json() == {"items": [], "total": 0}


def test_duplicate_category_name_409_on_postgres(migrated: str) -> None:
    c = _pg_client(migrated)
    r = c.post("/api/categories", json={"name": "hardware"})
    assert r.status_code == 409
    assert r.json() == {
        "detail": [
            {
                "loc": ["body", "name"],
                "msg": "Category Hardware already exists",
                "type": "duplicate",
            }
        ]
    }
    # the connection and the id sequence are fine after the rejected insert
    r = c.post("/api/categories", json={"name": "Cabling"})
    assert (r.status_code, r.json()["id"]) == (201, 8)
    r = c.patch("/api/categories/8", json={"name": "SOFTWARE"})
    assert (
        r.status_code == 409 and r.json()["detail"][0]["msg"] == "Category Software already exists"
    )
    assert c.patch("/api/categories/8", json={"name": "CABLING"}).status_code == 200
    # inactive names stay taken
    assert c.post("/api/categories/6/deactivate").status_code == 200
    assert c.post("/api/categories", json={"name": "accessories"}).status_code == 409
    # Unicode: Python-side lookup gives the same answer as on SQLite
    assert c.post("/api/categories", json={"name": "Élan"}).status_code == 201
    r = c.post("/api/categories", json={"name": "élan"})
    assert (r.status_code, r.json()["detail"][0]["msg"]) == (409, "Category Élan already exists")
    assert _scalar(migrated, "SELECT COUNT(*) FROM categories") == 9


def test_category_index_violation_translated_when_lookup_misses(
    migrated: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.catalog import service

    c = _pg_client(migrated)
    monkeypatch.setattr(service, "_find_category_by_name", lambda *a, **k: None)
    r = c.post("/api/categories", json={"name": "HARDWARE"})
    assert r.status_code == 409
    # the stored name is looked up again after the rollback (SQL lower() fallback)
    assert r.json()["detail"][0]["msg"] == "Category Hardware already exists"
    r = c.patch("/api/categories/2", json={"name": "hardware"})
    assert (r.status_code, r.json()["detail"][0]["msg"]) == (
        409,
        "Category Hardware already exists",
    )
    assert _scalar(migrated, "SELECT COUNT(*) FROM categories") == 7


def test_seed_reset_restores_seven_active_categories_and_next_ids(migrated: str) -> None:
    c = _pg_client(migrated)
    assert c.post("/api/categories", json={"name": "Temp"}).json()["id"] == 8
    c.post("/api/categories/1/deactivate")
    engine = make_engine(migrated)
    try:
        with Session(engine) as s:
            seed(s, reset=True)
            rows = s.execute(
                text(
                    "SELECT id, is_active, deactivated_at IS NULL, updated_at = created_at "
                    "FROM categories ORDER BY id"
                )
            ).all()
            assert [tuple(r) for r in rows] == [(i, True, True, True) for i in range(1, 8)]
            nxt = Category(name="Next", created_at=utcnow(), updated_at=utcnow())
            s.add(nxt)
            s.flush()
            assert nxt.id == 8
            now = utcnow()
            prod = Product(sku="QA-TMP-2", name="t", category_id=1, created_at=now, updated_at=now)
            s.add(prod)
            s.flush()
            assert prod.id == 11
            s.rollback()
    finally:
        engine.dispose()


def test_price_status_round_trip_and_409(migrated: str) -> None:
    c = _pg_client(migrated)
    url = "/api/price-books/1/prices/5"
    sql = (
        "SELECT list_price::text, pg_typeof(list_price)::text, is_active, deactivated_at, "
        "updated_at FROM price_book_entries WHERE id = {}"
    )
    off = c.post(f"{url}/deactivate")
    assert off.status_code == 200, off.text
    assert off.json()["deactivated_at"] == off.json()["updated_at"]
    [(price, kind, active, deactivated, updated)] = _rows(migrated, sql.format(5))
    assert (price, kind, active) == ("1250.0000", "numeric", False)
    assert deactivated == updated
    r = c.post(f"{url}/deactivate")
    assert (r.status_code, r.json()) == (
        409,
        {"detail": "Price for SRV-R740-01 in USD is already inactive"},
    )
    assert _rows(migrated, sql.format(5)) == [(price, kind, active, deactivated, updated)]
    on = c.post(f"{url}/reactivate")
    assert (on.status_code, on.json()["is_active"], on.json()["deactivated_at"]) == (
        200,
        True,
        None,
    ), on.text
    assert on.json()["list_price"] == "1250.0000"
    assert c.post("/api/price-books/1/prices/4/deactivate").status_code == 200
    before = _rows(migrated, sql.format(4))
    r = c.post("/api/price-books/1/prices/4/reactivate")
    assert (r.status_code, r.json()) == (409, {"detail": "Product SRV-EDGE-02 is inactive"})
    assert _rows(migrated, sql.format(4)) == before
    assert c.post(f"/api/price-books/1/prices/{2**31}/deactivate").status_code == 404
    assert c.post(f"/api/price-books/{2**31}/prices/5/reactivate").status_code == 404
    assert c.delete(url).status_code == 405
    assert _scalar(migrated, "SELECT COUNT(*) FROM price_book_entries") == 20


def test_edit_price_book_409_no_op_and_date_race(
    migrated: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.catalog import service

    c = _pg_client(migrated)
    row = "SELECT name, valid_from, valid_to, updated_at FROM price_books WHERE id = 6"
    r = c.patch("/api/price-books/6", json={"name": "Élan", "valid_to": "2029-12-31"})
    assert (r.status_code, r.json()["valid_to"], r.json()["price_count"]) == (200, "2029-12-31", 0)
    stored = _rows(migrated, row)
    assert c.patch("/api/price-books/6", json={"name": " Élan "}).status_code == 200
    assert _rows(migrated, row) == stored
    r = c.patch("/api/price-books/5", json={"name": "éLAN"})
    assert (r.status_code, r.json()) == (409, _pg_book_duplicate("Élan"))
    r = c.patch("/api/price-books/6", json={"valid_to": "2025-12-31"})
    assert r.json()["detail"][0]["loc"] == ["body", "valid_to"]
    assert c.patch(f"/api/price-books/{2**31}", json={"name": "x"}).status_code == 404

    # the unique index, when the lookup misses
    with monkeypatch.context() as m:
        m.setattr(service, "_find_price_book_by_name", lambda *a, **k: None)
        r = c.patch("/api/price-books/6", json={"name": "STANDARD"})
    assert (r.status_code, r.json()) == (409, _pg_book_duplicate("Standard"))
    assert _rows(migrated, row) == stored

    # the CHECK, when the other date changes between the validation and the write
    real = service.utcnow

    def concurrent_utcnow() -> Any:
        engine = create_engine(normalise_url(migrated))
        with engine.begin() as conn:
            conn.execute(text("UPDATE price_books SET valid_from = '2028-01-01' WHERE id = 6"))
        engine.dispose()
        return real()

    with monkeypatch.context() as m:
        m.setattr(service, "utcnow", concurrent_utcnow)
        r = c.patch("/api/price-books/6", json={"valid_to": "2027-06-30"})
    assert (r.status_code, r.json()["detail"]) == (
        422,
        [
            {
                "loc": ["body", "valid_to"],
                "msg": "Valid to must be on or after valid from",
                "type": "value_error",
            }
        ],
    )
    assert _rows(migrated, row)[0][1:3] == (date(2028, 1, 1), date(2029, 12, 31))


def test_price_book_status_round_trip_and_409(migrated: str) -> None:
    c = _pg_client(migrated)
    url = "/api/price-books/1"
    book = (
        "SELECT name, valid_from, valid_to, is_active, deactivated_at, updated_at "
        "FROM price_books WHERE id = 1"
    )
    prices = "SELECT * FROM price_book_entries ORDER BY id"
    before = _rows(migrated, prices)

    off = c.post(f"{url}/deactivate")
    assert off.status_code == 200, off.text
    assert (off.json()["is_active"], off.json()["price_count"]) == (False, 11)
    assert off.json()["deactivated_at"] == off.json()["updated_at"]
    stored = _rows(migrated, book)
    [(name, _, _, active, deactivated, updated)] = stored
    assert (name, active) == ("Standard", False)
    assert deactivated == updated
    r = c.post(f"{url}/deactivate")
    assert (r.status_code, r.json()) == (409, {"detail": "Price book Standard is already inactive"})
    assert _rows(migrated, book) == stored

    on = c.post(f"{url}/reactivate")
    assert (on.status_code, on.json()["is_active"], on.json()["deactivated_at"]) == (
        200,
        True,
        None,
    ), on.text
    r = c.post(f"{url}/reactivate")
    assert (r.status_code, r.json()) == (409, {"detail": "Price book Standard is already active"})
    assert _rows(migrated, prices) == before
    for action in ("deactivate", "reactivate"):
        assert c.post(f"/api/price-books/{2**31}/{action}").status_code == 404
    assert c.delete(url).status_code == 405
    assert _scalar(migrated, "SELECT COUNT(*) FROM price_books") == 6
