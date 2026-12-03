"""Slice 004: GET /api/categories and POST /api/products (A1-A25, S1-S11)."""

import re

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.catalog.rules import is_valid_sku
from app.seed import seed

SKU_MSG = "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups"
Z_TS = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
BODY = {"sku": "SRV-R750-01", "name": "Rack Server R750, 2x Xeon Gold, 256 GB", "category_id": 1}


@pytest.fixture
def seeded(client: TestClient, session: Session) -> TestClient:
    seed(session, reset=True)
    return client


def _scalar(session: Session, sql: str) -> object:
    return session.execute(text(sql)).scalar_one()


def _errors(r) -> list[tuple[list, str, str]]:
    return [(e["loc"], e["msg"], e["type"]) for e in r.json()["detail"]]


def test_a1_categories(seeded: TestClient) -> None:
    r = seeded.get("/api/categories")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 7
    # 004's id and name are unchanged; slice 007 adds the other fields (see test_categories_api).
    assert [(c["id"], c["name"]) for c in body["items"]] == [
        (6, "Accessories"),
        (1, "Hardware"),
        (3, "Networking"),
        (7, "Power"),
        (5, "Services"),
        (2, "Software"),
        (4, "Storage"),
    ]


def test_a2_a3_s1_create(seeded: TestClient, session: Session) -> None:
    r = seeded.post("/api/products", json={**BODY, "is_active": True})
    assert r.status_code == 201
    assert r.headers["location"] == "/api/products/11"
    body = r.json()
    assert body["id"] == 11
    assert body["category"] == {"id": 1, "name": "Hardware"}
    assert body["is_active"] is True
    assert body["deactivated_at"] is None
    assert body["created_at"] == body["updated_at"]
    assert Z_TS.match(body["created_at"])
    assert set(body) == {
        "id",
        "sku",
        "name",
        "category",
        "is_active",
        "created_at",
        "updated_at",
        "deactivated_at",
    }
    listing = seeded.get("/api/products").json()
    assert listing["total"] == 11
    assert [p["sku"] for p in listing["items"][3:7]] == [
        "SRV-EDGE-02",
        "SRV-R740-01",
        "SRV-R750-01",
        "STO-NAS-24T",
    ]
    row = session.execute(
        text(
            "SELECT id, sku, name, category_id, is_active, deactivated_at IS NULL, "
            "created_at = updated_at FROM products WHERE sku = 'SRV-R750-01'"
        )
    ).one()
    assert tuple(row) == (11, "SRV-R750-01", BODY["name"], 1, 1, 1, 1)


@pytest.mark.parametrize(
    "sku",
    [
        "srv-r750-02",
        "srv r740",
        "AB",
        "ABCDEFGHIJ-KLMNOPQRST",
        "---",
        "-ABC",
        "ABC-",
        "AB--1",
        "ABC\n",
        "\nABC",
        " ABC",
        "ABC ",
        "ÁBC-1",
        "AB١",
        "ＡＢＣ",
        "ABC_1",
        "",
        "ABCDEFGHIJ-KLMNOPQRS1",
    ],
)
def test_a4_a11_s2_bad_sku(seeded: TestClient, session: Session, sku: str) -> None:
    r = seeded.post("/api/products", json={"sku": sku, "name": "X", "category_id": 1})
    assert r.status_code == 422
    assert _errors(r) == [(["body", "sku"], SKU_MSG, "value_error")]
    assert _scalar(session, "SELECT COUNT(*) FROM products") == 10


@pytest.mark.parametrize("sku", ["ABC", "ABCDEFGHIJ-KLMNOPQRS", "A-1", "0-0-0", "SRV-R750-01"])
def test_a12_a13_s3_good_sku(seeded: TestClient, session: Session, sku: str) -> None:
    r = seeded.post("/api/products", json={"sku": sku, "name": "Ok", "category_id": 6})
    assert r.status_code == 201
    assert r.json()["sku"] == sku
    assert _scalar(session, f"SELECT length(sku) FROM products WHERE sku = '{sku}'") == len(sku)


