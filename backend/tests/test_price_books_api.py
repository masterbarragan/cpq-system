"""Slice 015: read-only price book list (AC1, AC2, AC3, AC7, AC9)."""

from datetime import date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.catalog import service
from app.catalog.models import Category, PriceBook, Product
from app.catalog.rules import price_book_validity
from app.seed import seed

TODAY = date(2026, 12, 21)
DAY = timedelta(days=1)

# (id, name, valid_from, valid_to, is_active, validity), in AC1 order
BOOKS = [
    (6, "Distributor", "2026-01-01", None, True, "current"),
    (2, "List 2025", "2025-01-01", "2025-12-31", True, "expired"),
    (3, "List 2030", "2030-01-01", None, True, "upcoming"),
    (4, "Partner (retired)", "2024-01-01", None, False, "current"),
    (5, "QA display cases", "2026-01-01", None, True, "current"),
    (1, "Standard", "2026-01-01", None, True, "current"),
]
KEYS = {
    "id",
    "name",
    "valid_from",
    "valid_to",
    "validity",
    "is_active",
    "created_at",
    "updated_at",
    "deactivated_at",
}


def _row(item: dict) -> tuple:
    fields = ("id", "name", "valid_from", "valid_to", "is_active", "validity")
    return tuple(item[f] for f in fields)


@pytest.fixture
def today(monkeypatch: pytest.MonkeyPatch) -> date:
    monkeypatch.setattr(service, "utc_today", lambda: TODAY)
    return TODAY


@pytest.fixture
def seeded(client: TestClient, session: Session, today: date) -> TestClient:
    seed(session, reset=True)
    return client


def test_utc_today_is_the_utc_date(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(service, "utcnow", lambda: datetime(2026, 3, 1, 23, 59, 59))
    assert service.utc_today() == date(2026, 3, 1)


@pytest.mark.parametrize(
    ("valid_from", "valid_to", "expected"),
    [
        (TODAY - DAY, TODAY, "current"),  # last day is included
        (TODAY - 2 * DAY, TODAY - DAY, "expired"),
        (TODAY, None, "current"),  # first day is included
        (TODAY + DAY, None, "upcoming"),
        (TODAY, TODAY, "current"),  # one-day book
        (TODAY + DAY, TODAY + 2 * DAY, "upcoming"),
        (date(2000, 1, 1), None, "current"),
    ],
)
def test_validity_rule(valid_from: date, valid_to: date | None, expected: str) -> None:
    assert price_book_validity(valid_from, valid_to, TODAY) == expected


@pytest.mark.parametrize("is_active", [True, False])
@pytest.mark.parametrize(
    ("valid_from", "valid_to", "expected"),
    [
        (TODAY - DAY, TODAY, "current"),
        (TODAY - 2 * DAY, TODAY - DAY, "expired"),
        (TODAY, None, "current"),
        (TODAY + DAY, None, "upcoming"),
    ],
)
def test_api_validity_boundaries(
    seeded: TestClient,
    session: Session,
    valid_from: date,
    valid_to: date | None,
    expected: str,
    is_active: bool,
) -> None:
    book = session.get(PriceBook, 6)
    book.valid_from, book.valid_to, book.is_active = valid_from, valid_to, is_active
    session.commit()
    assert seeded.get("/api/price-books/6").json()["validity"] == expected
    listed = {b["id"]: b for b in seeded.get("/api/price-books").json()["items"]}
    assert listed[6]["validity"] == expected


def test_list(seeded: TestClient) -> None:
    r = seeded.get("/api/price-books")
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"items", "total"}
    assert body["total"] == 6
    assert [_row(b) for b in body["items"]] == BOOKS
    for item in body["items"]:
        assert set(item) == KEYS
        assert item["created_at"].endswith("Z") and item["updated_at"].endswith("Z")
        if item["is_active"]:
            assert item["deactivated_at"] is None
        else:
            assert item["deactivated_at"].endswith("Z")


def test_list_ignores_unknown_query_parameters(seeded: TestClient) -> None:
    r = seeded.get("/api/price-books?status=inactive&q=zzz&sort=id")
    assert (r.status_code, r.json()["total"]) == (200, 6)


