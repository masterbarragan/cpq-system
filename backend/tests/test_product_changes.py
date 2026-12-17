"""Slice 008 backend: product change log (writes in PATCH / deactivate / reactivate, GET changes).

Test names carry the acceptance criterion they cover (ac1, ac2, ...); S-numbers refer to the
SQL checks of the spec.
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.catalog import service
from app.catalog.schemas import ProductUpdate
from app.seed import seed

OLD_NAME = "Rack Server R740, 2x Xeon Silver, 128 GB"
NEW_NAME = "Rack Server R740xd, 2x Xeon Silver, 128 GB"


@pytest.fixture
def seeded(client: TestClient, session: Session) -> TestClient:
    seed(session, reset=True)
    return client


def _rows(session: Session, pid: int = 5) -> list[tuple]:
    session.expire_all()
    return [
        tuple(r)
        for r in session.execute(
            text(
                "SELECT field, old_value, new_value FROM product_changes "
                "WHERE product_id = :p ORDER BY id"
            ),
            {"p": pid},
        )
    ]


def _count(session: Session) -> int:
    session.expire_all()
    return session.execute(text("SELECT COUNT(*) FROM product_changes")).scalar_one()


def _changes(client: TestClient, pid: int = 5) -> dict:
    r = client.get(f"/api/products/{pid}/changes")
    assert r.status_code == 200
    return r.json()


def test_ac1_edit_logs_one_entry_per_changed_field(seeded: TestClient, session: Session) -> None:
    assert _count(session) == 0  # S1
    r = seeded.patch("/api/products/5", json={"name": NEW_NAME, "category_id": 4})
    assert r.status_code == 200
    updated_at = r.json()["updated_at"]
    assert _rows(session) == [  # S2, insertion order name, category
        ("name", OLD_NAME, NEW_NAME),
        ("category", "Hardware", "Storage"),
    ]
    body = _changes(seeded)
    assert body["total"] == 2
    assert [(i["field"], i["old_value"], i["new_value"]) for i in body["items"]] == [
        ("category", "Hardware", "Storage"),
        ("name", OLD_NAME, NEW_NAME),
    ]
    assert [i["changed_at"] for i in body["items"]] == [updated_at, updated_at]
    # S3: one timestamp, equal to products.updated_at
    row = session.execute(
        text(
            "SELECT COUNT(DISTINCT pc.changed_at), MAX(pc.changed_at) = p.updated_at "
            "FROM product_changes pc JOIN products p ON p.id = pc.product_id "
            "WHERE pc.product_id = 5"
        )
    ).one()
    assert tuple(row) == (1, 1)


def test_ac1_all_three_fields_in_log_order(seeded: TestClient, session: Session) -> None:
    r = seeded.patch(
        "/api/products/5", json={"category_id": 2, "name": "New name", "sku": "SRV-R740-09"}
    )
    assert r.status_code == 200
    assert [row[0] for row in _rows(session)] == ["sku", "name", "category"]


def test_ac2_sku_change_is_logged(seeded: TestClient, session: Session) -> None:
    assert seeded.patch("/api/products/5", json={"sku": "SRV-R740-02"}).status_code == 200
    assert _rows(session) == [("sku", "SRV-R740-01", "SRV-R740-02")]  # S4
    item = _changes(seeded)["items"][0]
    assert (item["field"], item["old_value"], item["new_value"]) == (
        "sku",
        "SRV-R740-01",
        "SRV-R740-02",
    )


def test_ac3_deactivate_reactivate_are_logged(seeded: TestClient, session: Session) -> None:
    r1 = seeded.post("/api/products/5/deactivate")
    assert r1.status_code == 200
    body = _changes(seeded)
    assert body["total"] == 1
    assert body["items"][0]["field"] == "is_active"
    assert (body["items"][0]["old_value"], body["items"][0]["new_value"]) == ("true", "false")
    assert body["items"][0]["changed_at"] == r1.json()["updated_at"]
    r2 = seeded.post("/api/products/5/reactivate")
    assert r2.status_code == 200
    body = _changes(seeded)
    assert body["total"] == 2
    assert (body["items"][0]["old_value"], body["items"][0]["new_value"]) == ("false", "true")
    assert body["items"][0]["changed_at"] == r2.json()["updated_at"]
    assert _rows(session) == [  # S5
        ("is_active", "true", "false"),
        ("is_active", "false", "true"),
    ]
    assert (  # S6
        session.execute(
            text(
                "SELECT pc.changed_at = p.updated_at FROM product_changes pc "
                "JOIN products p ON p.id = pc.product_id "
                "WHERE pc.id = (SELECT MAX(id) FROM product_changes WHERE product_id = 5)"
            )
        ).scalar_one()
        == 1
    )


def test_ac4_no_entries_for_noop_and_errors(seeded: TestClient, session: Session) -> None:
    seeded.patch("/api/products/5", json={"sku": "SRV-R740-02"})
    seeded.post("/api/products/5/deactivate")
    seeded.post("/api/products/5/reactivate")
    assert _count(session) == 3
    # no-op: own SKU, same name after trimming, same category
    r = seeded.patch(
        "/api/products/5",
        json={"sku": "SRV-R740-02", "name": f"  {OLD_NAME}  ", "category_id": 1},
    )
    assert r.status_code == 200
    assert seeded.patch("/api/products/5", json={"name": ""}).status_code == 422
    assert seeded.patch("/api/products/5", json={"category_id": 999}).status_code == 422
    assert seeded.patch("/api/products/5", json={"sku": "UPS-3KVA-RM"}).status_code == 409
    assert seeded.post("/api/products/5/reactivate").status_code == 409
    assert seeded.post("/api/products/4/deactivate").status_code == 409
    assert seeded.patch("/api/products/999", json={"name": "X"}).status_code == 404
    assert seeded.post("/api/products/999/deactivate").status_code == 404
    assert _count(session) == 3  # S7
    assert _rows(session, 999) == []


def test_ac4_409_with_other_field_changes_writes_nothing(
    seeded: TestClient, session: Session
) -> None:
    r = seeded.patch("/api/products/5", json={"name": "Changed", "sku": "UPS-3KVA-RM"})
    assert r.status_code == 409
    assert _count(session) == 0
    assert seeded.get("/api/products/5").json()["name"] == OLD_NAME


def test_ac4_duplicate_sku_race_writes_no_entry(
    seeded: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The pre-check passes but the unique index fires on commit: nothing is logged."""
    original = session.scalar

    def blind(*args: object, **kwargs: object) -> object:
        return None

    monkeypatch.setattr(session, "scalar", blind)
    r = seeded.patch("/api/products/5", json={"name": "Changed", "sku": "UPS-3KVA-RM"})
    monkeypatch.setattr(session, "scalar", original)
    assert r.status_code == 409
    assert _count(session) == 0


