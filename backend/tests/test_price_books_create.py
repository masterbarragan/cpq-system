"""Slice 016: POST /api/price-books (AC1-AC6). Spec steps A1-A25 and S1-S6."""

from datetime import date, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.catalog import service
from app.catalog.models import PriceBook
from app.catalog.rules import parse_iso_date
from app.seed import seed

TODAY = date(2026, 12, 21)
URL = "/api/price-books"
REQUIRED = "Name is required"
TOO_LONG = "At most 60 characters"
BAD_CHARS = "Name contains invalid characters"
FROM_REQUIRED = "Valid from is required"
BAD_DATE = "Enter a date as YYYY-MM-DD"
BACKWARDS = "Valid to must be on or after valid from"
SIXTY = "ABCDEFGHIJ" * 6


@pytest.fixture
def seeded(client: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(service, "utc_today", lambda: TODAY)
    seed(session, reset=True)
    return client


def _body(name: str = "QA book", valid_from: Any = "2027-01-01", **extra: Any) -> dict:
    return {"name": name, "valid_from": valid_from, **extra}


def _errors(*items: tuple[str, str]) -> dict:
    return {"detail": [{"loc": ["body", f], "msg": msg, "type": "value_error"} for f, msg in items]}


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


def _count(session: Session) -> int:
    return session.scalar(text("SELECT COUNT(*) FROM price_books"))


def test_spec_api_steps_and_persistence(seeded: TestClient, session: Session) -> None:
    """A1-A25 in the spec's order, followed by S1-S6."""
    a1 = seeded.post(
        URL,
        json={"name": "Partner 2027", "valid_from": "2027-01-01", "valid_to": "2027-12-31"},
    )
    assert a1.status_code == 201
    assert a1.headers["location"] == "/api/price-books/7"
    created = a1.json()
    stamp = created["created_at"]
    assert stamp.endswith("Z")
    assert created == {
        "id": 7,
        "name": "Partner 2027",
        "valid_from": "2027-01-01",
        "valid_to": "2027-12-31",
        "validity": "upcoming",
        "is_active": True,
        "created_at": stamp,
        "updated_at": stamp,
        "deactivated_at": None,
        "price_count": 0,
    }

    a2 = seeded.get(URL).json()
    assert a2["total"] == 7
    assert [b["name"] for b in a2["items"]] == [
        "Distributor",
        "List 2025",
        "List 2030",
        "Partner (retired)",
        "Partner 2027",
        "QA display cases",
        "Standard",
    ]

    def ok(body: dict, book_id: int) -> dict:
        r = seeded.post(URL, json=body)
        assert r.status_code == 201, r.text
        assert r.json()["id"] == book_id
        assert r.headers["location"] == f"/api/price-books/{book_id}"
        assert r.json()["created_at"] == r.json()["updated_at"]
        return r.json()

    assert ok(_body("Distributor 2027"), 8)["valid_to"] is None  # A3
    a4 = ok(_body("One day sale", "2027-03-01", valid_to="2027-03-01"), 9)
    assert a4["valid_from"] == a4["valid_to"] == "2027-03-01"
    a5 = ok(_body("Explicit null end", "2026-01-01", valid_to=None), 10)
    assert (a5["valid_to"], a5["validity"]) == (None, "current")
    assert ok(_body("  Reseller 2027  "), 11)["name"] == "Reseller 2027"  # A6

    def rejected(body: dict, *errors: tuple[str, str]) -> None:
        r = seeded.post(URL, json=body)
        assert (r.status_code, r.json()) == (422, _errors(*errors)), body
        assert "location" not in r.headers

    rejected(_body("   "), ("name", REQUIRED))  # A7
    rejected(_body(SIXTY + "K"), ("name", TOO_LONG))  # A8
    assert len(ok(_body(SIXTY), 12)["name"]) == 60  # A9
    rejected(_body("a\u0000b"), ("name", BAD_CHARS))  # A10

    for body, stored in [
        (_body("standard"), "Standard"),  # A11
        (_body("  partner (RETIRED) "), "Partner (retired)"),  # A12
    ]:
        r = seeded.post(URL, json=body)
        assert (r.status_code, r.json()) == (409, _duplicate(stored))

    rejected({"name": "No start"}, ("valid_from", FROM_REQUIRED))  # A13
    for name, value in [  # A14-A19
        ("Bad month", "2026-13-01"),
        ("Bad day", "2026-02-30"),
        ("US format", "01/02/2026"),
        ("Short", "2026-1-1"),
        ("Datetime", "2026-01-01T00:00:00"),
        ("Number", 20260101),
    ]:
        rejected(_body(name, value), ("valid_from", BAD_DATE))
    rejected(_body("Bad end", valid_to="2027-02-29"), ("valid_to", BAD_DATE))  # A20
    rejected(_body("Backwards", "2027-06-01", valid_to="2027-05-31"), ("valid_to", BACKWARDS))

    for name, field, value in [
        ("Inactive start", "is_active", False),
        ("With currency", "currency", "USD"),
    ]:
        r = seeded.post(URL, json=_body(name, **{field: value}))  # A22, A23
        assert r.status_code == 422
        assert r.json() == {
            "detail": [
                {
                    "loc": ["body", field],
                    "msg": "Extra inputs are not permitted",
                    "type": "extra_forbidden",
                }
            ]
        }

    rejected({}, ("name", REQUIRED), ("valid_from", FROM_REQUIRED))  # A24
    a25 = seeded.get(f"{URL}/7")
    assert (a25.status_code, a25.json()) == (200, created)

    # S1
    assert _rows(
        session,
        "SELECT id, name, valid_from, valid_to, is_active, deactivated_at IS NULL, "
        "created_at = updated_at FROM price_books WHERE id = 7",
    ) == [(7, "Partner 2027", "2027-01-01", "2027-12-31", 1, 1, 1)]
    # S2
    assert _rows(
        session,
        "SELECT id, name, valid_from, valid_to IS NULL FROM price_books "
        "WHERE id IN (8, 9, 10) ORDER BY id",
    ) == [
        (8, "Distributor 2027", "2027-01-01", 1),
        (9, "One day sale", "2027-03-01", 0),
        (10, "Explicit null end", "2026-01-01", 1),
    ]
    assert _rows(session, "SELECT valid_to FROM price_books WHERE id = 9") == [("2027-03-01",)]
    # S3
    assert _rows(
        session,
        "SELECT id, name, length(name) FROM price_books WHERE id IN (11, 12) ORDER BY id",
    ) == [(11, "Reseller 2027", 13), (12, SIXTY, 60)]
    assert _rows(
        session,
        "SELECT COUNT(*) FROM price_books WHERE name = '' OR instr(name, char(0)) > 0",
    ) == [(0,)]
    # S4
    assert (
        _rows(
            session,
            "SELECT lower(name), COUNT(*) FROM price_books GROUP BY lower(name) "
            "HAVING COUNT(*) > 1",
        )
        == []
    )
    # S5
    assert _count(session) == 12
    assert _rows(
        session,
        "SELECT COUNT(*) FROM price_books WHERE name IN ('No start', 'Bad month', 'Bad day', "
        "'US format', 'Short', 'Datetime', 'Number', 'Bad end', 'Backwards', 'Inactive start', "
        "'With currency')",
    ) == [(0,)]
    # S6
    assert _rows(
        session,
        "SELECT COUNT(*) FROM price_books "
        "WHERE id > 6 AND (is_active = 0 OR deactivated_at IS NOT NULL)",
    ) == [(0,)]
    assert _rows(
        session,
        "SELECT COUNT(*) FROM price_books WHERE valid_to IS NOT NULL AND valid_to < valid_from",
    ) == [(0,)]


def test_created_at_equals_updated_at_exactly(seeded: TestClient, session: Session) -> None:
    seeded.post(URL, json=_body())
    book = session.get(PriceBook, 7, populate_existing=True)
    assert isinstance(book.created_at, datetime)
    assert book.created_at == book.updated_at  # microseconds included


@pytest.mark.parametrize(
    ("name", "message"),
    [
        (None, REQUIRED),
        ("", REQUIRED),
        (" \t\n ", REQUIRED),
        ("a\tb", BAD_CHARS),
        ("a\u007fb", BAD_CHARS),
        ("x" * 61, TOO_LONG),
    ],
)
def test_name_errors(seeded: TestClient, session: Session, name: str | None, message: str) -> None:
    r = seeded.post(URL, json={"name": name, "valid_from": "2027-01-01"})
    assert (r.status_code, r.json()) == (422, _errors(("name", message)))
    assert _count(session) == 6


def test_missing_name(seeded: TestClient) -> None:
    r = seeded.post(URL, json={"valid_from": "2027-01-01"})
    assert (r.status_code, r.json()) == (422, _errors(("name", REQUIRED)))


def test_lone_surrogate_name(seeded: TestClient) -> None:
    r = seeded.post(
        URL,
        content=b'{"name": "a\\ud800b", "valid_from": "2027-01-01"}',
        headers={"content-type": "application/json"},
    )
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == ["body", "name"]


def test_name_of_60_after_trimming(seeded: TestClient) -> None:
    r = seeded.post(URL, json=_body(f"   {SIXTY}   "))
    assert (r.status_code, r.json()["name"]) == (201, SIXTY)


def test_non_string_name(seeded: TestClient) -> None:
    r = seeded.post(URL, json={"name": 5, "valid_from": "2027-01-01"})
    assert r.status_code == 422
    assert [e["loc"] for e in r.json()["detail"]] == [["body", "name"]]


BAD_DATES: list[Any] = [
    "",
    " 2026-01-01",
    "2026-01-01 ",
    "2026-01-01\n",  # `$` would accept this
    "2026-01-01Z",
    "20260101",
    "2026-W01-1",
    "+2026-01-01",
    "0000-01-01",
    "2026-00-10",
    "2026-01-00",
    "２０２６-01-01",  # full-width digits: \d would accept these
    "٢٠٢٦-٠١-٠١",  # Arabic-Indic digits
    "2026\u201101-01",
    20260101,
    1767225600,
    1.5,
    True,
    [],
    {},
]


@pytest.mark.parametrize("value", BAD_DATES)
@pytest.mark.parametrize("field", ["valid_from", "valid_to"])
def test_bad_dates(seeded: TestClient, session: Session, field: str, value: Any) -> None:
    r = seeded.post(URL, json={**_body(), field: value})
    assert (r.status_code, r.json()) == (422, _errors((field, BAD_DATE)))
    assert _count(session) == 6


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("2026-01-31", date(2026, 1, 31)),
        ("2028-02-29", date(2028, 2, 29)),
        ("0001-01-01", date(1, 1, 1)),
        ("9999-12-31", date(9999, 12, 31)),
        ("2027-02-29", None),
        ("2026-01-01\n", None),
        ("２０２６-01-01", None),
        (20260101, None),
        (None, None),
        (date(2026, 1, 1), None),
    ],
)
def test_parse_iso_date(value: object, expected: date | None) -> None:
    assert parse_iso_date(value) == expected


