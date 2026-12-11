"""Slice 006 backend: POST /api/products/{id}/deactivate and /reactivate.

Test names carry the acceptance criterion they cover (ac1, ac2, ...).
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.seed import seed

INCONSISTENT_SQL = (
    "SELECT COUNT(*) FROM products WHERE (is_active = 1 AND deactivated_at IS NOT NULL) "
    "OR (is_active = 0 AND deactivated_at IS NULL)"
)


@pytest.fixture
def seeded(client: TestClient, session: Session) -> TestClient:
    seed(session, reset=True)
    return client


def _scalar(session: Session, sql: str, **params: object) -> object:
    session.expire_all()
    return session.execute(text(sql), params).scalar_one()


def _state(session: Session, pid: int) -> tuple:
    session.expire_all()
    return tuple(
        session.execute(
            text("SELECT is_active, updated_at, deactivated_at FROM products WHERE id = :i"),
            {"i": pid},
        ).one()
    )


def test_ac1_deactivate(seeded: TestClient, session: Session) -> None:
    before = seeded.get("/api/products/5").json()
    updated_before = _state(session, 5)[1]
    r = seeded.post("/api/products/5/deactivate")
    assert r.status_code == 200
    body = r.json()
    assert body["is_active"] is False
    assert body["deactivated_at"] is not None
    assert body["deactivated_at"] == body["updated_at"]
    assert _state(session, 5)[1] != updated_before  # JSON is second-resolution; compare the DB
    for key in ("id", "sku", "name", "category", "created_at"):
        assert body[key] == before[key]
    assert body["sku"] == "SRV-R740-01"
    assert body == seeded.get("/api/products/5").json()
    # S1
    row = session.execute(
        text(
            "SELECT id, sku, category_id, is_active, deactivated_at IS NOT NULL, "
            "deactivated_at = updated_at FROM products WHERE id = 5"
        )
    ).one()
    assert tuple(row) == (5, "SRV-R740-01", 1, 0, 1, 1)


def test_ac2_reactivate(seeded: TestClient, session: Session) -> None:
    r = seeded.post("/api/products/10/reactivate")
    assert r.status_code == 200
    body = r.json()
    assert body["is_active"] is True
    assert body["deactivated_at"] is None
    assert body["sku"] == "UPS-3KVA-RM"
    assert _state(session, 10)[0] == 1
    assert _state(session, 10)[2] is None


def test_ac2_round_trip(seeded: TestClient) -> None:
    assert seeded.post("/api/products/5/deactivate").status_code == 200
    assert seeded.post("/api/products/5/reactivate").status_code == 200
    body = seeded.get("/api/products/5").json()
    assert body["is_active"] is True
    assert body["deactivated_at"] is None


def test_ac3_wrong_state_is_409_and_writes_nothing(seeded: TestClient, session: Session) -> None:
    before = {pid: _state(session, pid) for pid in (1, 4, 5)}
    seeded.post("/api/products/5/deactivate")
    after_first = _state(session, 5)
    r = seeded.post("/api/products/5/deactivate")
    assert (r.status_code, r.json()) == (409, {"detail": "Product SRV-R740-01 is already inactive"})
    r = seeded.post("/api/products/4/deactivate")
    assert (r.status_code, r.json()) == (409, {"detail": "Product SRV-EDGE-02 is already inactive"})
    r = seeded.post("/api/products/1/reactivate")
    assert (r.status_code, r.json()) == (409, {"detail": "Product CAB-CAT6A-50 is already active"})
    assert _state(session, 1) == before[1]
    assert _state(session, 4) == before[4]
    assert _state(session, 5) == after_first


def test_ac4_unknown_product_is_404(seeded: TestClient, session: Session) -> None:
    for action in ("deactivate", "reactivate"):
        r = seeded.post(f"/api/products/999/{action}")
        assert (r.status_code, r.json()) == (404, {"detail": "Product 999 not found"})
    assert _scalar(session, "SELECT COUNT(*) FROM products WHERE id = 999") == 0


def test_ac5_delete_is_405_and_row_stays(seeded: TestClient, session: Session) -> None:
    r = seeded.delete("/api/products/5")
    assert (r.status_code, r.json()) == (405, {"detail": "Method Not Allowed"})
    assert _scalar(session, "SELECT COUNT(*) FROM products WHERE id = 5") == 1
    assert _scalar(session, "SELECT COUNT(*) FROM products") == 10


def test_ac5_no_delete_route_on_products(seeded: TestClient) -> None:
    from app.main import app

    for route in app.routes:
        path = getattr(route, "path", "")
        if "/products" in path:
            assert "DELETE" not in getattr(route, "methods", set())


def test_ac6_list_keeps_inactive_products(seeded: TestClient) -> None:
    seeded.post("/api/products/5/deactivate")
    body = seeded.get("/api/products").json()
    assert body["total"] == 10
    assert next(p for p in body["items"] if p["sku"] == "SRV-R740-01")["is_active"] is False
    inactive = seeded.get("/api/products?status=inactive").json()
    assert inactive["total"] == 3
    assert [p["sku"] for p in inactive["items"]] == ["SRV-EDGE-02", "SRV-R740-01", "UPS-3KVA-RM"]


def test_s7_flag_and_timestamp_always_consistent(seeded: TestClient, session: Session) -> None:
    assert _scalar(session, INCONSISTENT_SQL) == 0  # seed
    seeded.post("/api/products/5/deactivate")
    seeded.post("/api/products/10/reactivate")
    seeded.post("/api/products/5/deactivate")  # 409
    seeded.post("/api/products/1/reactivate")  # 409
    seeded.post("/api/products/999/deactivate")  # 404
    seeded.delete("/api/products/5")  # 405
    assert _scalar(session, INCONSISTENT_SQL) == 0