def test_sku_function_equals_contract_regex() -> None:
    contract = re.compile(r"^(?=.{3,20}$)[A-Z0-9]+(?:-[A-Z0-9]+)*$")
    samples = ["ABC", "AB", "ABC\n", "A\nB", "-ABC", "ABC-", "AB--1", "ab-c", "É1C", "١٢٣", "A-B-C"]
    for s in samples:
        expected = contract.fullmatch(s) is not None
        assert is_valid_sku(s) is expected, s
    # `$` also matches before a trailing newline; the API is strict and rejects it.
    assert contract.match("ABC\n") is not None
    assert is_valid_sku("ABC\n") is False


@pytest.mark.parametrize(("sku", "category_id"), [("SRV-R740-01", 1), ("UPS-3KVA-RM", 7)])
def test_a14_a15_s5_duplicate(
    seeded: TestClient, session: Session, sku: str, category_id: int
) -> None:
    r = seeded.post("/api/products", json={"sku": sku, "name": "Dup", "category_id": category_id})
    assert r.status_code == 409
    assert r.json() == {
        "detail": [
            {"loc": ["body", "sku"], "msg": f"SKU {sku} already exists", "type": "duplicate"}
        ]
    }
    assert _scalar(session, f"SELECT COUNT(*) FROM products WHERE sku = '{sku}'") == 1
    assert _scalar(session, "SELECT COUNT(*) FROM products") == 10
    # The session is usable after the rolled-back insert.
    assert seeded.post("/api/products", json={**BODY}).status_code == 201


def test_a16_blank_name(seeded: TestClient) -> None:
    for name in ("   ", "", "\t\n"):
        r = seeded.post(
            "/api/products", json={"sku": "TST-NAME-01", "name": name, "category_id": 1}
        )
        assert r.status_code == 422
        assert _errors(r) == [(["body", "name"], "Name is required", "value_error")]


def test_a17_a18_name_length(seeded: TestClient) -> None:
    r = seeded.post(
        "/api/products",
        json={"sku": "TST-NAME-02", "name": "ABCDEFGHIJ" * 12 + "K", "category_id": 1},
    )
    assert r.status_code == 422
    assert _errors(r) == [(["body", "name"], "At most 120 characters", "value_error")]
    r = seeded.post(
        "/api/products", json={"sku": "TST-NAME-03", "name": "ABCDEFGHIJ" * 12, "category_id": 1}
    )
    assert r.status_code == 201
    assert len(r.json()["name"]) == 120
    # 120 after trimming is fine, 121 after trimming is not.
    r = seeded.post(
        "/api/products",
        json={"sku": "TST-NAME-04", "name": " " + "A" * 120 + " ", "category_id": 1},
    )
    assert r.status_code == 201
    r = seeded.post(
        "/api/products",
        json={"sku": "TST-NAME-05", "name": " " + "A" * 121 + " ", "category_id": 1},
    )
    assert r.status_code == 422


def test_a19_s6_name_trimmed_not_unique(seeded: TestClient, session: Session) -> None:
    r = seeded.post(
        "/api/products", json={"sku": "NET-RTR-01", "name": "  Edge Router  ", "category_id": 3}
    )
    assert r.status_code == 201
    assert r.json()["name"] == "Edge Router"
    r = seeded.post(
        "/api/products", json={"sku": "NET-RTR-02", "name": "Edge Router", "category_id": 3}
    )
    assert r.status_code == 201
    names = session.execute(text("SELECT name FROM products WHERE sku LIKE 'NET-RTR-%'")).all()
    assert [n[0] for n in names] == ["Edge Router", "Edge Router"]