def test_date_range_has_no_limit(seeded: TestClient) -> None:
    r = seeded.post(URL, json=_body(valid_from="0001-01-01", valid_to="9999-12-31"))
    assert (r.status_code, r.json()["validity"]) == (201, "current")
    assert (r.json()["valid_from"], r.json()["valid_to"]) == ("0001-01-01", "9999-12-31")


@pytest.mark.parametrize(
    ("body", "errors"),
    [
        # bad name and bad date
        (_body("", "nope"), [("name", REQUIRED), ("valid_from", BAD_DATE)]),
        # bad name and reversed dates: both reported
        (
            _body("", "2027-06-01", valid_to="2027-05-31"),
            [("name", REQUIRED), ("valid_to", BACKWARDS)],
        ),
        # every field bad
        (
            _body("x" * 61, None, valid_to="nope"),
            [("name", TOO_LONG), ("valid_from", FROM_REQUIRED), ("valid_to", BAD_DATE)],
        ),
        # no order check against an invalid valid_from
        (_body("ok", "2027-13-01", valid_to="2000-01-01"), [("valid_from", BAD_DATE)]),
        ({"name": "ok", "valid_to": "2000-01-01"}, [("valid_from", FROM_REQUIRED)]),
        ({"name": "ok", "valid_from": None}, [("valid_from", FROM_REQUIRED)]),
    ],
)
def test_errors_come_back_together(
    seeded: TestClient, body: dict, errors: list[tuple[str, str]]
) -> None:
    r = seeded.post(URL, json=body)
    assert (r.status_code, r.json()) == (422, _errors(*errors))


