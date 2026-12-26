"""Slice 017: GET /api/currencies, GET /api/price-books/{id}/prices, price_count and the seed."""

from collections.abc import Iterator
from contextlib import contextmanager
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.catalog.models import Currency, PriceBook, PriceBookEntry, Product
from app.seed import seed

CURRENCIES = [
    {"code": "EUR", "name": "Euro", "minor_units": 2},
    {"code": "GBP", "name": "Pound sterling", "minor_units": 2},
    {"code": "JPY", "name": "Japanese yen", "minor_units": 0},
    {"code": "USD", "name": "US dollar", "minor_units": 2},
]
# (id, book, product, currency, list_price, is_active): the spec's seed table
SEED_PRICES = [
    (1, 1, 1, "USD", "129.9000", 1),
    (2, 1, 2, "GBP", "899.0000", 1),
    (3, 1, 3, "USD", "2399.9900", 1),
    (4, 1, 4, "EUR", "745.2500", 1),
    (5, 1, 5, "USD", "1250.0000", 1),
    (6, 1, 6, "EUR", "3150.4950", 1),
    (7, 1, 7, "USD", "499.0000", 1),
    (8, 1, 8, "JPY", "150000.0000", 1),
    (9, 1, 9, "USD", "1890.0000", 1),
    (10, 1, 10, "USD", "1249.9900", 1),
    (11, 1, 5, "EUR", "1150.0000", 0),
    (12, 5, 1, "USD", "0.0050", 1),
    (13, 5, 2, "USD", "0.0049", 1),
    (14, 5, 3, "JPY", "1234.5000", 1),
    (15, 5, 5, "USD", "99999999999999.9999", 1),
    (16, 5, 7, "GBP", "0.0000", 1),
    (17, 2, 3, "USD", "2299.0000", 1),
    (18, 2, 5, "USD", "1199.0000", 1),
    (19, 3, 5, "USD", "1299.0000", 1),
    (20, 4, 5, "USD", "999.0000", 1),
]
COUNTS = {
    "Distributor": 0,
    "List 2025": 2,
    "List 2030": 1,
    "Partner (retired)": 1,
    "QA display cases": 5,
    "Standard": 11,
}
ITEM_KEYS = {
    "id",
    "price_book_id",
    "product",
    "currency",
    "list_price",
    "is_active",
    "created_at",
    "updated_at",
    "deactivated_at",
}


@pytest.fixture
def seeded(client: TestClient, session: Session) -> TestClient:
    seed(session, reset=True)
    return client


def _prices(c: TestClient, book_id: int) -> list[dict]:
    r = c.get(f"/api/price-books/{book_id}/prices")
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"items", "total"} and body["total"] == len(body["items"])
    return body["items"]


def _short(items: list[dict]) -> list[tuple[str, str, str]]:
    return [(i["product"]["sku"], i["currency"], i["list_price"]) for i in items]


@contextmanager
def _selects(session: Session) -> Iterator[list[str]]:
    seen: list[str] = []

    def record(_c, _cur, statement, *_a) -> None:
        if statement.lstrip().upper().startswith("SELECT"):
            seen.append(statement)

    engine = session.get_bind()
    event.listen(engine, "before_cursor_execute", record)
    try:
        yield seen
    finally:
        event.remove(engine, "before_cursor_execute", record)


def test_currencies(seeded: TestClient) -> None:
    r = seeded.get("/api/currencies")
    assert (r.status_code, r.json()) == (200, {"items": CURRENCIES, "total": 4})


def test_currencies_without_seed_is_empty(client: TestClient) -> None:
    assert client.get("/api/currencies").json() == {"items": [], "total": 0}