def test_a20_s7_category_required(seeded: TestClient, session: Session) -> None:
    r = seeded.post("/api/products", json={"sku": "TST-CAT-01", "name": "No category"})
    assert r.status_code == 422
    assert [(e["loc"], e["type"]) for e in r.json()["detail"]] == [
        (["body", "category_id"], "missing")
    ]
    assert _scalar(session, "SELECT COUNT(*) FROM products WHERE sku LIKE 'TST-CAT-%'") == 0


@pytest.mark.parametrize("category_id", [99, 0, -1, 2**40, 2**70])
def test_a21_unknown_category(seeded: TestClient, session: Session, category_id: int) -> None:
    r = seeded.post(
        "/api/products", json={"sku": "TST-CAT-02", "name": "Bad", "category_id": category_id}
    )
    assert r.status_code == 422
    assert r.json() == {
        "detail": [
            {"loc": ["body", "category_id"], "msg": "Unknown category", "type": "value_error"}
        ]
    }
    assert _scalar(session, "SELECT COUNT(*) FROM products WHERE sku LIKE 'TST-CAT-%'") == 0


@pytest.mark.parametrize("category_id", ["1", 1.0, 1.5, True, None, [1]])
def test_category_id_not_coerced(seeded: TestClient, category_id: object) -> None:
    r = seeded.post("/api/products", json={**BODY, "category_id": category_id})
    assert r.status_code == 422
    assert [e["loc"] for e in r.json()["detail"]] == [["body", "category_id"]]


@pytest.mark.parametrize("is_active", ["true", "yes", 1, 0, None])
def test_is_active_not_coerced(seeded: TestClient, is_active: object) -> None:
    r = seeded.post("/api/products", json={**BODY, "is_active": is_active})
    assert r.status_code == 422
    assert [e["loc"] for e in r.json()["detail"]] == [["body", "is_active"]]


def test_a22_default_active(seeded: TestClient) -> None:
    r = seeded.post(
        "/api/products",
        json={"sku": "CAB-CAT8-10", "name": "Cat8 Patch Cable, 10-pack", "category_id": 6},
    )
    assert r.status_code == 201
    assert r.json()["is_active"] is True
    assert r.json()["deactivated_at"] is None


def test_a23_s9_inactive_create(seeded: TestClient, session: Session) -> None:
    r = seeded.post(
        "/api/products",
        json={
            "sku": "SRV-OLD-01",
            "name": "Legacy Tower Server",
            "category_id": 1,
            "is_active": False,
        },
    )
    assert r.status_code == 201
    body = r.json()
    assert body["is_active"] is False
    assert body["deactivated_at"] == body["created_at"] == body["updated_at"]
    row = session.execute(
        text("SELECT is_active, deactivated_at = created_at FROM products WHERE sku = 'SRV-OLD-01'")
    ).one()
    assert tuple(row) == (0, 1)
    listing = seeded.get("/api/products", params={"status": "inactive"}).json()
    assert "SRV-OLD-01" in [p["sku"] for p in listing["items"]]


@pytest.mark.parametrize("extra", [{"list_price": "10.00"}, {"id": 50}, {"created_at": "x"}])
def test_a24_s10_extra_forbidden(seeded: TestClient, session: Session, extra: dict) -> None:
    r = seeded.post("/api/products", json={**BODY, **extra})
    assert r.status_code == 422
    (key,) = extra
    assert [(e["loc"], e["type"]) for e in r.json()["detail"]] == [
        (["body", key], "extra_forbidden")
    ]
    assert _scalar(session, "SELECT COUNT(*) FROM products") == 10


def test_a25_empty_body(seeded: TestClient) -> None:
    r = seeded.post("/api/products", json={})
    assert r.status_code == 422
    assert [(e["loc"], e["type"]) for e in r.json()["detail"]] == [
        (["body", "sku"], "missing"),
        (["body", "name"], "missing"),
        (["body", "category_id"], "missing"),
    ]