def test_validation_precedes_duplicate_check(seeded: TestClient) -> None:
    r = seeded.post(URL, json=_body("Standard", "nope"))
    assert (r.status_code, r.json()) == (422, _errors(("valid_from", BAD_DATE)))


@pytest.mark.parametrize("field", ["id", "validity", "created_at", "price_count"])
def test_other_extra_fields(seeded: TestClient, session: Session, field: str) -> None:
    r = seeded.post(URL, json={**_body(), field: 50})
    assert r.status_code == 422
    assert [e["loc"] for e in r.json()["detail"]] == [["body", field]]
    assert _count(session) == 6


@pytest.mark.parametrize("payload", [b"[]", b"null", b'"x"', b"{", b""])
def test_body_that_is_not_an_object(seeded: TestClient, payload: bytes) -> None:
    r = seeded.post(URL, content=payload, headers={"content-type": "application/json"})
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"][0] == "body"


def test_duplicate_ignores_case_beyond_ascii(seeded: TestClient, session: Session) -> None:
    assert seeded.post(URL, json=_body("Élan")).status_code == 201
    r = seeded.post(URL, json=_body("éLAN"))
    assert (r.status_code, r.json()) == (409, _duplicate("Élan"))
    assert seeded.post(URL, json=_body("Elan")).status_code == 201  # no accent folding
    assert _count(session) == 8


