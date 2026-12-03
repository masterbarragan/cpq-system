"""Slice 007: categories API (A1-A30, S1-S12) and GET /api/products/{id}.

`test_a6_to_a30_and_sql_checks` runs the QA API block in order, because the state carries over.
"""

import re
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.catalog import service
from app.catalog.models import Category, utcnow
from app.main import create_app
from app.seed import seed

Z_TS = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
CATEGORY_KEYS = {
    "id",
    "name",
    "is_active",
    "product_count",
    "created_at",
    "updated_at",
    "deactivated_at",
}
NAMES = ["Accessories", "Hardware", "Networking", "Power", "Services", "Software", "Storage"]
COUNTS = [1, 2, 1, 1, 2, 2, 1]
SIXTY = "ABCDEFGHIJ" * 6
CAT8 = {"sku": "CAB-CAT8-10", "name": "Cat8 Patch Cable, 10-pack", "category_id": 6}


@pytest.fixture
def seeded(client: TestClient, session: Session) -> TestClient:
    seed(session, reset=True)
    return client


def _rows(session: Session, sql: str) -> list[tuple]:
    return [tuple(r) for r in session.execute(text(sql)).all()]


def _dup(name: str) -> dict:
    return {
        "detail": [
            {
                "loc": ["body", "name"],
                "msg": f"Category {name} already exists",
                "type": "duplicate",
            }
        ]
    }


def _name_error(msg: str) -> dict:
    return {"detail": [{"loc": ["body", "name"], "msg": msg, "type": "value_error"}]}


def test_a1_a2_a3_a4_a5_read(seeded: TestClient) -> None:
    r = seeded.get("/api/categories")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 7
    assert [c["name"] for c in body["items"]] == NAMES
    assert [c["product_count"] for c in body["items"]] == COUNTS
    for c in body["items"]:
        assert set(c) == CATEGORY_KEYS
        assert c["is_active"] is True
        assert c["deactivated_at"] is None
        assert Z_TS.match(c["created_at"]) and c["created_at"] == c["updated_at"]

    assert seeded.get("/api/categories?status=inactive").json() == {"items": [], "total": 0}
    assert seeded.get("/api/categories?status=active").json()["total"] == 7
    assert seeded.get("/api/categories?status=all").json()["total"] == 7

    bad = seeded.get("/api/categories?status=deleted")
    assert bad.status_code == 422
    assert bad.json()["detail"][0]["loc"] == ["query", "status"]

    one = seeded.get("/api/categories/1")
    assert one.status_code == 200
    assert (one.json()["id"], one.json()["name"], one.json()["product_count"]) == (1, "Hardware", 2)
    assert one.json()["is_active"] is True

    nf = seeded.get("/api/categories/99")
    assert nf.status_code == 404
    assert nf.json() == {"detail": "Category 99 not found"}


@pytest.mark.parametrize("cid", [0, -1, 2**31, 2**31 - 1 + 1000, 2**63, 10**30])
def test_out_of_range_ids_are_404_not_500(seeded: TestClient, cid: int) -> None:
    safe = TestClient(seeded.app, raise_server_exceptions=False)
    assert safe.get(f"/api/categories/{cid}").status_code == 404
    assert safe.patch(f"/api/categories/{cid}", json={"name": "X"}).status_code == 404
    assert safe.post(f"/api/categories/{cid}/deactivate").status_code == 404
    assert safe.post(f"/api/categories/{cid}/reactivate").status_code == 404
    assert safe.get(f"/api/products/{cid}").status_code == 404
    assert safe.get(f"/api/categories/{cid}").json() == {"detail": f"Category {cid} not found"}
    r = safe.post("/api/products", json={"sku": "ABC-1", "name": "x", "category_id": cid})
    assert r.status_code == 422
    assert r.json()["detail"][0]["msg"] == "Unknown category"


def test_non_integer_id_is_422(seeded: TestClient) -> None:
    assert seeded.get("/api/categories/abc").status_code == 422