def test_multiple_errors_together(seeded: TestClient) -> None:
    r = seeded.post("/api/products", json={"sku": "srv r740", "name": "  ", "category_id": 1})
    assert r.status_code == 422
    assert _errors(r) == [
        (["body", "sku"], SKU_MSG, "value_error"),
        (["body", "name"], "Name is required", "value_error"),
    ]


def test_non_object_and_bad_json(seeded: TestClient) -> None:
    assert seeded.post("/api/products", json=[1]).status_code == 422
    r = seeded.post("/api/products", content="{", headers={"content-type": "application/json"})
    assert r.status_code == 422


def test_s4_s8_s11_invariants(seeded: TestClient, session: Session) -> None:
    for i, (sku, cat) in enumerate(
        [("SRV-R750-01", 1), ("ABC", 6), ("ABCDEFGHIJ-KLMNOPQRS", 6), ("SRV-OLD-01", 1)]
    ):
        assert (
            seeded.post(
                "/api/products", json={"sku": sku, "name": f"n{i}", "category_id": cat}
            ).status_code
            == 201
        )
    assert (
        _scalar(
            session,
            "SELECT COUNT(*) FROM products WHERE sku <> upper(sku) OR sku LIKE '-%' "
            "OR sku LIKE '%-' "
            "OR sku LIKE '%--%' OR length(sku) NOT BETWEEN 3 AND 20",
        )
        == 0
    )
    assert (
        _scalar(
            session,
            "SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id "
            "WHERE c.id IS NULL",
        )
        == 0
    )
    row = session.execute(text("SELECT COUNT(*), COUNT(DISTINCT sku) FROM products")).one()
    assert tuple(row) == (14, 14)


def test_empty_catalog_first_id_and_reset_next_id(client: TestClient, session: Session) -> None:
    seed(session, reset=True, empty=True)
    assert client.post("/api/products", json=BODY).json()["id"] == 1
    seed(session, reset=True)
    assert client.post("/api/products", json=BODY).json()["id"] == 11


def test_get_products_422_shape_unchanged(seeded: TestClient) -> None:
    r = seeded.get("/api/products", params={"sort": "nope"})
    assert r.status_code == 422
    (err,) = r.json()["detail"]
    assert err["loc"] == ["query", "sort"]
    assert err["type"] == "enum"
    assert err["msg"].startswith("Input should be")