def test_race_unique_index_is_translated_to_409(
    seeded: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The service lookup misses (a concurrent insert): the index violation becomes the same 409
    with the stored name."""
    monkeypatch.setattr(service, "_find_price_book_by_name", lambda *a, **k: None)
    r = seeded.post(URL, json=_body("PARTNER (RETIRED)"))
    assert (r.status_code, r.json()) == (409, _duplicate("Partner (retired)"))
    assert _count(session) == 6
    assert seeded.post(URL, json=_body("After race")).status_code == 201


def test_stored_name_lookup_falls_back_to_the_submitted_name(session: Session) -> None:
    seed(session, reset=True)
    assert service._stored_price_book_name_after_conflict(session, "sTANDARD") == "Standard"
    assert service._stored_price_book_name_after_conflict(session, "Nobody") == "Nobody"


def test_other_integrity_errors_are_not_reported_as_duplicates(
    seeded: TestClient, session: Session
) -> None:
    """A check-constraint violation (bypassing the schema) is re-raised, not turned into 409."""
    from app.catalog.schemas import PriceBookCreate

    data = PriceBookCreate.model_construct(
        name="Bad order", valid_from=date(2027, 2, 1), valid_to=date(2027, 1, 1)
    )
    with pytest.raises(IntegrityError, match="ck_price_books_validity"):
        service.create_price_book(session, data)
    assert _count(session) == 6  # rolled back


def test_openapi_documents_create(seeded: TestClient) -> None:
    spec = seeded.get("/openapi.json").json()
    path = spec["paths"]["/api/price-books"]
    assert set(path) == {"get", "post"}
    responses = path["post"]["responses"]
    assert {"201", "409", "422"} <= set(responses)
    assert responses["201"]["content"]["application/json"]["example"]["id"] == 7
    assert (
        responses["409"]["content"]["application/json"]["example"]["detail"][0]["type"]
        == "duplicate"
    )
    assert len(responses["422"]["content"]["application/json"]["example"]["detail"]) == 2
    schema = spec["components"]["schemas"]["PriceBookCreate"]
    assert schema["required"] == ["name", "valid_from"]
    assert schema["additionalProperties"] is False
    assert schema["properties"]["valid_from"]["format"] == "date"
    assert schema["examples"][0]["name"] == "Partner 2027"