def test_standard_prices_order_and_shape(seeded: TestClient) -> None:
    items = _prices(seeded, 1)
    assert [(i["product"]["sku"], i["currency"]) for i in items] == [
        ("CAB-CAT6A-50", "USD"),
        ("LIC-VPN-100", "GBP"),
        ("NET-SW48-POE", "USD"),
        ("SRV-EDGE-02", "EUR"),
        ("SRV-R740-01", "EUR"),
        ("SRV-R740-01", "USD"),
        ("STO-NAS-24T", "EUR"),
        ("SUP-PRM-1Y", "USD"),
        ("SVC-INST-DAY", "JPY"),
        ("SW-ERP-ENT", "USD"),
        ("UPS-3KVA-RM", "USD"),
    ]
    for item in items:
        assert set(item) == ITEM_KEYS
        assert set(item["product"]) == {"id", "sku", "name", "is_active"}
        assert item["price_book_id"] == 1
        assert item["created_at"].endswith("Z") and item["updated_at"].endswith("Z")

    nas = items[6]
    assert {k: v for k, v in nas.items() if k not in ("created_at", "updated_at")} == {
        "id": 6,
        "price_book_id": 1,
        "product": {
            "id": 6,
            "sku": "STO-NAS-24T",
            "name": "NAS Appliance 24 TB, 4-bay",
            "is_active": True,
        },
        "currency": "EUR",
        "list_price": "3150.4950",
        "is_active": True,
        "deactivated_at": None,
    }
    inactive_price = items[4]
    assert (inactive_price["id"], inactive_price["list_price"]) == (11, "1150.0000")
    assert inactive_price["is_active"] is False
    assert inactive_price["deactivated_at"].endswith("Z")
    edge = items[3]
    assert (edge["product"]["sku"], edge["product"]["is_active"]) == ("SRV-EDGE-02", False)
    assert (edge["is_active"], edge["list_price"]) == (True, "745.2500")
    assert items[8]["list_price"] == "150000.0000"


def test_qa_display_cases_are_exact_strings(seeded: TestClient) -> None:
    assert _short(_prices(seeded, 5)) == [
        ("CAB-CAT6A-50", "USD", "0.0050"),
        ("LIC-VPN-100", "USD", "0.0049"),
        ("NET-SW48-POE", "JPY", "1234.5000"),
        ("SRV-R740-01", "USD", "99999999999999.9999"),
        ("SUP-PRM-1Y", "GBP", "0.0000"),
    ]
    raw = seeded.get("/api/price-books/5/prices").text
    assert raw.count('"list_price":') == 5 == raw.count('"list_price":"')


@pytest.mark.parametrize(
    ("book_id", "expected"),
    [
        (2, [("NET-SW48-POE", "USD", "2299.0000"), ("SRV-R740-01", "USD", "1199.0000")]),
        (3, [("SRV-R740-01", "USD", "1299.0000")]),
        (4, [("SRV-R740-01", "USD", "999.0000")]),
        (6, []),
    ],
)
def test_other_books(seeded: TestClient, book_id: int, expected: list) -> None:
    assert _short(_prices(seeded, book_id)) == expected


@pytest.mark.parametrize("book_id", [99, 0, -1, 2**31, 2**70])
def test_prices_of_unknown_book_is_404(seeded: TestClient, book_id: int) -> None:
    r = seeded.get(f"/api/price-books/{book_id}/prices")
    assert (r.status_code, r.json()) == (404, {"detail": f"Price book {book_id} not found"})


def test_prices_non_integer_id_is_422(seeded: TestClient) -> None:
    r = seeded.get("/api/price-books/abc/prices")
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == ["path", "id"]


def test_sku_order_is_binary_then_currency(seeded: TestClient, session: Session) -> None:
    session.get(Product, 1).sku = "ZZ-1"
    session.get(Product, 2).sku = "ZZ1"
    session.commit()
    skus = [(i["product"]["sku"], i["currency"]) for i in _prices(seeded, 5)]
    assert skus[-2:] == [("ZZ-1", "USD"), ("ZZ1", "USD")]  # "-" sorts before "1"


