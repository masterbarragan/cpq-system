"""Slice 019: PATCH /api/price-books/{book_id}/prices/{price_id} (AC1-AC6, AC11).
Spec steps A1-A20 and S1-S6, S12."""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, text
from sqlalchemy.orm import Session

from app.seed import seed

REQUIRED = "Price is required"
NOT_STRING = 'Price must be a string, e.g. "1249.99"'
NEGATIVE = "Price cannot be negative"
FORMAT = "Enter a number, e.g. 1249.99"
DECIMALS = "At most 4 decimal places"
DIGITS = "At most 14 digits before the decimal point"

MISSING = object()
URL = "/api/price-books/1/prices/5"
ROW_5 = "SELECT * FROM price_book_entries WHERE id = 5"
ALL_ROWS = "SELECT * FROM price_book_entries ORDER BY id"


@pytest.fixture
def seeded(client: TestClient, session: Session) -> TestClient:
    seed(session, reset=True)
    return client


def _url(book_id: int | str = 1, price_id: int | str = 5) -> str:
    return f"/api/price-books/{book_id}/prices/{price_id}"


def _body(list_price: Any) -> dict:
    return {} if list_price is MISSING else {"list_price": list_price}


def _error(field: str, msg: str, kind: str = "value_error") -> dict:
    return {"detail": [{"loc": ["body", field], "msg": msg, "type": kind}]}


def _extra(field: str) -> dict:
    return _error(field, "Extra inputs are not permitted", "extra_forbidden")


def _rows(session: Session, sql: str) -> list[dict]:
    return [dict(r) for r in session.execute(text(sql)).mappings().all()]


def _row(session: Session, price_id: int = 5) -> dict:
    return _rows(session, f"SELECT * FROM price_book_entries WHERE id = {price_id}")[0]


def _changed_columns(before: dict, after: dict) -> set[str]:
    return {key for key in before if before[key] != after[key]}


def test_change_only_the_price_and_updated_at(seeded: TestClient, session: Session) -> None:
    """AC1, S1: the response has the shape of GET and only two columns change."""
    old = seeded.get(URL).json()
    before = _rows(session, ALL_ROWS)

    r = seeded.patch(URL, json={"list_price": "1299.995"})

    assert r.status_code == 200, r.text
    item = r.json()
    assert item == {**old, "list_price": "1299.9950", "updated_at": item["updated_at"]}
    assert item["updated_at"].endswith("Z")
    assert seeded.get(URL).json() == item
    after = _rows(session, ALL_ROWS)
    assert _changed_columns(before[4], after[4]) == {"list_price", "updated_at"}
    assert after[4]["list_price"] == "1299.9950"
    assert after[4]["updated_at"] > before[4]["updated_at"]
    assert before[:4] + before[5:] == after[:4] + after[5:]
    assert _rows(session, "SELECT typeof(list_price) AS t FROM price_book_entries WHERE id = 5")[
        0
    ] == {"t": "text"}