def test_ac4_state_race_writes_no_entry(
    seeded: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The guarded UPDATE matches no row (state changed meanwhile): 409 and no entry."""
    product = service.get_product(session, 5)
    session.execute(text("UPDATE products SET is_active = 0 WHERE id = 5"))
    # the ORM object still believes it is active, as in a lost race
    session.refresh = lambda *a, **k: None  # type: ignore[method-assign]
    monkeypatch.setattr(service, "get_product", lambda s, pid: product)
    with pytest.raises(service.ProductStateError):
        service.set_product_active(session, 5, False)
    assert _count(session) == 0


def test_ac4_create_and_seed_write_nothing(seeded: TestClient, session: Session) -> None:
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
    assert _changes(seeded, r.json()["id"]) == {"items": [], "total": 0}
    assert _changes(seeded, 10) == {"items": [], "total": 0}
    assert (
        seeded.post(
            "/api/products", json={"sku": "NEW-ACT-01", "name": "N", "category_id": 1}
        ).status_code
        == 201
    )
    assert _count(session) == 0  # S1, S8


def test_ac4_failed_commit_rolls_back_entries(
    seeded: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Entries are part of the product transaction: if the commit fails, none remain."""
    real_commit = session.commit

    def boom() -> None:
        raise IntegrityError("stmt", {}, Exception("other violation"))

    monkeypatch.setattr(session, "commit", boom)
    with pytest.raises(IntegrityError):
        service.update_product(session, 5, ProductUpdate(name="Changed"))
    monkeypatch.setattr(session, "commit", real_commit)
    assert _count(session) == 0


def test_ac5_category_entry_is_a_snapshot(seeded: TestClient, session: Session) -> None:
    seeded.patch("/api/products/5", json={"name": NEW_NAME, "category_id": 4})
    r = seeded.patch("/api/categories/4", json={"name": "Storage Systems"})
    assert r.status_code == 200
    body = _changes(seeded)
    cat = next(i for i in body["items"] if i["field"] == "category")
    assert (cat["old_value"], cat["new_value"]) == ("Hardware", "Storage")
    assert body["total"] == 2
    assert seeded.get("/api/products/5").json()["category"]["name"] == "Storage Systems"
    assert [r for r in _rows(session) if r[0] == "category"] == [  # S9
        ("category", "Hardware", "Storage")
    ]
    # a later category change stores the renamed name as the old value
    seeded.patch("/api/products/5", json={"category_id": 2})
    assert _rows(session)[-1] == ("category", "Storage Systems", "Software")


def test_ac6_read_api_shape_and_order(seeded: TestClient, session: Session) -> None:
    assert _changes(seeded) == {"items": [], "total": 0}
    seeded.patch("/api/products/5", json={"name": NEW_NAME, "category_id": 4})
    seeded.post("/api/products/5/deactivate")
    body = _changes(seeded)
    assert body["total"] == 3
    for item in body["items"]:
        assert set(item) == {"id", "field", "old_value", "new_value", "changed_at"}
        assert item["changed_at"].endswith("Z")
    ids = [i["id"] for i in body["items"]]
    assert ids == sorted(ids, reverse=True)  # same-second entries tie-break on id desc
    assert [i["field"] for i in body["items"]] == ["is_active", "category", "name"]


def test_ac6_order_by_changed_at_then_id(seeded: TestClient, session: Session) -> None:
    rows = [
        (1, "2026-11-23 11:02:13", "name"),
        (2, "2026-11-23 12:31:00", "sku"),
        (3, "2026-11-23 11:02:13", "category"),
    ]
    for i, ts, field in rows:
        session.execute(
            text(
                "INSERT INTO product_changes (id, product_id, field, old_value, new_value, "
                "changed_at) VALUES (:i, 5, :f, 'a', 'b', :t)"
            ),
            {"i": i, "f": field, "t": ts},
        )
    session.commit()
    items = _changes(seeded)["items"]
    assert [i["id"] for i in items] == [2, 3, 1]
    assert items[0]["changed_at"] == "2026-11-23T12:31:00Z"


def test_ac6_unknown_product_is_404(seeded: TestClient) -> None:
    r = seeded.get("/api/products/999/changes")
    assert r.status_code == 404
    assert r.json() == {"detail": "Product 999 not found"}


def test_ac6_log_is_read_only(seeded: TestClient, session: Session) -> None:
    seeded.patch("/api/products/5", json={"sku": "SRV-R740-02"})
    assert seeded.post("/api/products/5/changes", json={}).status_code == 405
    assert seeded.patch("/api/products/5/changes", json={}).status_code == 405
    assert seeded.put("/api/products/5/changes", json={}).status_code == 405
    r = seeded.delete("/api/products/5/changes")
    assert r.status_code == 405
    assert r.json() == {"detail": "Method Not Allowed"}
    assert _count(session) == 1  # S11


def test_s10_no_orphans_and_valid_fields(seeded: TestClient, session: Session) -> None:
    seeded.patch("/api/products/5", json={"name": NEW_NAME, "category_id": 4})
    seeded.post("/api/products/5/deactivate")
    seeded.patch("/api/products/999", json={"name": "X"})
    orphans = session.execute(
        text(
            "SELECT COUNT(*) FROM product_changes pc LEFT JOIN products p "
            "ON p.id = pc.product_id WHERE p.id IS NULL"
        )
    ).scalar_one()
    bad = session.execute(
        text(
            "SELECT COUNT(*) FROM product_changes "
            "WHERE field NOT IN ('sku', 'name', 'category', 'is_active')"
        )
    ).scalar_one()
    assert (orphans, bad) == (0, 0)


def test_check_constraint_and_fk_are_enforced(session: Session) -> None:
    seed(session, reset=True)
    insert = text(
        "INSERT INTO product_changes (product_id, field, old_value, new_value, changed_at) "
        "VALUES (:p, :f, 'a', 'b', '2026-11-23 10:00:00')"
    )
    session.execute(text("PRAGMA foreign_keys = ON"))
    with pytest.raises(IntegrityError):
        session.execute(insert, {"p": 5, "f": "price"})
    session.rollback()
    session.execute(text("PRAGMA foreign_keys = ON"))
    with pytest.raises(IntegrityError):
        session.execute(insert, {"p": 999, "f": "sku"})
    session.rollback()


def test_s12_seed_reset_deletes_all_entries(seeded: TestClient, session: Session) -> None:
    seeded.patch("/api/products/5", json={"name": NEW_NAME, "category_id": 4})
    seeded.post("/api/products/5/deactivate")
    assert _count(session) == 3
    seed(session, reset=True)
    assert _count(session) == 0
    assert _changes(seeded) == {"items": [], "total": 0}
