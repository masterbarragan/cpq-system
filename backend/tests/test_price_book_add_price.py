"""Slice 018: POST /api/price-books/{book_id}/prices and GET .../prices/{price_id} (AC1-AC8).
Spec steps A1-A37 and S1-S8, S13-S15."""

from decimal import Decimal
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.catalog import service
from app.schemas_money import PriceIn, parse_price
from app.seed import seed

REQUIRED = "Price is required"
NOT_STRING = 'Price must be a string, e.g. "1249.99"'
NEGATIVE = "Price cannot be negative"
FORMAT = "Enter a number, e.g. 1249.99"
DECIMALS = "At most 4 decimal places"
DIGITS = "At most 14 digits before the decimal point"

MISSING = object()


@pytest.fixture
def seeded(client: TestClient, session: Session) -> TestClient:
    seed(session, reset=True)
    return client


def _url(book_id: int | str = 6) -> str:
    return f"/api/price-books/{book_id}/prices"


def _body(product_id: Any = 1, currency: Any = "USD", list_price: Any = "1.00") -> dict:
    body = {"product_id": product_id, "currency": currency, "list_price": list_price}
    return {k: v for k, v in body.items() if v is not MISSING}


def _error(field: str, msg: str, kind: str = "value_error") -> dict:
    return {"detail": [{"loc": ["body", field], "msg": msg, "type": kind}]}


def _duplicate(sku: str, currency: str, inactive: bool = False) -> dict:
    msg = (
        f"{sku} already has an inactive price in {currency} in this price book. "
        "Reactivate it instead."
        if inactive
        else f"{sku} already has a price in {currency} in this price book"
    )
    return _error("product_id", msg, "duplicate")


def _count(session: Session) -> int:
    return session.scalar(text("SELECT COUNT(*) FROM price_book_entries"))


def _rows(session: Session, sql: str) -> list[tuple]:
    return [tuple(r) for r in session.execute(text(sql)).all()]


def _raw_post(client: TestClient, content: bytes, book_id: int = 6):
    return client.post(_url(book_id), content=content, headers={"content-type": "application/json"})