def test_renamed_product_shows_on_its_price(seeded: TestClient) -> None:
    name = "NAS Appliance 24 TB, 4-bay, v2"
    assert seeded.patch("/api/products/6", json={"name": name}).status_code == 200
    assert _prices(seeded, 1)[6]["product"]["name"] == name


@pytest.mark.parametrize(
    ("url", "queries"),
    [
        ("/api/price-books", 1),
        ("/api/price-books/1", 1),
        ("/api/price-books/1/prices", 2),  # the book exists?, then prices joined to products
        ("/api/currencies", 1),
    ],
)
def test_no_n_plus_one(seeded: TestClient, session: Session, url: str, queries: int) -> None:
    session.expunge_all()  # nothing comes from the identity map
    with _selects(session) as seen:
        assert seeded.get(url).status_code == 200
    assert len(seen) == queries, seen


def test_price_count_on_list_and_detail(seeded: TestClient) -> None:
    items = seeded.get("/api/price-books").json()["items"]
    assert {b["name"]: b["price_count"] for b in items} == COUNTS
    for book in items:
        assert seeded.get(f"/api/price-books/{book['id']}").json() == book
        assert len(_prices(seeded, book["id"])) == book["price_count"]


def test_new_price_book_has_price_count_zero(seeded: TestClient) -> None:
    r = seeded.post("/api/price-books", json={"name": "New", "valid_from": "2027-01-01"})
    assert (r.status_code, r.json()["price_count"]) == (201, 0)
    assert _prices(seeded, r.json()["id"]) == []


def test_reading_writes_nothing(seeded: TestClient, session: Session) -> None:
    sql = text("SELECT COUNT(*), MAX(updated_at) FROM price_book_entries")
    before = tuple(session.execute(sql).one())
    for url in ("/api/currencies", "/api/price-books", "/api/price-books/5/prices"):
        assert seeded.get(url).status_code == 200
    assert tuple(session.execute(sql).one()) == before


def test_no_write_endpoints(seeded: TestClient) -> None:
    assert seeded.delete("/api/price-books/1/prices").status_code == 405  # POST: slice 018
    assert seeded.post("/api/currencies", json={}).status_code == 405


def test_openapi_list_price_is_a_string(seeded: TestClient) -> None:
    spec = seeded.get("/openapi.json").json()
    assert spec["components"]["schemas"]["PriceOut"]["properties"]["list_price"]["type"] == "string"
    assert "/api/price-books/{id}/prices" in spec["paths"]
    assert "/api/currencies" in spec["paths"]


# --- seed and database constraints (AC12) ---


def _rows(session: Session, sql: str) -> list[tuple]:
    return [tuple(r) for r in session.execute(text(sql)).all()]


@pytest.mark.parametrize("reset", [True, False])
def test_seed_twice_stores_every_value_exactly(session: Session, reset: bool) -> None:
    seed(session, reset=reset)
    seed(session, reset=reset)
    assert (
        _rows(
            session,
            "SELECT id, price_book_id, product_id, currency, list_price, is_active "
            "FROM price_book_entries ORDER BY id",
        )
        == SEED_PRICES
    )
    assert _rows(
        session,
        "SELECT COUNT(*) FROM price_book_entries "
        "WHERE typeof(list_price) <> 'text' OR list_price LIKE '-%'",
    ) == [(0,)]
    assert _rows(
        session,
        "SELECT COUNT(*) FROM price_book_entries WHERE (is_active = 1) <> (deactivated_at IS NULL)",
    ) == [(0,)]
    assert _rows(
        session,
        "SELECT COUNT(*) FROM price_book_entries e "
        "LEFT JOIN price_books b ON b.id = e.price_book_id "
        "LEFT JOIN products p ON p.id = e.product_id "
        "LEFT JOIN currencies c ON c.code = e.currency "
        "WHERE b.id IS NULL OR p.id IS NULL OR c.code IS NULL",
    ) == [(0,)]
    assert _rows(session, "SELECT code, name, minor_units FROM currencies ORDER BY code") == [
        tuple(c.values()) for c in CURRENCIES
    ]
    value = session.get(PriceBookEntry, 15).list_price
    assert value == Decimal("99999999999999.9999") and str(value) == "99999999999999.9999"