def test_list_order_ignores_case_then_id(client: TestClient, session: Session) -> None:
    for bid, name in [(1, "beta"), (2, "Gamma"), (3, "alpha"), (4, "Delta")]:
        session.add(PriceBook(id=bid, name=name, valid_from=date(2026, 1, 1)))
    session.commit()
    names = [b["name"] for b in client.get("/api/price-books").json()["items"]]
    assert names == ["alpha", "beta", "Delta", "Gamma"]


def test_get_one(seeded: TestClient) -> None:
    r = seeded.get("/api/price-books/1")
    assert r.status_code == 200
    assert _row(r.json()) == BOOKS[-1]
    assert r.json() == seeded.get("/api/price-books").json()["items"][-1]


@pytest.mark.parametrize("price_book_id", [99, 0, -1, 2**31, 2**70])
def test_get_not_found(seeded: TestClient, price_book_id: int) -> None:
    r = seeded.get(f"/api/price-books/{price_book_id}")
    assert r.status_code == 404
    assert r.json() == {"detail": f"Price book {price_book_id} not found"}


def test_get_non_integer_id_is_422(seeded: TestClient) -> None:
    r = seeded.get("/api/price-books/abc")
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == ["path", "id"]


def test_singular_path_is_404(seeded: TestClient) -> None:
    r = seeded.get("/api/price-book")
    assert (r.status_code, r.json()) == (404, {"detail": "Not Found"})


def test_no_write_endpoints(seeded: TestClient) -> None:
    assert seeded.post("/api/price-books", json={}).status_code == 405
    assert seeded.patch("/api/price-books/1", json={}).status_code == 405
    assert seeded.delete("/api/price-books/1").status_code == 405


def test_reading_writes_nothing(seeded: TestClient, session: Session) -> None:
    sql = text("SELECT COUNT(*), MAX(updated_at) FROM price_books")
    before = tuple(session.execute(sql).one())
    seeded.get("/api/price-books")
    seeded.get("/api/price-books/1")
    assert tuple(session.execute(sql).one()) == before


def test_empty(client: TestClient, session: Session) -> None:
    seed(session, reset=True)
    seed(session, reset=True, empty=True)
    r = client.get("/api/price-books")
    assert (r.status_code, r.json()) == (200, {"items": [], "total": 0})
    assert session.scalar(select(func.count()).select_from(Product)) == 0
    assert session.scalar(select(func.count()).select_from(Category)) == 7


@pytest.mark.parametrize("reset", [True, False])
def test_seed_twice_is_stable(session: Session, reset: bool) -> None:
    seed(session, reset=reset)
    seed(session, reset=reset)
    rows = session.execute(
        text(
            "SELECT id, name, valid_from, valid_to, is_active, deactivated_at IS NOT NULL "
            "FROM price_books ORDER BY id"
        )
    ).all()
    assert [tuple(r) for r in rows] == [
        (i, name, start, end, int(active), int(not active))
        for i, name, start, end, active, _ in sorted(BOOKS)
    ]
    assert session.scalar(text("SELECT COUNT(DISTINCT lower(name)) FROM price_books")) == 6


@pytest.mark.parametrize("name", ["Standard", "STANDARD", "partner (RETIRED)"])
def test_name_unique_ignoring_case(session: Session, name: str) -> None:
    seed(session, reset=True)
    session.add(PriceBook(name=name, valid_from=date(2026, 1, 1)))
    with pytest.raises(IntegrityError, match="ux_price_books_name_ci"):
        session.flush()
    session.rollback()


def test_index_on_lower_name_exists(session: Session) -> None:
    sql = session.execute(
        text("SELECT sql FROM sqlite_master WHERE type='index' AND name='ux_price_books_name_ci'")
    ).scalar_one()
    assert "UNIQUE" in sql and "lower(name)" in sql


def test_db_rejects_end_before_start(session: Session) -> None:
    insert = text(
        "INSERT INTO price_books (name, valid_from, valid_to, is_active, created_at, updated_at) "
        "VALUES (:n, '2026-02-01', :end, 1, datetime('now'), datetime('now'))"
    )
    with pytest.raises(IntegrityError, match="ck_price_books_validity"):
        session.execute(insert, {"n": "QA bad dates", "end": "2026-01-31"})
    session.rollback()
    session.execute(insert, {"n": "One day", "end": "2026-02-01"})  # same day is allowed
    session.rollback()