@pytest.mark.parametrize(
    ("value", "message"),
    [
        (MISSING, REQUIRED),
        (None, REQUIRED),
        ("", REQUIRED),
        (1249.99, NOT_STRING),
        (5, NOT_STRING),
        (True, NOT_STRING),
        ([], NOT_STRING),
        ({}, NOT_STRING),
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
    r = seeded.post(_url(), json=_body(list_price=value))
    assert (r.status_code, r.json()) == (422, _error("list_price", message))
    assert _count(session) == 20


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
    r = seeded.post(_url(), json=_body(list_price=value))
    assert (r.status_code, r.json()["list_price"]) == (201, stored), r.text
    assert _rows(
        session, "SELECT list_price, typeof(list_price) FROM price_book_entries WHERE id = 21"
    ) == [(stored, "text")]
    assert seeded.get(f"{_url()}/21").json() == r.json()


def test_parse_price_returns_a_quantised_unsigned_decimal() -> None:
    for value in ("-0", "-0.00", "0"):
        result = parse_price(value)
        assert isinstance(result, Decimal)
        assert (str(result), result.is_signed()) == ("0.0000", False)
    assert str(parse_price("007.5")) == "7.5000"
    assert PriceIn.__origin__ is Decimal


def test_spec_api_steps_and_persistence(seeded: TestClient, session: Session) -> None:
    """A1-A36 in the spec's order, followed by S1-S8 and S13-S15."""

    def created(book: int, body: dict, price_id: int, list_price: str) -> dict:
        r = seeded.post(_url(book), json=body)
        assert r.status_code == 201, r.text
        item = r.json()
        assert (item["id"], item["price_book_id"], item["list_price"]) == (
            price_id,
            book,
            list_price,
        )
        assert r.headers["location"] == f"/api/price-books/{book}/prices/{price_id}"
        return item

    def rejected(body: dict, expected: dict, status: int = 422, book: int = 6) -> None:
        r = seeded.post(_url(book), json=body)
        assert (r.status_code, r.json()) == (status, expected), body
        assert "location" not in r.headers

    a1 = created(1, _body(5, "GBP", "1050.5"), 21, "1050.5000")
    stamp = a1["created_at"]
    assert stamp.endswith("Z")
    assert a1 == {
        "id": 21,
        "price_book_id": 1,
        "product": {
            "id": 5,
            "sku": "SRV-R740-01",
            "name": "Rack Server R740, 2x Xeon Silver, 128 GB",
            "is_active": True,
        },
        "currency": "GBP",
        "list_price": "1050.5000",
        "is_active": True,
        "created_at": stamp,
        "updated_at": stamp,
        "deactivated_at": None,
    }
    a2 = seeded.get(f"{_url(1)}/21")
    assert (a2.status_code, a2.json()) == (200, a1)
    listed = seeded.get(_url(1)).json()
    assert listed["total"] == 12
    assert [(i["product"]["sku"], i["currency"]) for i in listed["items"][4:7]] == [
        ("SRV-R740-01", "EUR"),
        ("SRV-R740-01", "GBP"),
        ("SRV-R740-01", "USD"),
    ]
    assert seeded.get("/api/price-books/1").json()["price_count"] == 12

    for book, price_id in [(1, 99), (2, 21)]:  # A4, A5
        r = seeded.get(f"{_url(book)}/{price_id}")
        assert (r.status_code, r.json()) == (
            404,
            {"detail": f"Price {price_id} not found in price book {book}"},
        )

    for value, message in [  # A6-A12
        (MISSING, REQUIRED),
        ("", REQUIRED),
        (1249.99, NOT_STRING),
        ("-5.00", NEGATIVE),
        *[(v, FORMAT) for v in ("1,249.99", "abc", "1e3", ".5", "5.", "+5", "  12.50 ")],
        ("12.34567", DECIMALS),
        ("100000000000000", DIGITS),
    ]:
        rejected(_body(list_price=value), _error("list_price", message))

    created(6, _body(1, "USD", "99999999999999.9999"), 22, "99999999999999.9999")  # A13
    created(6, _body(2, "USD", "0"), 23, "0.0000")
    created(6, _body(3, "USD", "12.3456"), 24, "12.3456")
    created(6, _body(6, "EUR", "007.50"), 25, "7.5000")  # A16

    for code in ("XYZ", "usd", "US", ""):  # A17
        rejected(_body(7, code), _error("currency", "Unsupported currency"))
    rejected(_body(7, MISSING), _error("currency", "Field required", "missing"))  # A18
    rejected(_body(999), _error("product_id", "Unknown product"))  # A19
    rejected(_body(4, "EUR", "745.25"), _error("product_id", "Product is inactive"))
    rejected(_body(MISSING), _error("product_id", "Field required", "missing"))  # A21

    rejected(_body(5), _duplicate("SRV-R740-01", "USD"), 409, book=1)  # A22
    rejected(_body(5, "EUR"), _duplicate("SRV-R740-01", "EUR", inactive=True), 409, book=1)
    created(6, _body(5, "USD", "1250.00"), 26, "1250.0000")  # A24
    rejected(_body(7), {"detail": "Price book 99 not found"}, 404, book=99)  # A25
    created(4, _body(7, "USD", "450.00"), 27, "450.0000")
    created(2, _body(9, "USD", "1790.00"), 28, "1790.0000")  # A27

    rejected(  # A28
        {**_body(7), "is_active": False},
        _error("is_active", "Extra inputs are not permitted", "extra_forbidden"),
    )
    rejected(  # A29
        {},
        {
            "detail": [
                *_error("product_id", "Field required", "missing")["detail"],
                *_error("currency", "Field required", "missing")["detail"],
                *_error("list_price", REQUIRED)["detail"],
            ]
        },
    )
    rejected(_body(5, "USD", "abc"), _error("list_price", FORMAT), book=1)  # A30

    product_7 = "SELECT COUNT(*) FROM price_book_entries WHERE price_book_id = 6 AND product_id = 7"
    assert _rows(session, product_7) == [(0,)]  # S15
    for value in ("NaN", "Infinity", "١٢٣"):  # A31
        rejected(_body(7, "USD", value), _error("list_price", FORMAT))
    rejected(_body(7, "USD", "1299.99500"), _error("list_price", DECIMALS))  # A32
    assert _rows(session, product_7) == [(0,)]

    created(6, _body(7, "USD", "-0"), 29, "0.0000")  # A33
    created(6, _body(8, "JPY", "-0.00"), 30, "0.0000")
    created(6, _body(9, "USD", "01299.995"), 31, "1299.9950")
    created(6, _body(1, "EUR", "00000000000000001"), 32, "1.0000")  # A36

    assert _rows(  # S1
        session,
        "SELECT id, price_book_id, product_id, currency, list_price, is_active, "
        "deactivated_at IS NULL, created_at = updated_at FROM price_book_entries WHERE id = 21",
    ) == [(21, 1, 5, "GBP", "1050.5000", 1, 1, 1)]
    by_id = (
        "SELECT id, product_id, currency, list_price FROM price_book_entries "
        "WHERE id BETWEEN {} AND {} ORDER BY id"
    )
    assert _rows(session, by_id.format(22, 25)) == [  # S2
        (22, 1, "USD", "99999999999999.9999"),
        (23, 2, "USD", "0.0000"),
        (24, 3, "USD", "12.3456"),
        (25, 6, "EUR", "7.5000"),
    ]
    assert _rows(  # S4
        session,
        "SELECT id, currency, list_price, is_active FROM price_book_entries "
        "WHERE price_book_id = 1 AND product_id = 5 ORDER BY currency",
    ) == [(11, "EUR", "1150.0000", 0), (21, "GBP", "1050.5000", 1), (5, "USD", "1250.0000", 1)]
    assert _rows(  # S5
        session,
        "SELECT id, price_book_id, product_id, currency, list_price FROM price_book_entries "
        "WHERE id BETWEEN 26 AND 28 ORDER BY id",
    ) == [
        (26, 6, 5, "USD", "1250.0000"),
        (27, 4, 7, "USD", "450.0000"),
        (28, 2, 9, "USD", "1790.0000"),
    ]
    assert not _rows(  # S6
        session,
        "SELECT price_book_id, product_id, currency FROM price_book_entries "
        "GROUP BY 1, 2, 3 HAVING COUNT(*) > 1",
    )
    assert _rows(  # S7
        session,
        "SELECT COUNT(*) FROM price_book_entries e JOIN products p ON p.id = e.product_id "
        "WHERE p.is_active = 0 AND e.id > 20",
    ) == [(0,)]
    assert _count(session) == 32  # S8
    assert _rows(
        session,
        "SELECT COUNT(*) FROM price_book_entries "
        "WHERE id > 20 AND (is_active = 0 OR deactivated_at IS NOT NULL)",
    ) == [(0,)]
    assert _rows(session, by_id.format(29, 32)) == [  # S13
        (29, 7, "USD", "0.0000"),
        (30, 8, "JPY", "0.0000"),
        (31, 9, "USD", "1299.9950"),
        (32, 1, "EUR", "1.0000"),
    ]
    assert _rows(  # S14
        session,
        "SELECT COUNT(*) FROM price_book_entries WHERE list_price LIKE '-%' "
        "OR (list_price LIKE '0_%' AND list_price NOT LIKE '0.%')",
    ) == [(0,)]


def test_product_currency_and_price_errors_come_back_together(seeded: TestClient) -> None:
    r = seeded.post(_url(), json={**_body(999, "XYZ", "abc"), "id": 1, "price_book_id": 1})
    assert r.status_code == 422
    assert [(e["loc"][1], e["msg"]) for e in r.json()["detail"]] == [
        ("product_id", "Unknown product"),
        ("currency", "Unsupported currency"),
        ("list_price", FORMAT),
        ("id", "Extra inputs are not permitted"),
        ("price_book_id", "Extra inputs are not permitted"),
    ]


@pytest.mark.parametrize("product_id", [0, -1, 2**31, 2**63, 10**40])
def test_product_id_out_of_range_is_unknown(seeded: TestClient, product_id: int) -> None:
    r = seeded.post(_url(), json=_body(product_id))
    assert (r.status_code, r.json()) == (422, _error("product_id", "Unknown product"))


@pytest.mark.parametrize("product_id", [None, "5", 5.0, True, []])
def test_product_id_must_be_an_integer(seeded: TestClient, product_id: Any) -> None:
    r = seeded.post(_url(), json=_body(product_id))
    assert r.status_code == 422
    assert [e["loc"] for e in r.json()["detail"]] == [["body", "product_id"]]


@pytest.mark.parametrize("currency", [None, 840, []])
def test_currency_must_be_a_string(seeded: TestClient, currency: Any) -> None:
    r = seeded.post(_url(), json=_body(currency=currency))
    assert r.status_code == 422
    assert [e["loc"] for e in r.json()["detail"]] == [["body", "currency"]]


@pytest.mark.parametrize(
    "content",
    [
        b'{"product_id": 1, "currency": "US\\ud800", "list_price": "1"}',
        b'{"product_id": 1, "currency": "US\\u0000", "list_price": "1"}',
        b'{"product_id": 1, "currency": "USD", "list_price": "1\\ud800"}',
        b'{"product_id": 1, "currency": "USD", "list_price": "1", "\\ud800": 1}',
        b'{"product_id": 1, "currency": "USD", "list_price": NaN}',
        b'{"product_id": 1, "currency": "USD", "list_price": 1e999}',
        b"[]",
        b"null",
        b'"x"',
        b"{",
        b"",
    ],
)
def test_hostile_bodies_are_422(seeded: TestClient, session: Session, content: bytes) -> None:
    r = _raw_post(seeded, content)
    assert r.status_code == 422, r.text
    assert r.json()["detail"][0]["loc"][0] == "body"
    assert all(set(e) == {"loc", "msg", "type"} for e in r.json()["detail"])
    assert _count(session) == 20


def test_body_that_is_not_an_object_answers_like_other_endpoints(seeded: TestClient) -> None:
    ours = _raw_post(seeded, b"[]").json()["detail"][0]
    theirs = seeded.post("/api/price-books", json=[]).json()["detail"][0]
    assert ours == theirs


@pytest.mark.parametrize("field", ["product_id", "list_price"])
def test_very_long_json_numbers_are_not_a_500(seeded: TestClient, field: str) -> None:
    content = b'{"currency": "USD", "' + field.encode() + b'": ' + b"9" * 10_000 + b"}"
    assert _raw_post(seeded, content).status_code in (400, 422)


@pytest.mark.parametrize("book_id", [0, -1, 99, 2**31, 2**63, 10**40])
def test_unknown_book(seeded: TestClient, session: Session, book_id: int) -> None:
    expected = (404, {"detail": f"Price book {book_id} not found"})
    r = seeded.post(_url(book_id), json=_body())
    assert (r.status_code, r.json()) == expected
    r = seeded.get(f"{_url(book_id)}/1")
    assert (r.status_code, r.json()) == expected
    assert _count(session) == 20


def test_body_errors_come_before_the_unknown_book(seeded: TestClient) -> None:
    r = seeded.post(_url(99), json=_body(list_price="abc"))
    assert (r.status_code, r.json()) == (422, _error("list_price", FORMAT))


@pytest.mark.parametrize("price_id", [0, -1, 2**31, 10**40])
def test_price_id_out_of_range_is_404(seeded: TestClient, price_id: int) -> None:
    r = seeded.get(f"{_url(1)}/{price_id}")
    assert (r.status_code, r.json()) == (
        404,
        {"detail": f"Price {price_id} not found in price book 1"},
    )


@pytest.mark.parametrize(
    ("method", "url", "loc"),
    [
        ("get", "/api/price-books/abc/prices/1", ["path", "book_id"]),
        ("get", "/api/price-books/1/prices/abc", ["path", "price_id"]),
        ("post", "/api/price-books/abc/prices", ["path", "book_id"]),
    ],
)
def test_non_integer_path(seeded: TestClient, method: str, url: str, loc: list[str]) -> None:
    r = seeded.request(method, url, json=_body() if method == "post" else None)
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == loc


@pytest.mark.parametrize(
    ("product_id", "currency", "inactive"), [(5, "USD", False), (5, "EUR", True)]
)
def test_race_unique_index_is_translated_to_the_same_409(
    seeded: TestClient,
    session: Session,
    monkeypatch: pytest.MonkeyPatch,
    product_id: int,
    currency: str,
    inactive: bool,
) -> None:
    """The first lookup misses (a concurrent insert): the index violation becomes the same 409."""
    real = service._find_price_state
    calls: list[int] = []

    def miss_once(*args: Any) -> bool | None:
        calls.append(1)
        return None if len(calls) == 1 else real(*args)

    monkeypatch.setattr(service, "_find_price_state", miss_once)
    r = seeded.post(_url(1), json=_body(product_id, currency))
    assert (r.status_code, r.json()) == (409, _duplicate("SRV-R740-01", currency, inactive))
    assert len(calls) == 2
    assert _count(session) == 20
    assert seeded.post(_url(1), json=_body(5, "GBP")).status_code == 201


def test_other_integrity_errors_are_not_reported_as_duplicates(
    seeded: TestClient, session: Session
) -> None:
    from app.catalog.schemas import PriceCreate

    data = PriceCreate.model_construct(product_id=1, currency="USD", list_price=Decimal("-1.0000"))
    with pytest.raises(IntegrityError, match="ck_price_book_entries_list_price_nonneg"):
        service.create_price(session, 6, data)
    assert _count(session) == 20  # rolled back


def test_openapi(seeded: TestClient) -> None:
    spec = seeded.get("/openapi.json").json()
    post = spec["paths"]["/api/price-books/{book_id}/prices"]["post"]
    assert {"201", "404", "409", "422"} <= set(post["responses"])
    assert set(spec["paths"]["/api/price-books/{book_id}/prices/{price_id}"]) == {
        "get",
        "patch",
    }  # PATCH: slice 019
    body = post["requestBody"]
    assert body["required"] is True
    assert body["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/PriceCreate"
    }
    schema = spec["components"]["schemas"]["PriceCreate"]
    assert schema["required"] == ["product_id", "currency", "list_price"]
    assert schema["additionalProperties"] is False
    price = schema["properties"]["list_price"]
    assert price["type"] == "string"
    assert price["pattern"] == r"^[0-9]{1,14}(\.[0-9]{1,4})?$"
    assert price["examples"] == ["1249.99"]
    assert schema["examples"][0]["list_price"] == "1249.99"
    out = spec["components"]["schemas"]["PriceOut"]["properties"]["list_price"]
    assert out["type"] == "string"
