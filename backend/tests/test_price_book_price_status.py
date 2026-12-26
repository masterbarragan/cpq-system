"""Slice 020: POST /api/price-books/{book_id}/prices/{price_id}/deactivate and /reactivate
(AC1-AC7). Spec steps A1-A12 and S1-S7."""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, text
from sqlalchemy.orm import Session

from app.db import make_engine
from app.seed import seed

ALL_ROWS = "SELECT * FROM price_book_entries ORDER BY id"
STATUS_COLUMNS = {"is_active", "deactivated_at", "updated_at"}
ALREADY_INACTIVE_5 = "Price for SRV-R740-01 in USD is already inactive"
ALREADY_ACTIVE_1 = "Price for CAB-CAT6A-50 in USD is already active"
INACTIVE_PRODUCT_4 = "Product SRV-EDGE-02 is inactive"


@pytest.fixture
def seeded(client: TestClient, session: Session) -> TestClient:
    seed(session, reset=True)
    return client


def _url(action: str, price_id: int | str = 5, book_id: int | str = 1) -> str:
    return f"/api/price-books/{book_id}/prices/{price_id}/{action}"


def _rows(session: Session, sql: str = ALL_ROWS) -> list[dict]:
    return [dict(r) for r in session.execute(text(sql)).mappings().all()]


def _row(session: Session, price_id: int = 5) -> dict:
    return _rows(session, f"SELECT * FROM price_book_entries WHERE id = {price_id}")[0]


def _changed_columns(before: dict, after: dict) -> set[str]:
    return {key for key in before if before[key] != after[key]}


def _inconsistent(session: Session) -> int:
    """S7: flag and timestamp always agree."""
    return session.execute(
        text(
            "SELECT COUNT(*) FROM price_book_entries WHERE (is_active = 1 AND deactivated_at "
            "IS NOT NULL) OR (is_active = 0 AND deactivated_at IS NULL)"
        )
    ).scalar_one()


def test_deactivate(seeded: TestClient, session: Session) -> None:
    """AC1, A1, S1."""
    old = seeded.get("/api/price-books/1/prices/5").json()
    before = _rows(session)

    r = seeded.post(_url("deactivate"))

    assert r.status_code == 200, r.text
    item = r.json()
    assert item == {
        **old,
        "is_active": False,
        "updated_at": item["updated_at"],
        "deactivated_at": item["updated_at"],
    }
    assert item["list_price"] == "1250.0000"
    assert item["currency"] == "USD"
    assert item["updated_at"].endswith("Z")
    assert seeded.get("/api/price-books/1/prices/5").json() == item
    after = _rows(session)
    assert _changed_columns(before[4], after[4]) == STATUS_COLUMNS
    assert after[4]["is_active"] == 0
    assert after[4]["updated_at"] > before[4]["updated_at"]
    assert after[4]["deactivated_at"] == after[4]["updated_at"]
    assert before[:4] + before[5:] == after[:4] + after[5:]
    assert _rows(
        session,
        "SELECT list_price, typeof(list_price) AS t FROM price_book_entries WHERE id = 5",
    ) == [{"list_price": "1250.0000", "t": "text"}]
    assert _inconsistent(session) == 0


def test_reactivate(seeded: TestClient, session: Session) -> None:
    """AC2, A6, S4."""
    old = seeded.get("/api/price-books/1/prices/11").json()
    before = _row(session, 11)

    r = seeded.post(_url("reactivate", 11))

    assert r.status_code == 200, r.text
    item = r.json()
    assert item == {
        **old,
        "is_active": True,
        "deactivated_at": None,
        "updated_at": item["updated_at"],
    }
    assert (item["currency"], item["list_price"]) == ("EUR", "1150.0000")
    assert seeded.get("/api/price-books/1/prices/11").json() == item
    after = _row(session, 11)
    assert _changed_columns(before, after) == STATUS_COLUMNS
    assert (after["is_active"], after["deactivated_at"]) == (1, None)
    assert after["updated_at"] > before["updated_at"]
    assert _inconsistent(session) == 0


@pytest.mark.parametrize("value", ["99999999999999.9999", "0.0050", "0.0000", "1299.9950"])
def test_round_trip_keeps_the_stored_text(seeded: TestClient, session: Session, value: str) -> None:
    """A12: deactivate then reactivate leaves the exact 4-decimal text."""
    assert seeded.patch("/api/price-books/1/prices/5", json={"list_price": value}).is_success
    before = _row(session)
    sql = "SELECT list_price, typeof(list_price) AS t FROM price_book_entries WHERE id = 5"

    off = seeded.post(_url("deactivate"))
    assert (off.status_code, off.json()["list_price"]) == (200, value), off.text
    assert _rows(session, sql) == [{"list_price": value, "t": "text"}]
    on = seeded.post(_url("reactivate"))
    assert (on.status_code, on.json()["list_price"]) == (200, value), on.text
    assert (on.json()["is_active"], on.json()["deactivated_at"]) == (True, None)
    assert seeded.get("/api/price-books/1/prices/5").json() == on.json()
    assert _rows(session, sql) == [{"list_price": value, "t": "text"}]
    assert _changed_columns(before, _row(session)) == {"updated_at"}