def test_a6_to_a30_and_sql_checks(seeded: TestClient, session: Session) -> None:
    # S1, S2: after setup
    assert _rows(
        session,
        "SELECT id, name, is_active, deactivated_at IS NULL, updated_at = created_at "
        "FROM categories ORDER BY id",
    ) == [
        (1, "Hardware", 1, 1, 1),
        (2, "Software", 1, 1, 1),
        (3, "Networking", 1, 1, 1),
        (4, "Storage", 1, 1, 1),
        (5, "Services", 1, 1, 1),
        (6, "Accessories", 1, 1, 1),
        (7, "Power", 1, 1, 1),
    ]
    assert _rows(
        session,
        "SELECT c.name, COUNT(p.id) FROM categories c LEFT JOIN products p ON p.category_id = c.id "
        "GROUP BY c.id ORDER BY lower(c.name)",
    ) == list(zip(NAMES, COUNTS, strict=True))

    # A6
    r = seeded.post("/api/categories", json={"name": "Cabling"})
    assert r.status_code == 201
    assert r.headers["location"] == "/api/categories/8"
    assert r.json()["id"] == 8
    assert r.json()["is_active"] is True
    assert r.json()["product_count"] == 0
    assert r.json()["deactivated_at"] is None
    assert set(r.json()) == CATEGORY_KEYS
    # A7
    r = seeded.post("/api/categories", json={"name": "  Licences  "})
    assert (r.status_code, r.json()["id"], r.json()["name"]) == (201, 9, "Licences")
    # A8, A9
    r = seeded.post("/api/categories", json={"name": "hardware"})
    assert r.status_code == 409
    assert r.json() == _dup("Hardware")
    r = seeded.post("/api/categories", json={"name": "  POWER "})
    assert (r.status_code, r.json()) == (409, _dup("Power"))
    # A10, A11, A12
    r = seeded.post("/api/categories", json={"name": "   "})
    assert (r.status_code, r.json()) == (422, _name_error("Name is required"))
    r = seeded.post("/api/categories", json={"name": SIXTY + "K"})
    assert (r.status_code, r.json()) == (422, _name_error("At most 60 characters"))
    r = seeded.post("/api/categories", json={"name": SIXTY})
    assert r.status_code == 201 and r.json()["id"] == 10 and len(r.json()["name"]) == 60
    # A13
    r = seeded.post("/api/categories", json={"name": "Spare parts", "is_active": False})
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == ["body", "is_active"]
    # S3, S4
    assert _rows(
        session,
        "SELECT id, name, length(name), is_active FROM categories WHERE id >= 8 ORDER BY id",
    ) == [(8, "Cabling", 7, 1), (9, "Licences", 8, 1), (10, SIXTY, 60, 1)]
    assert _rows(session, "SELECT COUNT(*) FROM categories") == [(10,)]
    assert (
        _rows(
            session,
            "SELECT lower(name), COUNT(*) FROM categories GROUP BY lower(name) HAVING COUNT(*) > 1",
        )
        == []
    )

    # A14
    before = _rows(session, "SELECT created_at, updated_at FROM categories WHERE id = 8")[0]
    r = seeded.patch("/api/categories/8", json={"name": "Cables"})
    assert r.status_code == 200 and r.json()["name"] == "Cables"
    after = _rows(session, "SELECT created_at, updated_at FROM categories WHERE id = 8")[0]
    assert after[1] > before[1] and after[1] > after[0]  # microseconds in the DB
    assert r.json()["updated_at"] >= r.json()["created_at"]
    # A15
    r = seeded.patch("/api/categories/8", json={"name": "CABLES"})
    assert (r.status_code, r.json()["name"]) == (200, "CABLES")
    # A16, A17, A18
    r = seeded.patch("/api/categories/8", json={"name": "software"})
    assert (r.status_code, r.json()) == (409, _dup("Software"))
    r = seeded.patch("/api/categories/8", json={"name": ""})
    assert (r.status_code, r.json()) == (422, _name_error("Name is required"))
    r = seeded.patch("/api/categories/99", json={"name": "Ghost"})
    assert (r.status_code, r.json()) == (404, {"detail": "Category 99 not found"})
    # S5
    assert _rows(session, "SELECT name FROM categories WHERE id = 8") == [("CABLES",)]
    assert _rows(session, "SELECT COUNT(*) FROM categories WHERE name = 'Ghost'") == [(0,)]

    # A19, S6
    r = seeded.patch("/api/categories/1", json={"name": "Compute Hardware"})
    assert r.status_code == 200
    p = seeded.get("/api/products/5")
    assert p.status_code == 200
    assert p.json()["category"] == {"id": 1, "name": "Compute Hardware"}
    assert _rows(session, "SELECT name FROM categories WHERE id = 1") == [("Compute Hardware",)]
    assert _rows(session, "SELECT COUNT(*) FROM products WHERE category_id = 1") == [(2,)]

    # A20, S7
    r = seeded.post("/api/categories/6/deactivate")
    assert r.status_code == 200
    body = r.json()
    assert body["is_active"] is False and body["product_count"] == 1
    assert body["deactivated_at"] is not None and body["deactivated_at"] == body["updated_at"]
    assert _rows(
        session,
        "SELECT is_active, deactivated_at IS NOT NULL, deactivated_at = updated_at "
        "FROM categories WHERE id = 6",
    ) == [(0, 1, 1)]
    untouched = _rows(session, "SELECT id, updated_at FROM categories WHERE id IN (1, 6)")
    # A21, A22, A23: wrong state / unknown id write nothing (S8)
    r = seeded.post("/api/categories/6/deactivate")
    assert (r.status_code, r.json()) == (
        409,
        {"detail": "Category Accessories is already inactive"},
    )
    r = seeded.post("/api/categories/1/reactivate")
    assert (r.status_code, r.json()) == (
        409,
        {"detail": "Category Compute Hardware is already active"},
    )
    r = seeded.post("/api/categories/99/deactivate")
    assert (r.status_code, r.json()) == (404, {"detail": "Category 99 not found"})
    assert _rows(session, "SELECT id, updated_at FROM categories WHERE id IN (1, 6)") == untouched
    # A24
    r = seeded.get("/api/categories?status=active")
    assert r.json()["total"] == 9
    assert [c["name"] for c in r.json()["items"]] == [
        SIXTY,
        "CABLES",
        "Compute Hardware",
        "Licences",
        "Networking",
        "Power",
        "Services",
        "Software",
        "Storage",
    ]
    assert [c["name"] for c in seeded.get("/api/categories?status=inactive").json()["items"]] == [
        "Accessories"
    ]
    # A25, S8
    r = seeded.get("/api/products/1")
    assert r.status_code == 200
    assert r.json()["sku"] == "CAB-CAT6A-50"
    assert r.json()["category"] == {"id": 6, "name": "Accessories"}
    assert r.json()["is_active"] is True
    assert _rows(
        session, "SELECT sku, category_id, is_active FROM products WHERE category_id = 6"
    ) == [("CAB-CAT6A-50", 6, 1)]
    # A26, S9
    r = seeded.post("/api/products", json=CAT8)
    assert r.status_code == 422
    assert r.json() == {
        "detail": [
            {
                "loc": ["body", "category_id"],
                "msg": "Category is inactive",
                "type": "value_error",
            }
        ]
    }
    assert _rows(session, "SELECT COUNT(*) FROM products WHERE sku = 'CAB-CAT8-10'") == [(0,)]
    # unknown stays "Unknown category"
    r = seeded.post("/api/products", json={**CAT8, "category_id": 99})
    assert r.json()["detail"][0]["msg"] == "Unknown category"
    # A27
    r = seeded.post("/api/categories", json={"name": "accessories"})
    assert (r.status_code, r.json()) == (409, _dup("Accessories"))
    # A28, S10
    r = seeded.post("/api/categories/6/reactivate")
    assert r.status_code == 200
    assert r.json()["is_active"] is True and r.json()["deactivated_at"] is None
    # A29
    r = seeded.post("/api/products", json=CAT8)
    assert r.status_code == 201
    assert r.json()["category"] == {"id": 6, "name": "Accessories"}
    assert _rows(session, "SELECT is_active, deactivated_at FROM categories WHERE id = 6") == [
        (1, None)
    ]
    assert _rows(session, "SELECT sku, category_id FROM products WHERE sku = 'CAB-CAT8-10'") == [
        ("CAB-CAT8-10", 6)
    ]
    # A30, S11
    r = seeded.delete("/api/categories/6")
    assert r.status_code == 405
    assert r.json() == {"detail": "Method Not Allowed"}
    assert _rows(session, "SELECT COUNT(*) FROM categories") == [(10,)]
    assert _rows(
        session,
        "SELECT COUNT(*) FROM categories WHERE (is_active = 1 AND deactivated_at IS NOT NULL) "
        "OR (is_active = 0 AND deactivated_at IS NULL)",
    ) == [(0,)]
    # S12
    assert _rows(
        session,
        "SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id "
        "WHERE c.id IS NULL",
    ) == [(0,)]


