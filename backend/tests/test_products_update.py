"""Slice 005 backend: GET /api/products/{id} and PATCH /api/products/{id}.

Test names carry the acceptance criterion they cover (ac1, ac2, ...).
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.seed import seed

SKU_MSG = "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups"
NEW_NAME = "Rack Server R740xd, 2x Xeon Silver, 128 GB"


@pytest.fixture
def seeded(client: TestClient, session: Session) -> TestClient:
    seed(session, reset=True)
    return client


def _row(session: Session, pid: int) -> tuple:
    session.expire_all()
    return tuple(
        session.execute(
            text(
                "SELECT sku, name, category_id, is_active, created_at, updated_at, deactivated_at "
                "FROM products WHERE id = :i"
            ),
            {"i": pid},
        ).one()
    )


def _errors(r) -> list[tuple[list, str, str]]:
    return [(e["loc"], e["msg"], e["type"]) for e in r.json()["detail"]]


def test_ac1_get_one(seeded: TestClient) -> None:
    r = seeded.get("/api/products/5")
    assert r.status_code == 200
    body = r.json()
    assert body["sku"] == "SRV-R740-01"
    assert body["category"] == {"id": 1, "name": "Hardware"}
    assert body["is_active"] is True
    assert body == next(p for p in seeded.get("/api/products").json()["items"] if p["id"] == 5)


def test_ac1_get_unknown_is_404(seeded: TestClient) -> None:
    r = seeded.get("/api/products/999")
    assert r.status_code == 404
    assert r.json() == {"detail": "Product 999 not found"}


def test_ac2_update_name_and_category(seeded: TestClient, session: Session) -> None:
    before = seeded.get("/api/products/5").json()
    r = seeded.patch("/api/products/5", json={"name": NEW_NAME, "category_id": 4})
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == NEW_NAME
    assert body["category"] == {"id": 4, "name": "Storage"}
    for key in ("id", "sku", "is_active", "created_at", "deactivated_at"):
        assert body[key] == before[key]
    assert body["updated_at"] >= before["updated_at"]
    row = _row(session, 5)
    assert row[:4] == ("SRV-R740-01", NEW_NAME, 4, 1)
    assert seeded.get("/api/products/5").json() == body


def test_ac2_updated_at_is_later(seeded: TestClient, session: Session) -> None:
    before = _row(session, 5)[5]
    seeded.patch("/api/products/5", json={"category_id": 3})
    assert _row(session, 5)[5] > before


def test_ac3_partial_category_only(seeded: TestClient) -> None:
    before = seeded.get("/api/products/5").json()
    body = seeded.patch("/api/products/5", json={"category_id": 3}).json()
    assert body["category"] == {"id": 3, "name": "Networking"}
    assert (body["sku"], body["name"]) == (before["sku"], before["name"])


def test_ac3_partial_name_only(seeded: TestClient) -> None:
    before = seeded.get("/api/products/5").json()
    body = seeded.patch("/api/products/5", json={"name": "Only the name"}).json()
    assert body["name"] == "Only the name"
    assert (body["sku"], body["category"]) == (before["sku"], before["category"])


def test_ac3_partial_sku_only(seeded: TestClient) -> None:
    before = seeded.get("/api/products/5").json()
    body = seeded.patch("/api/products/5", json={"sku": "SRV-R740-09"}).json()
    assert body["sku"] == "SRV-R740-09"
    assert (body["name"], body["category"]) == (before["name"], before["category"])


def test_ac3_empty_body_is_422(seeded: TestClient, session: Session) -> None:
    before = _row(session, 5)
    r = seeded.patch("/api/products/5", json={})
    assert r.status_code == 422
    assert _errors(r) == [(["body"], "At least one field is required", "value_error")]
    assert _row(session, 5) == before


def test_ac4_sku_change_and_order(seeded: TestClient, session: Session) -> None:
    before = seeded.get("/api/products/5").json()
    r = seeded.patch("/api/products/5", json={"sku": "SRV-R740-02"})
    assert r.status_code == 200
    body = r.json()
    assert body["sku"] == "SRV-R740-02"
    for key in ("id", "name", "category", "is_active", "created_at"):
        assert body[key] == before[key]
    listing = seeded.get("/api/products").json()
    skus = [p["sku"] for p in listing["items"]]
    assert skus[3:6] == ["SRV-EDGE-02", "SRV-R740-02", "STO-NAS-24T"]
    assert "SRV-R740-01" not in skus
    assert listing["total"] == 10


@pytest.mark.parametrize("sku", ["srv-r740-02", "AB--1", "AB", "A" * 21, "-AB", "AB-", "AB 1"])
def test_ac4_bad_sku_format_is_422(seeded: TestClient, session: Session, sku: str) -> None:
    r = seeded.patch("/api/products/5", json={"sku": sku})
    assert r.status_code == 422
    assert _errors(r) == [(["body", "sku"], SKU_MSG, "value_error")]
    assert _row(session, 5)[0] == "SRV-R740-01"


@pytest.mark.parametrize(
    ("sku", "other"), [("UPS-3KVA-RM", "inactive"), ("NET-SW48-POE", "active")]
)
def test_ac5_duplicate_sku_is_409(
    seeded: TestClient, session: Session, sku: str, other: str
) -> None:
    before = _row(session, 5)
    r = seeded.patch("/api/products/5", json={"sku": sku})
    assert r.status_code == 409
    assert r.json() == {
        "detail": [
            {"loc": ["body", "sku"], "msg": f"SKU {sku} already exists", "type": "duplicate"}
        ]
    }
    assert _row(session, 5) == before


def test_ac5_duplicate_sku_with_other_fields_writes_nothing(
    seeded: TestClient, session: Session
) -> None:
    before = _row(session, 5)
    r = seeded.patch(
        "/api/products/5", json={"sku": "UPS-3KVA-RM", "name": "X name", "category_id": 4}
    )
    assert r.status_code == 409
    assert _row(session, 5) == before


def test_ac5_own_sku_is_not_a_conflict(seeded: TestClient, session: Session) -> None:
    before = _row(session, 5)
    r = seeded.patch("/api/products/5", json={"sku": "SRV-R740-01"})
    assert r.status_code == 200
    assert r.json()["sku"] == "SRV-R740-01"
    assert _row(session, 5) == before  # no write


def test_ac6_noop_keeps_updated_at(seeded: TestClient, session: Session) -> None:
    seeded.patch("/api/products/5", json={"name": NEW_NAME, "category_id": 3})
    before = _row(session, 5)
    r = seeded.patch(
        "/api/products/5", json={"name": f"  {NEW_NAME}  ", "category_id": 3, "sku": "SRV-R740-01"}
    )
    assert r.status_code == 200
    assert r.json()["name"] == NEW_NAME
    assert _row(session, 5) == before


def test_ac7_unknown_fields_are_422(seeded: TestClient, session: Session) -> None:
    before = _row(session, 5)
    for field, value in (("is_active", False), ("id", 50)):
        r = seeded.patch("/api/products/5", json={field: value})
        assert r.status_code == 422
        assert r.json()["detail"][0]["loc"] == ["body", field]
    r = seeded.patch("/api/products/5", json={"name": "Valid", "is_active": False})
    assert r.status_code == 422
    assert _row(session, 5) == before


def test_ac8_name_whitespace_only(seeded: TestClient, session: Session) -> None:
    r = seeded.patch("/api/products/5", json={"name": "   "})
    assert r.status_code == 422
    assert _errors(r) == [(["body", "name"], "Name is required", "value_error")]
    assert _row(session, 5)[1] == "Rack Server R740, 2x Xeon Silver, 128 GB"


def test_ac8_name_length_limits(seeded: TestClient) -> None:
    r = seeded.patch("/api/products/5", json={"name": "ABCDEFGHIJ" * 12 + "K"})
    assert r.status_code == 422
    assert _errors(r) == [(["body", "name"], "At most 120 characters", "value_error")]
    r = seeded.patch("/api/products/5", json={"name": "ABCDEFGHIJ" * 12})
    assert r.status_code == 200
    assert len(r.json()["name"]) == 120


def test_ac8_name_is_trimmed(seeded: TestClient) -> None:
    r = seeded.patch("/api/products/5", json={"name": "  Rack Server R740  "})
    assert r.status_code == 200
    assert r.json()["name"] == "Rack Server R740"


def test_ac8_unknown_category(seeded: TestClient, session: Session) -> None:
    before = _row(session, 5)
    for cid in (99, 0, 2**40):
        r = seeded.patch("/api/products/5", json={"category_id": cid})
        assert r.status_code == 422
        assert _errors(r) == [(["body", "category_id"], "Unknown category", "value_error")]
    assert _row(session, 5) == before


def test_ac8_null_and_wrong_types_are_422(seeded: TestClient) -> None:
    for body in ({"name": None}, {"sku": None}, {"category_id": None}, {"category_id": "3"}):
        assert seeded.patch("/api/products/5", json=body).status_code == 422


def test_ac8_unknown_product_is_404(seeded: TestClient, session: Session) -> None:
    r = seeded.patch("/api/products/999", json={"name": "Ghost"})
    assert r.status_code == 404
    assert r.json() == {"detail": "Product 999 not found"}
    assert session.execute(text("SELECT COUNT(*) FROM products")).scalar_one() == 10


def test_ac8_unknown_product_with_unknown_category_is_404(seeded: TestClient) -> None:
    r = seeded.patch("/api/products/999", json={"category_id": 99})
    assert r.status_code == 404


def test_ac9_inactive_category_rejected_for_another_product(
    seeded: TestClient, session: Session
) -> None:
    assert seeded.post("/api/categories/6/deactivate").status_code == 200
    before = _row(session, 2)
    r = seeded.patch("/api/products/2", json={"category_id": 6})
    assert r.status_code == 422
    assert _errors(r) == [(["body", "category_id"], "Category is inactive", "value_error")]
    assert _row(session, 2) == before


def test_ac9_product_keeps_its_inactive_category(seeded: TestClient, session: Session) -> None:
    seeded.post("/api/categories/6/deactivate")
    r = seeded.patch("/api/products/1", json={"name": "Cat6A Patch Cable, 50-pack, blue"})
    assert r.status_code == 200
    assert r.json()["category"] == {"id": 6, "name": "Accessories"}
    assert r.json()["name"] == "Cat6A Patch Cable, 50-pack, blue"


def test_ac9_current_inactive_category_is_noop(seeded: TestClient, session: Session) -> None:
    seeded.post("/api/categories/6/deactivate")
    before = _row(session, 1)
    r = seeded.patch("/api/products/1", json={"category_id": 6})
    assert r.status_code == 200
    assert r.json()["category"]["id"] == 6
    assert _row(session, 1) == before


def test_ac9_reactivated_category_accepted(seeded: TestClient) -> None:
    seeded.post("/api/categories/6/deactivate")
    seeded.post("/api/categories/6/reactivate")
    r = seeded.patch("/api/products/2", json={"category_id": 6})
    assert r.status_code == 200
    assert r.json()["category"] == {"id": 6, "name": "Accessories"}


def test_ac10_inactive_product_is_editable(seeded: TestClient, session: Session) -> None:
    before = _row(session, 4)
    r = seeded.patch("/api/products/4", json={"name": "Edge Compute Node, fanless, gen 2"})
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "Edge Compute Node, fanless, gen 2"
    assert body["is_active"] is False
    assert body["deactivated_at"] is not None
    assert _row(session, 4)[6] == before[6]


def test_ac16_last_save_wins(seeded: TestClient, session: Session) -> None:
    a = seeded.patch("/api/products/3", json={"name": "48-Port PoE+ Managed Switch, tab A"})
    b = seeded.patch("/api/products/3", json={"name": "48-Port PoE+ Managed Switch, tab B"})
    assert a.status_code == b.status_code == 200
    assert _row(session, 3)[1] == "48-Port PoE+ Managed Switch, tab B"
    assert seeded.get("/api/products/3").json()["name"].endswith("tab B")


def test_integrity_nothing_extra_written(seeded: TestClient, session: Session) -> None:
    seeded.patch("/api/products/5", json={"sku": "SRV-R740-02"})
    assert session.execute(text("SELECT COUNT(*), COUNT(DISTINCT sku) FROM products")).one() == (
        10,
        10,
    )
