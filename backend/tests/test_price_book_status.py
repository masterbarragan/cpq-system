"""Slice 022: POST /api/price-books/{id}/deactivate and /reactivate (AC1-AC6). Spec steps
A1-A10 and S1-S7."""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, text
from sqlalchemy.orm import Session

from app.db import make_engine
from app.seed import seed

BOOKS = "SELECT * FROM price_books ORDER BY id"
PRICES = "SELECT * FROM price_book_entries ORDER BY id"
STATUS_COLUMNS = {"is_active", "deactivated_at", "updated_at"}
ALREADY_INACTIVE = "Price book Standard is already inactive"
ALREADY_ACTIVE = "Price book QA display cases is already active"


@pytest.fixture
def seeded(client: TestClient, session: Session) -> TestClient:
    seed(session, reset=True)
    return client


def _url(action: str, book_id: int | str = 1) -> str:
    return f"/api/price-books/{book_id}/{action}"


def _rows(session: Session, sql: str) -> list[dict]:
    return [dict(r) for r in session.execute(text(sql)).mappings().all()]


def _book(session: Session, book_id: int = 1) -> dict:
    return _rows(session, f"SELECT * FROM price_books WHERE id = {book_id}")[0]


def _changed_columns(before: dict, after: dict) -> set[str]:
    return {key for key in before if before[key] != after[key]}


def _inconsistent(session: Session) -> int:
    """S6: flag and timestamp always agree."""
    return session.execute(
        text(
            "SELECT COUNT(*) FROM price_books WHERE (is_active = 1 AND deactivated_at "
            "IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL)"
        )
    ).scalar_one()


def test_deactivate(seeded: TestClient, session: Session) -> None:
    """AC1, AC2, A1, A2, S1, S2."""
    old = seeded.get("/api/price-books/1").json()
    prices_before = _rows(session, PRICES)
    listed_before = seeded.get("/api/price-books/1/prices").json()
    books_before = _rows(session, BOOKS)

    r = seeded.post(_url("deactivate"))

    assert r.status_code == 200, r.text
    item = r.json()
    assert item == {
        **old,
        "is_active": False,
        "updated_at": item["updated_at"],
        "deactivated_at": item["updated_at"],
    }
    assert (item["name"], item["valid_from"], item["valid_to"]) == ("Standard", "2026-01-01", None)
    assert (item["validity"], item["price_count"]) == ("current", 11)
    assert item["updated_at"].endswith("Z")
    assert seeded.get("/api/price-books/1").json() == item
    books_after = _rows(session, BOOKS)
    assert _changed_columns(books_before[0], books_after[0]) == STATUS_COLUMNS
    assert books_after[0]["updated_at"] > books_before[0]["updated_at"]
    assert books_after[0]["deactivated_at"] == books_after[0]["updated_at"]
    assert books_after[1:] == books_before[1:]
    assert _rows(session, PRICES) == prices_before
    assert seeded.get("/api/price-books/1/prices").json() == listed_before
    of_book = [p for p in prices_before if p["price_book_id"] == 1]
    assert (len(of_book), sum(p["is_active"] for p in of_book)) == (11, 10)
    assert _inconsistent(session) == 0


def test_reactivate(seeded: TestClient, session: Session) -> None:
    """AC2, AC3, A5, S4."""
    old = seeded.get("/api/price-books/4").json()
    assert old["is_active"] is False
    before = _book(session, 4)
    prices_before = _rows(session, PRICES)

    r = seeded.post(_url("reactivate", 4))

    assert r.status_code == 200, r.text
    item = r.json()
    assert item == {
        **old,
        "is_active": True,
        "deactivated_at": None,
        "updated_at": item["updated_at"],
    }
    assert seeded.get("/api/price-books/4").json() == item
    after = _book(session, 4)
    assert _changed_columns(before, after) == STATUS_COLUMNS
    assert (after["is_active"], after["deactivated_at"]) == (1, None)
    assert after["updated_at"] > before["updated_at"]
    assert _rows(session, PRICES) == prices_before
    assert _inconsistent(session) == 0