def test_delete_is_405_with_static_catch_all(
    session: Session, tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / "index.html").write_text("<html></html>", encoding="utf-8")
    app = create_app(tmp_path)
    from app.db import get_session

    def _override() -> Iterator[Session]:
        yield session

    app.dependency_overrides[get_session] = _override
    seed(session, reset=True)
    c = TestClient(app)
    for method, url in [
        ("DELETE", "/api/categories/6"),
        ("PUT", "/api/categories/6"),
        ("GET", "/api/categories/6/deactivate"),
        ("DELETE", "/api/categories"),
    ]:
        r = c.request(method, url)
        assert r.status_code == 405, (method, url)
        assert r.json() == {"detail": "Method Not Allowed"}
    assert c.get("/api/categories/6").status_code == 200
    assert c.get("/api/categories/99").json() == {"detail": "Category 99 not found"}


def test_patch_same_exact_name_writes_nothing(seeded: TestClient, session: Session) -> None:
    before = _rows(session, "SELECT name, updated_at FROM categories WHERE id = 2")
    r = seeded.patch("/api/categories/2", json={"name": "  Software "})
    assert r.status_code == 200 and r.json()["name"] == "Software"
    assert _rows(session, "SELECT name, updated_at FROM categories WHERE id = 2") == before
    assert r.json()["product_count"] == 2