def test_seed_empty_and_reseed(session: Session) -> None:
    def counts() -> tuple[int, ...]:
        return tuple(
            session.scalar(select(func.count()).select_from(m))
            for m in (PriceBookEntry, PriceBook, Currency)
        )

    seed(session, reset=True)
    assert counts() == (20, 6, 4)
    seed(session, reset=True, empty=True)
    assert counts() == (0, 0, 4)
    seed(session, reset=True)
    assert counts() == (20, 6, 4)


def test_seed_empty_on_a_fresh_database_loads_currencies(session: Session) -> None:
    seed(session, empty=True)
    assert session.scalar(select(func.count()).select_from(Currency)) == 4


def test_seed_restores_currency_reference_data(session: Session) -> None:
    seed(session, reset=True)
    session.execute(text("UPDATE currencies SET minor_units = 3 WHERE code = 'USD'"))
    session.commit()
    seed(session)
    assert _rows(session, "SELECT minor_units FROM currencies WHERE code = 'USD'") == [(2,)]


INSERT = text(
    "INSERT INTO price_book_entries (price_book_id, product_id, currency, list_price, is_active, "
    "created_at, updated_at) VALUES (:b, :p, :c, :v, :a, datetime('now'), datetime('now'))"
)


@pytest.mark.parametrize(
    ("params", "error"),
    [
        ({"b": 1, "p": 5, "c": "USD", "v": "1.0000", "a": 1}, "UNIQUE constraint failed"),
        # unique across inactive prices too (id 11 is inactive)
        ({"b": 1, "p": 5, "c": "EUR", "v": "1.0000", "a": 1}, "UNIQUE constraint failed"),
        (
            {"b": 6, "p": 1, "c": "USD", "v": "-1.0000", "a": 1},
            "CHECK constraint failed: ck_price_book_entries_list_price_nonneg",
        ),
        (
            {"b": 6, "p": 1, "c": "USD", "v": "-0.0001", "a": 1},
            "CHECK constraint failed: ck_price_book_entries_list_price_nonneg",
        ),
        ({"b": 99, "p": 1, "c": "USD", "v": "1.0000", "a": 1}, "FOREIGN KEY"),
        ({"b": 6, "p": 99, "c": "USD", "v": "1.0000", "a": 1}, "FOREIGN KEY"),
        ({"b": 6, "p": 1, "c": "XXX", "v": "1.0000", "a": 1}, "FOREIGN KEY"),
    ],
)
def test_database_constraints(session: Session, params: dict, error: str) -> None:
    seed(session, reset=True)
    with pytest.raises(IntegrityError, match=error):
        session.execute(INSERT, params)
    session.rollback()
    assert session.scalar(select(func.count()).select_from(PriceBookEntry)) == 20


@pytest.mark.parametrize("minor_units", [-1, 5])
def test_currency_minor_units_check(session: Session, minor_units: int) -> None:
    session.add(Currency(code="ABC", name="x", minor_units=minor_units))
    with pytest.raises(IntegrityError, match="ck_currencies_minor_units"):
        session.flush()
    session.rollback()


def test_sqlite_column_type_and_indexes(session: Session) -> None:
    assert _rows(
        session,
        "SELECT type FROM pragma_table_info('price_book_entries') WHERE name = 'list_price'",
    ) == [("VARCHAR(24)",)]
    names = [
        r[0]
        for r in _rows(
            session,
            "SELECT name FROM sqlite_master WHERE type = 'index' "
            "AND tbl_name = 'price_book_entries' ORDER BY name",
        )
    ]
    assert names == [
        "ix_price_book_entries_price_book_id",
        "ux_price_book_entries_book_product_currency",
    ]
