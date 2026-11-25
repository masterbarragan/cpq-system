import re

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.seed import seed

SKU_ORDER = [
    "CAB-CAT6A-50",
    "LIC-VPN-100",
    "NET-SW48-POE",
    "SRV-EDGE-02",
    "SRV-R740-01",
    "STO-NAS-24T",
    "SUP-PRM-1Y",
    "SVC-INST-DAY",
    "SW-ERP-ENT",
    "UPS-3KVA-RM",
]
ITEM_KEYS = {
    "id",
    "sku",
    "name",
    "category",
    "is_active",
    "created_at",
    "updated_at",
    "deactivated_at",
}
Z_TS = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")


def test_health(client: TestClient) -> None:
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_list_products_seeded(client: TestClient, session: Session) -> None:
    seed(session, reset=True)
    r = client.get("/api/products")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 10
    assert [p["sku"] for p in body["items"]] == SKU_ORDER
    for p in body["items"]:
        assert set(p) == ITEM_KEYS
        assert set(p["category"]) == {"id", "name"}


def test_inactive_product_a3(client: TestClient, session: Session) -> None:
    seed(session, reset=True)
    items = client.get("/api/products").json()["items"]
    item = items[3]
    assert item["id"] == 4
    assert item["sku"] == "SRV-EDGE-02"
    assert item["category"] == {"id": 1, "name": "Hardware"}
    assert item["is_active"] is False
    assert Z_TS.match(item["deactivated_at"])
    assert [p["sku"] for p in items if not p["is_active"]] == ["SRV-EDGE-02", "UPS-3KVA-RM"]


def test_active_product_a4(client: TestClient, session: Session) -> None:
    seed(session, reset=True)
    item = client.get("/api/products").json()["items"][4]
    assert item["id"] == 5
    assert item["name"] == "Rack Server R740, 2x Xeon Silver, 128 GB"
    assert item["category"] == {"id": 1, "name": "Hardware"}
    assert item["is_active"] is True
    assert item["deactivated_at"] is None
    assert Z_TS.match(item["created_at"])
    assert Z_TS.match(item["updated_at"])


def test_unknown_route_404(client: TestClient) -> None:
    r = client.get("/api/product")
    assert r.status_code == 404
    assert r.json() == {"detail": "Not Found"}


def test_empty_catalog(client: TestClient, session: Session) -> None:
    seed(session, reset=True, empty=True)
    r = client.get("/api/products")
    assert r.status_code == 200
    assert r.json() == {"items": [], "total": 0}


def test_unknown_query_params_ignored(client: TestClient, session: Session) -> None:
    seed(session, reset=True)
    r = client.get("/api/products", params={"q": "zzz", "sort": "name"})
    assert r.status_code == 200
    assert r.json()["total"] == 10


def test_empty_table_without_seed(client: TestClient) -> None:
    assert client.get("/api/products").json() == {"items": [], "total": 0}