@pytest.mark.parametrize(
    ("setup", "action", "book_id", "detail"),
    [
        ("deactivate", "deactivate", 1, ALREADY_INACTIVE),
        (None, "reactivate", 5, ALREADY_ACTIVE),
        (None, "deactivate", 4, "Price book Partner (retired) is already inactive"),
    ],
)
def test_409_writes_nothing(
    seeded: TestClient,
    session: Session,
    setup: str | None,
    action: str,
    book_id: int,
    detail: str,
) -> None:
    """AC4, A3, A4, S3: only SELECTs reach the database."""
    if setup:
        assert seeded.post(_url(setup, book_id)).status_code == 200
    before = (_rows(session, BOOKS), _rows(session, PRICES))
    statements: list[str] = []

    def record(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        statements.append(statement.lstrip().split()[0].upper())

    event.listen(session.get_bind(), "before_cursor_execute", record)
    try:
        r = seeded.post(_url(action, book_id))
    finally:
        event.remove(session.get_bind(), "before_cursor_execute", record)

    assert (r.status_code, r.json()) == (409, {"detail": detail})
    assert statements and set(statements) == {"SELECT"}
    assert (_rows(session, BOOKS), _rows(session, PRICES)) == before


@pytest.mark.parametrize("action", ["deactivate", "reactivate"])
@pytest.mark.parametrize("book_id", [99, 0, -1, 2**31, 2**63, 10**40])
def test_not_found_writes_nothing(
    seeded: TestClient, session: Session, action: str, book_id: int
) -> None:
    """AC5, A6, S5."""
    before = _rows(session, BOOKS)
    r = seeded.post(_url(action, book_id))
    assert (r.status_code, r.json()) == (404, {"detail": f"Price book {book_id} not found"})
    assert _rows(session, BOOKS) == before
    assert len(before) == 6


@pytest.mark.parametrize("action", ["deactivate", "reactivate"])
def test_non_integer_id(seeded: TestClient, action: str) -> None:
    r = seeded.post(_url(action, "abc"))
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == ["path", "id"]


def test_delete_is_405_and_the_row_stays(seeded: TestClient, session: Session) -> None:
    """AC5, A7, S5."""
    before = _rows(session, BOOKS)
    for url in ("/api/price-books/1", _url("deactivate"), _url("reactivate")):
        r = seeded.delete(url)
        assert (r.status_code, r.json()) == (405, {"detail": "Method Not Allowed"}), url
    assert _rows(session, BOOKS) == before


def test_inactive_book_is_listed_edited_and_priced(seeded: TestClient, session: Session) -> None:
    """AC6, A8-A10, S6, S7."""
    assert seeded.post(_url("deactivate")).status_code == 200

    listing = seeded.get("/api/price-books").json()
    assert listing["total"] == len(listing["items"]) == 6
    active = {b["name"]: b["is_active"] for b in listing["items"]}
    assert (active["Standard"], active["Partner (retired)"]) == (False, False)

    r = seeded.patch("/api/price-books/1", json={"valid_to": "2029-12-31"})
    assert (r.status_code, r.json()["is_active"]) == (200, False), r.text
    body = {"product_id": 5, "currency": "GBP", "list_price": "1050.00"}
    r = seeded.post("/api/price-books/1/prices", json=body)
    assert (r.status_code, r.json()["id"]) == (201, 21), r.text
    r = seeded.patch("/api/price-books/1/prices/21", json={"list_price": "1060"})
    assert (r.status_code, r.json()["list_price"]) == (200, "1060.0000"), r.text
    for action in ("deactivate", "reactivate"):
        assert seeded.post(f"/api/price-books/1/prices/21/{action}").status_code == 200
    assert _book(session)["is_active"] == 0

    r = seeded.post(_url("reactivate"))
    assert (r.status_code, r.json()["is_active"], r.json()["deactivated_at"]) == (200, True, None)
    assert (r.json()["valid_to"], r.json()["price_count"]) == ("2029-12-31", 12)
    assert _inconsistent(session) == 0


@pytest.mark.parametrize(
    ("action", "book_id", "active", "detail"),
    [
        ("deactivate", 1, False, ALREADY_INACTIVE),
        ("reactivate", 4, True, "Price book Partner (retired) is already active"),
    ],
)
def test_lost_race_is_409(
    seeded: TestClient,
    session: Session,
    db_url: str,
    action: str,
    book_id: int,
    active: bool,
    detail: str,
) -> None:
    """Another request changes the state between the read and the UPDATE: the conditional UPDATE
    matches no row, so only one of the two succeeds and nothing is written twice."""
    won: list[dict] = []
    other = make_engine(db_url)  # the other request has its own connection

    def other_request_wins(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        if statement.startswith("UPDATE price_books") and not won:
            with other.begin() as winner:
                winner.execute(
                    text(
                        "UPDATE price_books SET is_active = :a, deactivated_at = :d WHERE id = :id"
                    ),
                    {
                        "a": int(active),
                        "d": None if active else "2026-01-01 00:00:00.000000",
                        "id": book_id,
                    },
                )
                sql = text(f"SELECT * FROM price_books WHERE id = {book_id}")
                won.append(dict(winner.execute(sql).mappings().one()))

    event.listen(session.get_bind(), "before_cursor_execute", other_request_wins)
    try:
        r = seeded.post(_url(action, book_id))
    finally:
        event.remove(session.get_bind(), "before_cursor_execute", other_request_wins)
        other.dispose()

    assert (r.status_code, r.json()) == (409, {"detail": detail})
    assert _book(session, book_id) == won[0]


@pytest.mark.parametrize("action", ["deactivate", "reactivate"])
def test_openapi(seeded: TestClient, action: str) -> None:
    spec = seeded.get("/openapi.json").json()
    path = spec["paths"][f"/api/price-books/{{id}}/{action}"]
    assert set(path) == {"post"}
    post = path["post"]
    assert "requestBody" not in post
    assert [p["name"] for p in post["parameters"]] == ["id"]
    assert {"200", "404", "409"} <= set(post["responses"])
    ok = post["responses"]["200"]["content"]["application/json"]
    assert ok["schema"] == {"$ref": "#/components/schemas/PriceBookOut"}
    assert ok["example"]["is_active"] is (action == "reactivate")
    for status, detail in (
        ("404", "Price book 99 not found"),
        ("409", ALREADY_INACTIVE if action == "deactivate" else ALREADY_ACTIVE),
    ):
        content = post["responses"][status]["content"]["application/json"]
        assert content["schema"] == {"$ref": "#/components/schemas/MessageResponse"}
        assert content["example"] == {"detail": detail}
