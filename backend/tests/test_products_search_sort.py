"""Slice 003: search, sort and status filter on GET /api/products (QA rows A1-A20, S6)."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.catalog.models import Product
from app.seed import seed

EMPTY = {"items": [], "total": 0}
HARDWARE = ["SRV-EDGE-02", "SRV-R740-01"]
SOFTWARE = ["LIC-VPN-100", "SW-ERP-ENT"]
ACTIVE_BY_SKU = [
    "CAB-CAT6A-50",
    "LIC-VPN-100",
    "NET-SW48-POE",
    "SRV-R740-01",
    "STO-NAS-24T",
    "SUP-PRM-1Y",
    "SVC-INST-DAY",
    "SW-ERP-ENT",
]


@pytest.fixture(autouse=True)
def seeded(session: Session) -> None:
    seed(session, reset=True)


def skus(client: TestClient, **params: str) -> list[str]:
    r = client.get("/api/products", params=params)
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == len(body["items"])
    return [p["sku"] for p in body["items"]]


@pytest.mark.parametrize(
    ("q", "expected"),
    [
        ("lic", SOFTWARE),  # A1
        ("HARD", HARDWARE),  # A2
        ("  srv  ", HARDWARE),  # A3
        ("server", ["SRV-R740-01"]),  # A4
        ("%", []),  # A5
        ("_", []),  # A6
        ("\\", []),
        ("xyz", []),  # A7
        ("", None),
        ("   ", None),
    ],
)
def test_search(client: TestClient, q: str, expected: list[str] | None) -> None:
    got = skus(client, q=q)
    if expected is None:
        assert len(got) == 10
    else:
        assert got == expected


def test_no_results_shape(client: TestClient) -> None:
    for q in ("xyz", "%", "_"):
        assert client.get("/api/products", params={"q": q}).json() == EMPTY


def test_sort_sku_desc(client: TestClient) -> None:  # A8
    assert skus(client, sort="sku", order="desc") == [
        "UPS-3KVA-RM",
        "SW-ERP-ENT",
        "SVC-INST-DAY",
        "SUP-PRM-1Y",
        "STO-NAS-24T",
        "SRV-R740-01",
        "SRV-EDGE-02",
        "NET-SW48-POE",
        "LIC-VPN-100",
        "CAB-CAT6A-50",
    ]


A9 = [
    "NET-SW48-POE",
    "CAB-CAT6A-50",
    "SRV-EDGE-02",
    "SW-ERP-ENT",
    "STO-NAS-24T",
    "SVC-INST-DAY",
    "SUP-PRM-1Y",
    "SRV-R740-01",
    "UPS-3KVA-RM",
    "LIC-VPN-100",
]


def test_sort_name_asc(client: TestClient) -> None:  # A9
    assert skus(client, sort="name", order="asc") == A9


def test_sort_name_desc(client: TestClient) -> None:
    assert skus(client, sort="name", order="desc") == A9[::-1]


def test_sort_category_asc(client: TestClient) -> None:  # A10
    assert skus(client, sort="category", order="asc") == [
        "CAB-CAT6A-50",
        "SRV-EDGE-02",
        "SRV-R740-01",
        "NET-SW48-POE",
        "UPS-3KVA-RM",
        "SUP-PRM-1Y",
        "SVC-INST-DAY",
        "LIC-VPN-100",
        "SW-ERP-ENT",
        "STO-NAS-24T",
    ]


def test_sort_category_desc(client: TestClient) -> None:  # A11
    got = skus(client, sort="category", order="desc")
    assert got[0] == "STO-NAS-24T"
    assert got[-1] == "CAB-CAT6A-50"
    assert got.index("LIC-VPN-100") < got.index("SW-ERP-ENT")
    assert got.index("SRV-EDGE-02") < got.index("SRV-R740-01")


def test_sort_status_asc(client: TestClient) -> None:  # A12
    assert skus(client, sort="status", order="asc") == [
        *ACTIVE_BY_SKU,
        "SRV-EDGE-02",
        "UPS-3KVA-RM",
    ]


def test_sort_status_desc_keeps_sku_ascending_tiebreak(client: TestClient) -> None:
    assert skus(client, sort="status", order="desc") == [
        "SRV-EDGE-02",
        "UPS-3KVA-RM",
        *ACTIVE_BY_SKU,
    ]


def test_status_inactive(client: TestClient) -> None:  # A13
    r = client.get("/api/products", params={"status": "inactive"}).json()
    assert r["total"] == 2
    assert [p["sku"] for p in r["items"]] == ["SRV-EDGE-02", "UPS-3KVA-RM"]
    assert all(p["is_active"] is False for p in r["items"])


def test_status_active(client: TestClient) -> None:  # A14
    r = client.get("/api/products", params={"status": "active"}).json()
    assert r["total"] == 8
    assert all(p["is_active"] is True for p in r["items"])


def test_status_all_explicit(client: TestClient) -> None:
    assert len(skus(client, status="all")) == 10


def test_search_with_status(client: TestClient) -> None:
    assert skus(client, q="soft", status="active") == SOFTWARE  # A15
    r = client.get("/api/products", params={"q": "lic", "status": "inactive"})  # A16
    assert r.json() == EMPTY


def test_search_and_sort_combined(client: TestClient) -> None:
    assert skus(client, q="lic", sort="name", order="desc") == ["LIC-VPN-100", "SW-ERP-ENT"]


@pytest.mark.parametrize(
    ("param", "value"),
    [("sort", "price"), ("order", "up"), ("status", "deleted")],  # A17-A19
)
def test_invalid_enum_422(client: TestClient, param: str, value: str) -> None:
    r = client.get("/api/products", params={param: value})
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == ["query", param]


def test_q_length_limit(client: TestClient) -> None:  # A20
    r = client.get("/api/products", params={"q": "a" * 101})
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == ["query", "q"]
    assert client.get("/api/products", params={"q": "a" * 100}).json() == EMPTY


def test_q_length_checked_on_raw_value(client: TestClient) -> None:
    r = client.get("/api/products", params={"q": " " * 101})
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == ["query", "q"]


def test_literal_wildcards_match_data(client: TestClient, session: Session) -> None:
    seed(session, reset=True)
    product = session.scalars(select(Product).where(Product.sku == "CAB-CAT6A-50")).one()
    product.name = "100%_Pure\\Cable"
    session.commit()
    assert skus(client, q="%") == ["CAB-CAT6A-50"]
    assert skus(client, q="_") == ["CAB-CAT6A-50"]
    assert skus(client, q="\\") == ["CAB-CAT6A-50"]
    assert skus(client, q="0%_p") == ["CAB-CAT6A-50"]
    assert skus(client, q="%_") == ["CAB-CAT6A-50"]
    assert skus(client, q="u_e") == []  # would match "ure" if _ were a wildcard


def test_search_and_sort_do_not_write(client: TestClient, session: Session) -> None:  # S6
    before = session.execute(select(func.count(), func.max(Product.updated_at))).one()
    for params in (
        {"q": "lic"},
        {"sort": "name", "order": "desc"},
        {"status": "inactive", "sort": "status"},
        {"q": "%"},
    ):
        assert client.get("/api/products", params=params).status_code == 200
    session.expire_all()
    after = session.execute(select(func.count(), func.max(Product.updated_at))).one()
    assert tuple(before) == tuple(after)
    assert after[0] == 10
    assert not session.new
    assert not session.dirty