@pytest.mark.parametrize("value", ["1299.9950", "1299.995", "01299.995"])
def test_equal_value_writes_nothing(seeded: TestClient, session: Session, value: str) -> None:
    """AC4, S2: only SELECTs reach the database."""
    first = seeded.patch(URL, json={"list_price": "1299.995"}).json()
    before = _row(session)
    statements: list[str] = []

    def record(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        statements.append(statement.lstrip().split()[0].upper())

    event.listen(session.get_bind(), "before_cursor_execute", record)
    try:
        r = seeded.patch(URL, json={"list_price": value})
    finally:
        event.remove(session.get_bind(), "before_cursor_execute", record)

    assert (r.status_code, r.json()) == (200, first)
    assert statements and set(statements) == {"SELECT"}
    assert _row(session) == before


@pytest.mark.parametrize(
    ("value", "message"),
    [
        (MISSING, REQUIRED),
        (None, REQUIRED),
        ("", REQUIRED),
        (1300, NOT_STRING),
        (1249.99, NOT_STRING),
        (True, NOT_STRING),
        ([], NOT_STRING),
        ({}, NOT_STRING),
        ("-1", NEGATIVE),
        ("-5.00", NEGATIVE),
        ("-12.34567", NEGATIVE),
        ("-0.00001", NEGATIVE),
        ("-100000000000000", NEGATIVE),
        ("1,249.99", FORMAT),
        ("abc", FORMAT),
        ("-abc", FORMAT),
        ("-", FORMAT),
        ("1e3", FORMAT),
        (".5", FORMAT),
        ("5.", FORMAT),
        ("+5", FORMAT),
        ("  12.50 ", FORMAT),
        ("12.50\n", FORMAT),
        ("1\u00002", FORMAT),
        ("NaN", FORMAT),
        ("Infinity", FORMAT),
        ("١٢٣", FORMAT),
        ("１２", FORMAT),
        ("12.34567", DECIMALS),
        ("1299.99500", DECIMALS),
        ("-0.00000", DECIMALS),
        ("100000000000000.12345", DECIMALS),
        ("0." + "0" * 100_000, DECIMALS),
        ("100000000000000", DIGITS),
        ("9" * 100_000, DIGITS),
    ],
)
def test_price_rules_rejected(
    seeded: TestClient, session: Session, value: Any, message: str
) -> None:
    """AC3: every row of 018 AC3."""
    before = _rows(session, ALL_ROWS)
    r = seeded.patch(URL, json=_body(value))
    assert (r.status_code, r.json()) == (422, _error("list_price", message))
    assert _rows(session, ALL_ROWS) == before


@pytest.mark.parametrize(
    ("value", "stored"),
    [
        ("99999999999999.9999", "99999999999999.9999"),
        ("0000099999999999999.9999", "99999999999999.9999"),
        ("0", "0.0000"),
        ("-0", "0.0000"),
        ("-0.00", "0.0000"),
        ("-000.0000", "0.0000"),
        ("12.3456", "12.3456"),
        ("1050.5", "1050.5000"),
        ("007.50", "7.5000"),
        ("01299.995", "1299.9950"),
        ("00000000000000001", "1.0000"),
        ("0" * 100_000 + "1", "1.0000"),
        ("0.0050", "0.0050"),
    ],
)
def test_price_rules_accepted_and_stored_exactly(
    seeded: TestClient, session: Session, value: str, stored: str
) -> None:
    r = seeded.patch(URL, json={"list_price": value})
    assert (r.status_code, r.json()["list_price"]) == (200, stored), r.text
    assert _rows(
        session,
        "SELECT list_price, typeof(list_price) AS t FROM price_book_entries WHERE id = 5",
    ) == [{"list_price": stored, "t": "text"}]
    assert seeded.get(URL).json() == r.json()


@pytest.mark.parametrize(
    ("book_id", "price_id", "sent", "stored"),
    [
        (1, 8, "149999.5", "149999.5000"),  # JPY
        (1, 11, "1175.00", "1175.0000"),  # inactive price
        (1, 4, "700.00", "700.0000"),  # inactive product
        (1, 7, "0", "0.0000"),
        (4, 20, "989.00", "989.0000"),  # inactive book
        (1, 1, "-0.00", "0.0000"),
    ],
)
def test_any_price_can_be_changed(
    seeded: TestClient, session: Session, book_id: int, price_id: int, sent: str, stored: str
) -> None:
    """AC5: only the amount and updated_at change; state and deactivated_at stay."""
    before = _row(session, price_id)
    old = seeded.get(_url(book_id, price_id)).json()
    r = seeded.patch(_url(book_id, price_id), json={"list_price": sent})
    assert r.status_code == 200, r.text
    assert r.json() == {**old, "list_price": stored, "updated_at": r.json()["updated_at"]}
    assert _changed_columns(before, _row(session, price_id)) == {"list_price", "updated_at"}


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("product_id", 6),
        ("currency", "EUR"),
        ("is_active", False),
        ("price_book_id", 2),
        ("id", 6),
        ("updated_at", "2020-01-01T00:00:00Z"),
    ],
)
def test_only_the_amount_is_editable(
    seeded: TestClient, session: Session, field: str, value: Any
) -> None:
    """AC2, S3."""
    before = _rows(session, ALL_ROWS)
    r = seeded.patch(URL, json={"list_price": "1300.00", field: value})
    assert (r.status_code, r.json()) == (422, _extra(field))
    assert _rows(session, ALL_ROWS) == before


def test_missing_price_and_extra_field_are_reported_together(seeded: TestClient) -> None:
    r = seeded.patch(URL, json={"currency": "EUR"})
    assert r.status_code == 422
    assert r.json()["detail"] == [
        *_error("list_price", REQUIRED)["detail"],
        *_extra("currency")["detail"],
    ]


