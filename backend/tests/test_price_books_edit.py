"""Slice 021: PATCH /api/price-books/{id} (AC1-AC6, AC11). Spec steps A1-A19 and S1-S8."""

from collections.abc import Callable
from datetime import date, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.catalog import service
from app.catalog.schemas import PriceBookUpdate
from app.seed import seed

TODAY = date(2026, 12, 21)
REQUIRED = "Name is required"
TOO_LONG = "At most 60 characters"
BAD_CHARS = "Name contains invalid characters"
FROM_REQUIRED = "Valid from is required"
BAD_DATE = "Enter a date as YYYY-MM-DD"
TO_ORDER = "Valid to must be on or after valid from"
FROM_ORDER = "Valid from must be on or before valid to"
AT_LEAST_ONE = "At least one field is required"
SIXTY = "ABCDEFGHIJ" * 6
BOOKS_SQL = (
    "SELECT id, name, valid_from, valid_to, is_active, created_at, updated_at, deactivated_at "
    "FROM price_books ORDER BY id"
)
PRICES_SQL = "SELECT * FROM price_book_entries ORDER BY id"


def _url(price_book_id: int) -> str:
    return f"/api/price-books/{price_book_id}"


@pytest.fixture
def seeded(client: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(service, "utc_today", lambda: TODAY)
    seed(session, reset=True)
    return client


def _errors(*items: tuple[str | None, str]) -> dict:
    return {
        "detail": [
            {"loc": ["body", f] if f else ["body"], "msg": msg, "type": "value_error"}
            for f, msg in items
        ]
    }


def _duplicate(name: str) -> dict:
    return {
        "detail": [
            {
                "loc": ["body", "name"],
                "msg": f"Price book {name} already exists",
                "type": "duplicate",
            }
        ]
    }


def _rows(session: Session, sql: str) -> list[tuple]:
    return [tuple(r) for r in session.execute(text(sql)).all()]


def _book(session: Session, price_book_id: int) -> tuple:
    return next(r for r in _rows(session, BOOKS_SQL) if r[0] == price_book_id)


def _writes(session: Session, call: Callable[[], Any]) -> tuple[Any, list[str]]:
    """The result of `call` and the INSERT / UPDATE / DELETE statements it ran."""
    seen: list[str] = []

    def record(_conn: Any, _cursor: Any, statement: str, *_args: Any) -> None:
        if statement.split(None, 1)[0].upper() in ("INSERT", "UPDATE", "DELETE"):
            seen.append(statement)

    engine = session.get_bind()
    event.listen(engine, "before_cursor_execute", record)
    try:
        return call(), seen
    finally:
        event.remove(engine, "before_cursor_execute", record)


def test_spec_api_steps_and_persistence(seeded: TestClient, session: Session) -> None:
    """A1-A19 in the spec's order, followed by S1-S8."""
    created, before = _book(session, 6)[5:7]
    prices = _rows(session, PRICES_SQL)

    a1 = seeded.patch(_url(6), json={"name": "Distributor 2026", "valid_to": "2029-12-31"})
    assert a1.status_code == 200
    body = a1.json()
    assert body["updated_at"].endswith("Z")
    assert body == {
        "id": 6,
        "name": "Distributor 2026",
        "valid_from": "2026-01-01",
        "valid_to": "2029-12-31",
        "validity": "current",
        "price_count": 0,
        "is_active": True,
        "created_at": body["created_at"],
        "updated_at": body["updated_at"],
        "deactivated_at": None,
    }
    assert body == seeded.get(_url(6)).json()
    row = _book(session, 6)
    assert row[1:5] == ("Distributor 2026", "2026-01-01", "2029-12-31", 1)
    assert row[5] == created
    assert datetime.fromisoformat(row[6]) > datetime.fromisoformat(before)

    a2 = seeded.patch(_url(6), json={})
    assert (a2.status_code, a2.json()) == (422, _errors((None, AT_LEAST_ONE)))

    a3 = seeded.patch(_url(3), json={"valid_from": "2031-01-01"}).json()
    assert (a3["valid_from"], a3["name"], a3["valid_to"], a3["validity"]) == (
        "2031-01-01",
        "List 2030",
        None,
        "upcoming",
    )

    a4 = seeded.patch(_url(2), json={"valid_to": None})
    assert a4.status_code == 200
    assert (a4.json()["valid_to"], a4.json()["validity"], a4.json()["price_count"]) == (
        None,
        "current",
        2,
    )

    a5 = seeded.patch(_url(6), json={"valid_to": "2025-12-31"})
    assert (a5.status_code, a5.json()) == (422, _errors(("valid_to", TO_ORDER)))

    assert seeded.patch(_url(1), json={"valid_to": "2026-06-30"}).status_code == 200
    a6 = seeded.patch(_url(1), json={"valid_from": "2026-07-01"})
    assert (a6.status_code, a6.json()) == (422, _errors(("valid_from", FROM_ORDER)))

    a7 = seeded.patch(_url(6), json={"valid_from": "2026-06-01", "valid_to": "2026-05-31"})
    assert (a7.status_code, a7.json()) == (422, _errors(("valid_to", TO_ORDER)))
    a8 = seeded.patch(_url(6), json={"valid_from": None})
    assert (a8.status_code, a8.json()) == (422, _errors(("valid_from", FROM_REQUIRED)))
    a9 = seeded.patch(_url(6), json={"valid_to": "2027-02-29"})
    assert (a9.status_code, a9.json()) == (422, _errors(("valid_to", BAD_DATE)))
    a10 = seeded.patch(_url(6), json={"name": "STANDARD"})
    assert (a10.status_code, a10.json()) == (409, _duplicate("Standard"))
    a11 = seeded.patch(_url(6), json={"name": "partner (retired)"})
    assert (a11.status_code, a11.json()) == (409, _duplicate("Partner (retired)"))
    a12 = seeded.patch(_url(6), json={"name": "DISTRIBUTOR 2026"})
    assert (a12.status_code, a12.json()["name"]) == (200, "DISTRIBUTOR 2026")
    assert seeded.patch(_url(6), json={"name": "   "}).json() == _errors(("name", REQUIRED))
    assert seeded.patch(_url(6), json={"name": SIXTY + "K"}).json() == _errors(("name", TOO_LONG))

    noted = _book(session, 6)
    a14, writes = _writes(
        session,
        lambda: seeded.patch(
            _url(6),
            json={
                "name": "  DISTRIBUTOR 2026  ",
                "valid_from": "2026-01-01",
                "valid_to": "2029-12-31",
            },
        ),
    )
    assert (a14.status_code, writes) == (200, [])
    assert a14.json() == a12.json()
    assert _book(session, 6) == noted

    deactivated = _book(session, 4)[7]
    a15 = seeded.patch(_url(4), json={"name": "Partner (retired 2026)"}).json()
    assert (a15["name"], a15["is_active"]) == ("Partner (retired 2026)", False)
    assert _book(session, 4)[7] == deactivated

    for field, value in (("is_active", False), ("currency", "USD")):
        r = seeded.patch(_url(6), json={field: value})
        assert r.status_code == 422
        assert [e["loc"] for e in r.json()["detail"]] == [["body", field]]
    a18 = seeded.patch(_url(99), json={"name": "Ghost"})
    assert (a18.status_code, a18.json()) == (404, {"detail": "Price book 99 not found"})

    assert seeded.get(_url(1) + "/prices").json()["total"] == 11
    assert seeded.get(_url(2) + "/prices").json()["total"] == 2

    books = {r[0]: r for r in _rows(session, BOOKS_SQL)}
    assert books[2][1:4] == ("List 2025", "2025-01-01", None)
    assert books[3][1:4] == ("List 2030", "2031-01-01", None)
    assert books[1][2:4] == ("2026-01-01", "2026-06-30")
    assert books[6][1:4] == ("DISTRIBUTOR 2026", "2026-01-01", "2029-12-31")
    assert books[4][1] == "Partner (retired 2026)" and len(books) == 6
    assert _rows(session, PRICES_SQL) == prices  # S8: no price written


@pytest.mark.parametrize(
    ("body", "columns"),
    [
        ({"name": "New"}, {"name"}),
        ({"valid_from": "2025-01-01"}, {"valid_from"}),
        ({"valid_to": "2030-01-01"}, {"valid_to"}),
        ({"name": "Distributor", "valid_to": "2030-01-01"}, {"valid_to"}),
    ],
)
def test_only_changed_columns_are_written(
    seeded: TestClient, session: Session, body: dict, columns: set[str]
) -> None:
    r, writes = _writes(session, lambda: seeded.patch(_url(6), json=body))
    assert r.status_code == 200
    assert len(writes) == 1 and writes[0].startswith("UPDATE price_books SET ")
    assignments = writes[0].split(" SET ")[1].split(" WHERE ")[0].split(", ")
    assert {a.split("=")[0] for a in assignments} == columns | {"updated_at"}


@pytest.mark.parametrize(
    ("price_book_id", "body"),
    [
        (6, {"name": "Distributor"}),
        (6, {"name": " Distributor\u3000"}),
        (6, {"valid_from": "2026-01-01"}),
        (6, {"valid_to": None}),
        (2, {"valid_to": "2025-12-31"}),
        (4, {"name": "Partner (retired)"}),
    ],
)
def test_no_op_writes_nothing(
    seeded: TestClient, session: Session, price_book_id: int, body: dict
) -> None:
    current = seeded.get(_url(price_book_id)).json()
    r, writes = _writes(session, lambda: seeded.patch(_url(price_book_id), json=body))
    assert (r.status_code, r.json(), writes) == (200, current, [])


@pytest.mark.parametrize(
    ("price_book_id", "body", "expected"),
    [
        # the boundary day is allowed: a one-day book
        (6, {"valid_to": "2026-01-01"}, ("2026-01-01", "2026-01-01")),
        (2, {"valid_from": "2025-12-31"}, ("2025-12-31", "2025-12-31")),
        # both move past the stored dates
        (2, {"valid_from": "2027-01-01", "valid_to": "2027-12-31"}, ("2027-01-01", "2027-12-31")),
        (2, {"valid_from": "2027-01-01", "valid_to": None}, ("2027-01-01", None)),
        (6, {"valid_from": "9999-12-31"}, ("9999-12-31", None)),
    ],
)
def test_resulting_dates_accepted(
    seeded: TestClient, price_book_id: int, body: dict, expected: tuple
) -> None:
    r = seeded.patch(_url(price_book_id), json=body)
    assert r.status_code == 200
    assert (r.json()["valid_from"], r.json()["valid_to"]) == expected


@pytest.mark.parametrize(
    ("price_book_id", "body", "expected"),
    [
        (2, {"valid_from": "2026-01-01"}, [("valid_from", FROM_ORDER)]),
        (6, {"name": None}, [("name", REQUIRED)]),
        (6, {"name": ""}, [("name", REQUIRED)]),
        (6, {"name": "a\u0000b"}, [("name", BAD_CHARS)]),
        (6, {"valid_from": ""}, [("valid_from", BAD_DATE)]),
        (6, {"valid_from": 20260101}, [("valid_from", BAD_DATE)]),
        (6, {"valid_to": "2027-01-01T00:00:00"}, [("valid_to", BAD_DATE)]),
        (
            6,
            {"name": "", "valid_from": None, "valid_to": "x"},
            [("name", REQUIRED), ("valid_from", FROM_REQUIRED), ("valid_to", BAD_DATE)],
        ),
        # a merged-date error comes with the other field errors
        (6, {"name": "", "valid_to": "2025-12-31"}, [("name", REQUIRED), ("valid_to", TO_ORDER)]),
        (
            2,
            {"name": SIXTY + "K", "valid_from": "2026-01-01"},
            [("name", TOO_LONG), ("valid_from", FROM_ORDER)],
        ),
        # valid_to was sent but is bad: the stored end is not used against valid_from
        (2, {"valid_from": "2026-01-01", "valid_to": "x"}, [("valid_to", BAD_DATE)]),
        # merged dates come before the duplicate name check
        (6, {"name": "Standard", "valid_to": "2025-12-31"}, [("valid_to", TO_ORDER)]),
    ],
)
def test_rejected_bodies_write_nothing(
    seeded: TestClient,
    session: Session,
    price_book_id: int,
    body: dict,
    expected: list[tuple[str, str]],
) -> None:
    before = _rows(session, BOOKS_SQL)
    r = seeded.patch(_url(price_book_id), json=body)
    assert (r.status_code, r.json()) == (422, _errors(*expected))
    assert _rows(session, BOOKS_SQL) == before


@pytest.mark.parametrize("content", [b"[]", b"null", b'"x"', b"{", b"", b'{"name": "\\ud800"}'])
def test_hostile_bodies_are_422(seeded: TestClient, session: Session, content: bytes) -> None:
    before = _rows(session, BOOKS_SQL)
    r = seeded.patch(_url(6), content=content, headers={"content-type": "application/json"})
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"][0] == "body"
    assert _rows(session, BOOKS_SQL) == before


@pytest.mark.parametrize("price_book_id", [0, -1, 99, 2**31, 10**30])
def test_not_found(seeded: TestClient, session: Session, price_book_id: int) -> None:
    before = _rows(session, BOOKS_SQL)
    for body in ({"name": "Standard"}, {"valid_to": "2000-01-01"}, {"valid_from": "2030-01-01"}):
        r = seeded.patch(_url(price_book_id), json=body)
        assert (r.status_code, r.json()) == (
            404,
            {"detail": f"Price book {price_book_id} not found"},
        )
    assert _rows(session, BOOKS_SQL) == before


def test_body_errors_come_before_not_found(seeded: TestClient) -> None:
    r = seeded.patch(_url(99), json={"valid_from": "2027-01-02", "valid_to": "2027-01-01"})
    assert (r.status_code, r.json()) == (422, _errors(("valid_to", TO_ORDER)))
    r = seeded.patch(_url(99), json={})
    assert (r.status_code, r.json()) == (422, _errors((None, AT_LEAST_ONE)))


def test_non_integer_id_is_422(seeded: TestClient) -> None:
    r = seeded.patch("/api/price-books/abc", json={"name": "x"})
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == ["path", "id"]


def test_name_is_trimmed_and_unique_beyond_ascii(seeded: TestClient, session: Session) -> None:
    assert seeded.patch(_url(5), json={"name": "  Élan  "}).json()["name"] == "Élan"
    r = seeded.patch(_url(6), json={"name": "éLAN"})
    assert (r.status_code, r.json()) == (409, _duplicate("Élan"))
    assert seeded.patch(_url(5), json={"name": "ÉLAN"}).json()["name"] == "ÉLAN"  # its own
    assert seeded.patch(_url(6), json={"name": SIXTY}).json()["name"] == SIXTY
    assert _book(session, 6)[1] == SIXTY


def test_duplicate_name_writes_no_date(seeded: TestClient, session: Session) -> None:
    before = _rows(session, BOOKS_SQL)
    r = seeded.patch(_url(6), json={"name": "Standard", "valid_to": "2030-01-01"})
    assert (r.status_code, r.json()) == (409, _duplicate("Standard"))
    assert _rows(session, BOOKS_SQL) == before


def test_race_unique_index_is_translated_to_409(
    seeded: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    before = _rows(session, BOOKS_SQL)
    monkeypatch.setattr(service, "_find_price_book_by_name", lambda *a, **k: None)
    r = seeded.patch(_url(6), json={"name": "PARTNER (RETIRED)"})
    assert (r.status_code, r.json()) == (409, _duplicate("Partner (retired)"))
    assert _rows(session, BOOKS_SQL) == before
    assert seeded.patch(_url(6), json={"name": "After race"}).status_code == 200


def _concurrently(monkeypatch: pytest.MonkeyPatch, db_url: str, sql: str) -> None:
    """Commit `sql` on another connection after the request has checked the stored row and
    before it writes."""
    real = service.utcnow

    def utcnow() -> datetime:
        engine = create_engine(db_url)
        with engine.begin() as conn:
            conn.execute(text(sql))
        engine.dispose()
        monkeypatch.setattr(service, "utcnow", real)
        return real()

    monkeypatch.setattr(service, "utcnow", utcnow)


@pytest.mark.parametrize(
    ("other", "body", "field", "message"),
    [
        ("valid_from = '2027-01-01'", {"valid_to": "2026-06-30"}, "valid_to", TO_ORDER),
        ("valid_to = '2026-03-31'", {"valid_from": "2026-06-01"}, "valid_from", FROM_ORDER),
        # valid_to sent unchanged, so only valid_from is written
        (
            "valid_to = '2026-03-31'",
            {"valid_from": "2026-06-01", "valid_to": None},
            None,
            None,
        ),
    ],
)
def test_concurrent_date_changes_never_store_an_invalid_order(
    seeded: TestClient,
    session: Session,
    db_url: str,
    monkeypatch: pytest.MonkeyPatch,
    other: str,
    body: dict,
    field: str | None,
    message: str | None,
) -> None:
    _concurrently(monkeypatch, db_url, f"UPDATE price_books SET {other} WHERE id = 6")
    r = seeded.patch(_url(6), json=body)
    if field is None:
        # book 6 was open-ended when read, so the null was no change; the other save stands
        assert r.status_code == 422
        assert r.json() == _errors(("valid_to", TO_ORDER))
    else:
        assert (r.status_code, r.json()) == (422, _errors((field, message)))
    session.expire_all()
    stored = _book(session, 6)
    assert stored[3] is None or stored[3] >= stored[2]
    assert seeded.patch(_url(6), json={"name": "After race"}).status_code == 200


def test_response_shows_a_concurrent_change_of_another_column(
    seeded: TestClient, db_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    _concurrently(monkeypatch, db_url, "UPDATE price_books SET name = 'Theirs' WHERE id = 6")
    r = seeded.patch(_url(6), json={"valid_to": "2030-01-01"})
    assert (r.json()["name"], r.json()["valid_to"]) == ("Theirs", "2030-01-01")


def test_last_save_wins(seeded: TestClient, session: Session) -> None:
    assert seeded.patch(_url(5), json={"name": "QA display cases A"}).status_code == 200
    assert seeded.patch(_url(5), json={"name": "QA display cases B"}).status_code == 200
    assert _book(session, 5)[1] == "QA display cases B"


def test_other_integrity_errors_are_re_raised(seeded: TestClient, session: Session) -> None:
    data = PriceBookUpdate.model_construct(_fields_set={"valid_from"}, valid_from=None)
    with pytest.raises(IntegrityError, match="NOT NULL"):
        service.update_price_book(session, 6, data)
    assert _book(session, 6)[1] == "Distributor"


def test_openapi(seeded: TestClient) -> None:
    spec = seeded.get("/openapi.json").json()
    path = spec["paths"]["/api/price-books/{id}"]
    assert set(path) == {"get", "patch"}
    patch = path["patch"]
    assert {"200", "404", "409", "422"} <= set(patch["responses"])
    ok = patch["responses"]["200"]["content"]["application/json"]
    assert ok["example"]["name"] == "Distributor 2026"
    ref = patch["requestBody"]["content"]["application/json"]["schema"]["$ref"]
    assert ref == "#/components/schemas/PriceBookUpdate"
    schema = spec["components"]["schemas"]["PriceBookUpdate"]
    assert "required" not in schema
    assert schema["additionalProperties"] is False
    assert schema["properties"]["name"]["type"] == "string"
    assert schema["properties"]["valid_from"]["format"] == "date"
    assert {"type": "null"} in schema["properties"]["valid_to"]["anyOf"]
    assert schema["examples"][0]["valid_to"] == "2029-12-31"