def test_patch_rename_own_case_changes_name_and_updated_at(
    seeded: TestClient, session: Session
) -> None:
    before = _rows(session, "SELECT updated_at FROM categories WHERE id = 2")[0][0]
    r = seeded.patch("/api/categories/2", json={"name": "SOFTWARE"})
    assert r.status_code == 200 and r.json()["name"] == "SOFTWARE"
    assert _rows(session, "SELECT updated_at FROM categories WHERE id = 2")[0][0] > before


def test_name_rules(seeded: TestClient) -> None:
    assert seeded.post("/api/categories", json={"name": ""}).json() == _name_error(
        "Name is required"
    )
    r = seeded.post("/api/categories", json={"name": "a\u0000b"})
    assert (r.status_code, r.json()) == (422, _name_error("Name contains invalid characters"))
    r = seeded.post("/api/categories", json={"name": "a\tb"})
    assert r.json() == _name_error("Name contains invalid characters")
    # padded 60 is trimmed first and accepted; 61 after trimming is rejected
    assert seeded.post("/api/categories", json={"name": f"  {SIXTY}  "}).status_code == 201
    r = seeded.post("/api/categories", json={"name": "Z" * 61})
    assert r.json() == _name_error("At most 60 characters")
    # strict types and required field
    assert seeded.post("/api/categories", json={"name": 5}).status_code == 422
    assert seeded.post("/api/categories", json={"name": None}).status_code == 422
    r = seeded.post("/api/categories", json={})
    assert r.status_code == 422 and r.json()["detail"][0]["loc"] == ["body", "name"]
    assert seeded.patch("/api/categories/1", json={}).status_code == 422
    r = seeded.patch("/api/categories/1", json={"name": "X", "is_active": False})
    assert r.status_code == 422 and r.json()["detail"][0]["loc"] == ["body", "is_active"]
    assert seeded.patch("/api/categories/1", json={"name": "a\u0000"}).status_code == 422


def test_unicode_case_insensitive_duplicate_is_consistent(
    seeded: TestClient, session: Session
) -> None:
    """SQLite's lower() is ASCII-only, so the service compares in Python: the same 409 on both."""
    assert seeded.post("/api/categories", json={"name": "Élan"}).status_code == 201
    r = seeded.post("/api/categories", json={"name": "élan"})
    assert (r.status_code, r.json()) == (409, _dup("Élan"))
    assert (
        seeded.post("/api/categories", json={"name": "Elan"}).status_code == 201
    )  # no accent fold
    r = seeded.patch("/api/categories/8", json={"name": "ÉLAN"})  # own name, other case
    assert r.status_code == 200
    seeded.post("/api/categories", json={"name": "Straße"})
    r = seeded.patch("/api/categories/8", json={"name": "STRAßE"})
    assert (r.status_code, r.json()) == (409, _dup("Straße"))