def test_other_integrity_errors_not_labelled_duplicate(
    seeded: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A primary key collision is not a duplicate SKU: it must not become a 409."""
    session.execute(text("UPDATE products SET id = 11 WHERE sku = 'UPS-3KVA-RM'"))
    session.commit()
    from app.main import app

    c = TestClient(app, raise_server_exceptions=False)
    # max(rowid)+1 is 12 here, so force the collision by pinning the id.
    from sqlalchemy import event

    from app.catalog.models import Product

    @event.listens_for(Product, "before_insert")
    def _pin(_m, _c, target) -> None:  # noqa: ANN001
        target.id = 11

    try:
        r = c.post("/api/products", json=BODY)
    finally:
        event.remove(Product, "before_insert", _pin)
    assert r.status_code == 500


def test_openapi_documents_errors_and_example(client: TestClient) -> None:
    spec = client.get("/openapi.json").json()
    post = spec["paths"]["/api/products"]["post"]
    assert {"201", "409", "422"} <= set(post["responses"])
    assert (
        post["responses"]["409"]["content"]["application/json"]["example"]["detail"][0]["type"]
        == "duplicate"
    )
    assert spec["components"]["schemas"]["ProductCreate"]["examples"][0]["sku"] == "SRV-R750-01"
    assert "/api/categories" in spec["paths"]


INVALID_NAME_MSG = "Name contains invalid characters"


@pytest.mark.parametrize(
    "name",
    ["a\x00b", "\x00", "tab\there", "line\nbreak", "bell\x07", "del\x7f", "c1\x85x"],
)
def test_name_invalid_characters(seeded: TestClient, session: Session, name: str) -> None:
    r = seeded.post("/api/products", json={"sku": "TST-NUL-01", "name": name, "category_id": 1})
    assert r.status_code == 422
    assert _errors(r) == [(["body", "name"], INVALID_NAME_MSG, "value_error")]
    assert _scalar(session, "SELECT COUNT(*) FROM products") == 10


def test_name_lone_surrogate_escape_rejected(seeded: TestClient) -> None:
    raw = b'{"sku":"TST-NUL-02","name":"lone \\ud800","category_id":1}'
    r = seeded.post("/api/products", content=raw, headers={"content-type": "application/json"})
    assert r.status_code == 422
    assert _errors(r) == [(["body", "name"], INVALID_NAME_MSG, "value_error")]


def test_name_invalid_vs_required_vs_length_order(seeded: TestClient) -> None:
    def msg(name: str) -> str:
        r = seeded.post("/api/products", json={"sku": "TST-ORD-01", "name": name, "category_id": 1})
        return r.json()["detail"][0]["msg"]

    assert msg("  \n ") == "Name is required"  # trimmed away: required wins
    assert msg("a\x00" + "b" * 200) == INVALID_NAME_MSG  # invalid wins over length
    assert msg("b" * 121) == "At most 120 characters"


@pytest.mark.parametrize(
    "name",
    [
        "Café Ünïcode",
        "日本語の名前",
        "Rocket 🚀",
        "👨‍👩‍👧 family ZWJ",
        "a\u200bb",
        "x\u00a0y",
        "Ω ≥ 1",
    ],
)
def test_name_ordinary_unicode_accepted(seeded: TestClient, name: str) -> None:
    r = seeded.post("/api/products", json={"sku": "TST-UNI-01", "name": name, "category_id": 1})
    assert r.status_code == 201
    assert r.json()["name"] == name


def test_surrogate_pair_escape_is_a_valid_emoji(seeded: TestClient) -> None:
    raw = b'{"sku":"TST-UNI-02","name":"ok \\ud83d\\ude80","category_id":1}'
    r = seeded.post("/api/products", content=raw, headers={"content-type": "application/json"})
    assert r.status_code == 201
    assert r.json()["name"] == "ok 🚀"


def test_422_has_only_loc_msg_type(seeded: TestClient) -> None:
    r = seeded.post("/api/products", json={"sku": "bad", "name": "", "category_id": "x", "zzz": 1})
    assert r.status_code == 422
    assert all(set(e) == {"loc", "msg", "type"} for e in r.json()["detail"])
    r = seeded.get("/api/products", params={"sort": "nope"})
    assert r.status_code == 422
    assert all(set(e) == {"loc", "msg", "type"} for e in r.json()["detail"])


@pytest.mark.parametrize(
    "raw",
    [
        b'{"sku":"\\ud800","name":"x","category_id":1}',
        b'{"sku":"ABC","name":"x","category_id":1,"k\\udc00":1}',
        b'{"sku":"ABC","name":"x","category_id":"\\ud800"}',
        b'{"sku":"ABC","name":"x","category_id":NaN}',
        b'{"sku":"ABC","name":"x","category_id":Infinity}',
        b'{"sku":"ABC","name":"x","category_id":-Infinity}',
        b'{"sku":"ABC","name":"x","category_id":1,"is_active":NaN}',
        b'{"sku":NaN,"name":"x","category_id":1}',
    ],
)
def test_unserialisable_inputs_give_422_not_500(session: Session, db_url: str, raw: bytes) -> None:
    from app.db import get_session
    from app.main import app

    app.dependency_overrides[get_session] = lambda: session
    try:
        c = TestClient(app, raise_server_exceptions=False)
        r = c.post("/api/products", content=raw, headers={"content-type": "application/json"})
    finally:
        app.dependency_overrides.clear()
    assert r.status_code == 422, r.text
    assert all(set(e) == {"loc", "msg", "type"} for e in r.json()["detail"])
    r.json()  # valid JSON
