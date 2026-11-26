"""/api/health, JSON 404s and static / SPA serving against a temp dist/."""

import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from app.main import create_app

INDEX = (
    '<!doctype html><html><head><script>localStorage.getItem("cpq.theme")</script></head>'
    '<body><div id="root"></div><script src="/assets/index-abc123.js"></script></body></html>'
)


@pytest.fixture
def dist(tmp_path: Path) -> Path:
    d = tmp_path / "dist"
    (d / "assets").mkdir(parents=True)
    (d / "index.html").write_text(INDEX, encoding="utf-8")
    (d / "assets" / "index-abc123.js").write_text("console.log(1)", encoding="utf-8")
    (d / "assets" / "manrope-latin-400-normal.woff2").write_bytes(b"wOF2")
    return d


@pytest.fixture
def static_client(dist: Path) -> TestClient:
    return TestClient(create_app(dist))


def test_health_sqlite(client: TestClient) -> None:
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "db": "sqlite", "version": "dev"}


def test_health_version_from_env(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CPQ_VERSION", "qa-local")
    assert client.get("/api/health").json()["version"] == "qa-local"


def test_health_503_when_postgres_unreachable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://secretuser:secretpw@127.0.0.1:1/secretdb")
    monkeypatch.setenv("CPQ_VERSION", "qa-local")
    started = time.monotonic()
    r = TestClient(create_app()).get("/api/health")
    assert time.monotonic() - started < 10
    assert r.status_code == 503
    assert r.json() == {"status": "error", "db": "postgresql", "version": "qa-local"}
    for leak in ("127.0.0.1", "secretuser", "secretpw", "secretdb", "5432"):
        assert leak not in r.text


def test_no_static_dir_serves_only_api() -> None:
    c = TestClient(create_app())
    r = c.get("/catalog")
    assert r.status_code == 404
    assert r.json() == {"detail": "Not Found"}
    assert c.get("/docs").status_code == 200
    assert c.get("/openapi.json").json()["info"]["title"] == "CPQ API"


@pytest.mark.parametrize("path", ["/", "/catalog", "/price-books", "/pricing", "/catalog/anything"])
def test_spa_fallback(static_client: TestClient, path: str) -> None:
    r = static_client.get(path)
    assert r.status_code == 200
    assert r.headers["content-type"] == "text/html; charset=utf-8"
    assert r.headers["cache-control"] == "no-cache"
    assert '<div id="root"></div>' in r.text
    assert "cpq.theme" in r.text


def test_asset_served_with_immutable_cache(static_client: TestClient) -> None:
    r = static_client.get("/assets/index-abc123.js")
    assert r.status_code == 200
    assert "javascript" in r.headers["content-type"]
    assert r.headers["cache-control"] == "public, max-age=31536000, immutable"
    font = static_client.get("/assets/manrope-latin-400-normal.woff2")
    assert font.status_code == 200
    assert font.headers["cache-control"] == "public, max-age=31536000, immutable"


@pytest.mark.parametrize("path", ["/assets/missing-abc123.js", "/favicon.ico", "/x/y/app.css"])
def test_missing_file_with_extension_is_404(static_client: TestClient, path: str) -> None:
    r = static_client.get(path)
    assert r.status_code == 404
    assert 'id="root"' not in r.text


@pytest.mark.parametrize("path", ["/api/does-not-exist", "/api/product", "/api", "/api/"])
def test_unknown_api_is_json_404_even_for_html(static_client: TestClient, path: str) -> None:
    r = static_client.get(path, headers={"Accept": "text/html"})
    assert r.status_code == 404
    assert r.headers["content-type"] == "application/json"
    assert r.json() == {"detail": "Not Found"}


def test_api_and_docs_still_work_with_static(static_client: TestClient, db_url: str) -> None:
    assert static_client.get("/api/products").status_code == 200
    assert static_client.get("/api/health").json()["db"] == "sqlite"
    assert static_client.get("/docs").status_code == 200
    assert static_client.get("/openapi.json").json()["info"]["title"] == "CPQ API"


def test_trailing_slash_redirects_instead_of_spa(static_client: TestClient) -> None:
    # X-Forwarded-Proto handling is uvicorn's (--proxy-headers); checked in the container (A12).
    r = static_client.get("/api/products/", follow_redirects=False)
    assert r.status_code == 307
    assert r.headers["location"].endswith("/api/products")


def test_x_forwarded_proto_gives_https_redirect() -> None:
    proxied = TestClient(ProxyHeadersMiddleware(create_app(), trusted_hosts="*"))
    r = proxied.get(
        "/api/products/", headers={"X-Forwarded-Proto": "https"}, follow_redirects=False
    )
    assert r.status_code == 307
    assert r.headers["location"] == "https://testserver/api/products"
    plain = proxied.get("/api/products/", follow_redirects=False)
    assert plain.headers["location"] == "http://testserver/api/products"