@pytest.mark.parametrize(
    "content",
    [
        b'{"list_price": "1\\ud800"}',
        b'{"list_price": "1\\u0000"}',
        b'{"list_price": "1", "\\ud800": 1}',
        b'{"list_price": "1", "a\\u0000": 1}',
        b'{"list_price": NaN}',
        b'{"list_price": Infinity}',
        b'{"list_price": 1e999}',
        b"[]",
        b"null",
        b'"x"',
        b"5",
        b"{",
        b"",
    ],
)
def test_hostile_bodies_are_422(seeded: TestClient, session: Session, content: bytes) -> None:
    before = _rows(session, ALL_ROWS)
    r = seeded.patch(URL, content=content, headers={"content-type": "application/json"})
    assert r.status_code == 422, r.text
    assert r.json()["detail"][0]["loc"][0] == "body"
    assert all(set(e) == {"loc", "msg", "type"} for e in r.json()["detail"])
    assert _rows(session, ALL_ROWS) == before


def test_very_long_json_number_is_not_a_500(seeded: TestClient) -> None:
    content = b'{"list_price": ' + b"9" * 10_000 + b"}"
    r = seeded.patch(URL, content=content, headers={"content-type": "application/json"})
    assert r.status_code in (400, 422)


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
def test_not_found_never_creates_or_writes(
    seeded: TestClient, session: Session, book_id: int, price_id: int, detail: str
) -> None:
    """AC6, S5."""
    before = _rows(session, ALL_ROWS)
    r = seeded.patch(_url(book_id, price_id), json={"list_price": "1.00"})
    assert (r.status_code, r.json()) == (404, {"detail": detail})
    assert _rows(session, ALL_ROWS) == before
    assert seeded.get("/api/price-books/1/prices").json()["total"] == 11


@pytest.mark.parametrize("url", [_url(99, 5), _url(2, 5)])
def test_body_errors_come_before_not_found(seeded: TestClient, url: str) -> None:
    r = seeded.patch(url, json={"list_price": "abc"})
    assert (r.status_code, r.json()) == (422, _error("list_price", FORMAT))


@pytest.mark.parametrize(
    ("url", "loc"),
    [(_url("abc", 5), ["path", "book_id"]), (_url(1, "abc"), ["path", "price_id"])],
)
def test_non_integer_path(seeded: TestClient, url: str, loc: list[str]) -> None:
    r = seeded.patch(url, json={"list_price": "1"})
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == loc


def test_last_save_wins(seeded: TestClient, session: Session) -> None:
    """AC11, S10: both tabs loaded the same price; no version is sent, so both saves succeed."""
    url = _url(1, 9)
    loaded = seeded.get(url).json()["list_price"]
    first = seeded.patch(url, json={"list_price": "1790"})
    second = seeded.patch(url, json={"list_price": "1795"})
    assert (first.status_code, second.status_code) == (200, 200)
    assert _row(session, 9)["list_price"] == "1795.0000"
    # a stale tab saving the value it loaded is a change again, not a no-op
    third = seeded.patch(url, json={"list_price": loaded})
    assert (third.status_code, third.json()["list_price"]) == (200, loaded)
    assert _row(session, 9)["list_price"] == loaded


def test_openapi(seeded: TestClient) -> None:
    spec = seeded.get("/openapi.json").json()
    path = spec["paths"]["/api/price-books/{book_id}/prices/{price_id}"]
    patch = path["patch"]
    assert {"200", "404", "422"} <= set(patch["responses"])
    assert [p["name"] for p in patch["parameters"]] == [
        p["name"] for p in path["get"]["parameters"]
    ]
    body = patch["requestBody"]
    assert body["required"] is True
    assert body["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/PriceUpdate"
    }
    schema = spec["components"]["schemas"]["PriceUpdate"]
    assert set(schema["properties"]) == {"list_price"}
    assert schema["required"] == ["list_price"]
    assert schema["additionalProperties"] is False
    price = schema["properties"]["list_price"]
    assert price["type"] == "string"
    assert price["pattern"] == r"^[0-9]{1,14}(\.[0-9]{1,4})?$"
    assert schema["examples"] == [{"list_price": "1299.995"}]
    ok = patch["responses"]["200"]["content"]["application/json"]["schema"]
    assert ok == {"$ref": "#/components/schemas/PriceOut"}