def test_race_unique_index_is_translated_to_409(
    seeded: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The service lookup misses (a concurrent insert): the index violation becomes the same 409."""
    monkeypatch.setattr(service, "_find_category_by_name", lambda *a, **k: None)
    monkeypatch.setattr(
        service,
        "_stored_name_after_conflict",
        lambda s, name, exclude_id: "Hardware",
    )
    r = seeded.post("/api/categories", json={"name": "HARDWARE"})
    assert (r.status_code, r.json()) == (409, _dup("Hardware"))
    r = seeded.patch("/api/categories/2", json={"name": "hardware"})
    assert (r.status_code, r.json()) == (409, _dup("Hardware"))
    # session is usable after the rollback and nothing was written
    assert _rows(session, "SELECT COUNT(*) FROM categories") == [(7,)]
    assert _rows(session, "SELECT name FROM categories WHERE id = 2") == [("Software",)]
    assert seeded.post("/api/categories", json={"name": "Cabling"}).status_code == 201


def test_race_lookup_after_rollback_finds_stored_name(session: Session) -> None:
    seed(session, reset=True)
    assert service._stored_name_after_conflict(session, "pOWER", None) == "Power"
    assert service._stored_name_after_conflict(session, "pOWER", 7) == "pOWER"


def test_other_integrity_errors_are_not_translated(session: Session) -> None:
    from sqlalchemy.exc import IntegrityError

    seed(session, reset=True)
    session.add(Category(id=1, name="Dup id", created_at=utcnow(), updated_at=utcnow()))
    with pytest.raises(IntegrityError) as info:
        session.commit()
    session.rollback()
    assert service._is_category_name_violation(info.value) is False
    session.add(Category(name="hardware", created_at=utcnow(), updated_at=utcnow()))
    with pytest.raises(IntegrityError) as info2:
        session.commit()
    session.rollback()
    assert service._is_category_name_violation(info2.value) is True


def test_product_count_is_one_query(seeded: TestClient, session: Session) -> None:
    from sqlalchemy import event

    statements: list[str] = []
    engine = session.get_bind()

    def _count(_conn, _cur, statement, *_rest) -> None:
        statements.append(statement)

    event.listen(engine, "before_cursor_execute", _count)
    try:
        assert seeded.get("/api/categories").status_code == 200
    finally:
        event.remove(engine, "before_cursor_execute", _count)
    assert len(statements) == 1


def test_products_list_category_stays_id_and_name(seeded: TestClient) -> None:
    items = seeded.get("/api/products").json()["items"]
    assert all(set(p["category"]) == {"id", "name"} for p in items)


def test_get_product_and_404(seeded: TestClient) -> None:
    r = seeded.get("/api/products/5")
    assert r.status_code == 200
    assert r.json()["sku"] == "SRV-R740-01"
    assert set(r.json()) == {
        "id",
        "sku",
        "name",
        "category",
        "is_active",
        "created_at",
        "updated_at",
        "deactivated_at",
    }
    nf = seeded.get("/api/products/999")
    assert (nf.status_code, nf.json()) == (404, {"detail": "Product 999 not found"})


def test_category_deactivated_with_products_keeps_them(seeded: TestClient) -> None:
    seeded.post("/api/categories/5/deactivate")
    prods = seeded.get("/api/products?q=Services").json()
    assert prods["total"] == 2 and all(p["is_active"] for p in prods["items"])


def test_openapi_documents_categories(seeded: TestClient) -> None:
    spec = seeded.get("/openapi.json").json()
    paths = spec["paths"]
    assert set(paths["/api/categories"]) == {"get", "post"}
    assert set(paths["/api/categories/{category_id}"]) == {"get", "patch"}
    assert "post" in paths["/api/categories/{category_id}/deactivate"]
    assert "post" in paths["/api/categories/{category_id}/reactivate"]
    assert "get" in paths["/api/products/{product_id}"]
    post = paths["/api/categories"]["post"]["responses"]
    assert {"201", "409", "422"} <= set(post)
    assert post["409"]["content"]["application/json"]["example"]["detail"][0]["type"] == "duplicate"
    deact = paths["/api/categories/{category_id}/deactivate"]["post"]["responses"]
    assert {"200", "404", "409"} <= set(deact)
    assert deact["409"]["content"]["application/json"]["example"] == {
        "detail": "Category Accessories is already inactive"
    }
    assert "404" in paths["/api/products/{product_id}"]["get"]["responses"]
    assert spec["components"]["schemas"]["CategoryCreate"]["examples"][0] == {"name": "Cabling"}


@pytest.mark.parametrize("active", [False, True])
def test_simultaneous_status_changes_only_one_wins(
    seeded: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch, active: bool
) -> None:
    """Another request changes the status after this one has checked it: wrong state, no write."""
    if active:
        service.set_category_active(session, 6, False)

    def other_request_first():
        session.execute(text("UPDATE categories SET is_active = :a WHERE id = 6"), {"a": active})
        return utcnow()

    monkeypatch.setattr(service, "utcnow", other_request_first)
    with pytest.raises(service.CategoryStateError):
        service.set_category_active(session, 6, active)