@pytest.mark.parametrize(
    ("setup", "action", "price_id", "detail"),
    [
        ("deactivate", "deactivate", 5, ALREADY_INACTIVE_5),
        (None, "reactivate", 1, ALREADY_ACTIVE_1),
        (None, "deactivate", 11, "Price for SRV-R740-01 in EUR is already inactive"),
        # AC4
        ("deactivate", "reactivate", 4, INACTIVE_PRODUCT_4),
        # "already active" is checked before the product
        (None, "reactivate", 4, "Price for SRV-EDGE-02 in EUR is already active"),
    ],
)
def test_409_writes_nothing(
    seeded: TestClient,
    session: Session,
    setup: str | None,
    action: str,
    price_id: int,
    detail: str,
) -> None:
    """AC3, AC4, A2, A3, A7, S2, S5: only SELECTs reach the database."""
    if setup:
        assert seeded.post(_url(setup, price_id)).status_code == 200
    before = _rows(session)
    statements: list[str] = []

    def record(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        statements.append(statement.lstrip().split()[0].upper())

    event.listen(session.get_bind(), "before_cursor_execute", record)
    try:
        r = seeded.post(_url(action, price_id))
    finally:
        event.remove(session.get_bind(), "before_cursor_execute", record)

    assert (r.status_code, r.json()) == (409, {"detail": detail})
    assert statements and set(statements) == {"SELECT"}
    assert _rows(session) == before


def test_deactivate_price_of_inactive_product(seeded: TestClient, session: Session) -> None:
    """AC4: deactivating works; only the reactivation is refused."""
    r = seeded.post(_url("deactivate", 4))
    assert (r.status_code, r.json()["is_active"]) == (200, False), r.text
    assert r.json()["product"]["is_active"] is False
    assert (_row(session, 4)["is_active"], _row(session, 4)["deactivated_at"] is None) == (0, False)


def test_reactivate_after_the_product_is_reactivated(seeded: TestClient) -> None:
    product_id = seeded.post(_url("deactivate", 4)).json()["product"]["id"]
    assert seeded.post(f"/api/products/{product_id}/reactivate").status_code == 200
    r = seeded.post(_url("reactivate", 4))
    assert (r.status_code, r.json()["is_active"]) == (200, True), r.text


@pytest.mark.parametrize(
    ("book_id", "price_id"),
    [(4, 20), (2, None)],
    ids=["inactive-book", "expired-book"],
)
def test_book_state_sets_no_rule(seeded: TestClient, book_id: int, price_id: int | None) -> None:
    if price_id is None:
        price_id = seeded.get(f"/api/price-books/{book_id}/prices").json()["items"][0]["id"]
    off = seeded.post(_url("deactivate", price_id, book_id))
    assert (off.status_code, off.json()["is_active"]) == (200, False), off.text
    on = seeded.post(_url("reactivate", price_id, book_id))
    assert (on.status_code, on.json()["is_active"]) == (200, True), on.text


@pytest.mark.parametrize("action", ["deactivate", "reactivate"])
@pytest.mark.parametrize(
    ("book_id", "price_id", "detail"),
    [
        (2, 5, "Price 5 not found in price book 2"),
        (1, 999, "Price 999 not found in price book 1"),
        (99, 5, "Price book 99 not found"),
        *[(1, i, f"Price {i} not found in price book 1") for i in (0, -1, 2**31, 2**63, 10**40)],
        *[(i, 5, f"Price book {i} not found") for i in (0, -1, 2**31, 2**63, 10**40)],
    ],
)
def test_not_found_writes_nothing(
    seeded: TestClient, session: Session, action: str, book_id: int, price_id: int, detail: str
) -> None:
    """AC5, A8-A10, S6."""
    before = _rows(session)
    r = seeded.post(_url(action, price_id, book_id))
    assert (r.status_code, r.json()) == (404, {"detail": detail})
    assert _rows(session) == before
    assert len(before) == 20


@pytest.mark.parametrize("action", ["deactivate", "reactivate"])
@pytest.mark.parametrize(
    ("book_id", "price_id", "loc"),
    [("abc", 5, ["path", "book_id"]), (1, "abc", ["path", "price_id"])],
)
def test_non_integer_path(
    seeded: TestClient, action: str, book_id: int | str, price_id: int | str, loc: list[str]
) -> None:
    r = seeded.post(_url(action, price_id, book_id))
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == loc


def test_delete_is_405_and_the_row_stays(seeded: TestClient, session: Session) -> None:
    """AC6, A11, S6."""
    before = _rows(session)
    for url in ("/api/price-books/1/prices/5", _url("deactivate"), _url("reactivate")):
        r = seeded.delete(url)
        assert (r.status_code, r.json()) == (405, {"detail": "Method Not Allowed"}), url
    assert _rows(session) == before
    assert _row(session)["id"] == 5


def test_still_listed_counted_and_unique(seeded: TestClient, session: Session) -> None:
    """AC7, A4, A5, S3."""
    assert seeded.post(_url("deactivate")).status_code == 200
    before = _rows(session)

    listing = seeded.get("/api/price-books/1/prices").json()
    assert listing["total"] == len(listing["items"]) == 11
    assert next(i for i in listing["items"] if i["id"] == 5)["is_active"] is False
    assert seeded.get("/api/price-books/1").json()["price_count"] == 11

    body = {"product_id": 5, "currency": "USD", "list_price": "1.00"}
    r = seeded.post("/api/price-books/1/prices", json=body)
    assert r.status_code == 409
    assert r.json()["detail"] == [
        {
            "loc": ["body", "product_id"],
            "msg": "SRV-R740-01 already has an inactive price in USD in this price book. "
            "Reactivate it instead.",
            "type": "duplicate",
        }
    ]
    assert _rows(session) == before


@pytest.mark.parametrize(
    ("action", "price_id", "active", "detail"),
    [
        ("deactivate", 5, False, ALREADY_INACTIVE_5),
        ("reactivate", 11, True, "Price for SRV-R740-01 in EUR is already active"),
    ],
)
def test_lost_race_is_409(
    seeded: TestClient,
    session: Session,
    db_url: str,
    action: str,
    price_id: int,
    active: bool,
    detail: str,
) -> None:
    """Another request changes the state between the read and the UPDATE: the conditional UPDATE
    matches no row, so only one of the two succeeds and nothing is written twice."""
    won: list[dict] = []
    other = make_engine(db_url)  # the other request has its own connection

    def other_request_wins(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        if statement.startswith("UPDATE price_book_entries") and not won:
            with other.begin() as winner:
                winner.execute(
                    text(
                        "UPDATE price_book_entries SET is_active = :a, deactivated_at = :d "
                        "WHERE id = :id"
                    ),
                    {
                        "a": int(active),
                        "d": None if active else "2026-01-01 00:00:00.000000",
                        "id": price_id,
                    },
                )
                sql = text(f"SELECT * FROM price_book_entries WHERE id = {price_id}")
                won.append(dict(winner.execute(sql).mappings().one()))

    event.listen(session.get_bind(), "before_cursor_execute", other_request_wins)
    try:
        r = seeded.post(_url(action, price_id))
    finally:
        event.remove(session.get_bind(), "before_cursor_execute", other_request_wins)
        other.dispose()

    assert (r.status_code, r.json()) == (409, {"detail": detail})
    assert _row(session, price_id) == won[0]


@pytest.mark.parametrize("action", ["deactivate", "reactivate"])
def test_openapi(seeded: TestClient, action: str) -> None:
    spec = seeded.get("/openapi.json").json()
    path = spec["paths"][f"/api/price-books/{{book_id}}/prices/{{price_id}}/{action}"]
    assert set(path) == {"post"}
    post = path["post"]
    assert "requestBody" not in post
    assert [p["name"] for p in post["parameters"]] == ["book_id", "price_id"]
    assert {"200", "404", "409"} <= set(post["responses"])
    ok = post["responses"]["200"]["content"]["application/json"]
    assert ok["schema"] == {"$ref": "#/components/schemas/PriceOut"}
    assert ok["example"]["list_price"] == "1250.0000"
    assert ok["example"]["is_active"] is (action == "reactivate")
    conflict = post["responses"]["409"]["content"]["application/json"]
    assert conflict["schema"] == {"$ref": "#/components/schemas/MessageResponse"}
    if action == "deactivate":
        assert conflict["example"] == {"detail": ALREADY_INACTIVE_5}
    else:
        assert [e["value"]["detail"] for e in conflict["examples"].values()] == [
            ALREADY_ACTIVE_1,
            INACTIVE_PRODUCT_4,
        ]
