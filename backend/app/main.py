import logging
import mimetypes
import os
import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from starlette.middleware.gzip import GZipMiddleware
from starlette.responses import Response
from starlette.routing import Match, Route
from starlette.types import Scope

from app.catalog.router import categories_router, currencies_router, price_books_router
from app.catalog.router import router as products_router
from app.db import database_url, get_engine

logger = logging.getLogger(__name__)

ASSET_CACHE = "public, max-age=31536000, immutable"

# Python 3.12 does not know these types, and GZipMiddleware skips fonts by content type.
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("font/woff", ".woff")


_SURROGATES = re.compile("[\ud800-\udfff]")


def _clean(value: object) -> object:
    """JSON-safe copy: lone surrogates (which UTF-8 can not encode) become U+FFFD."""
    if isinstance(value, int) and not isinstance(value, bool):
        return value
    return _SURROGATES.sub("\ufffd", value if isinstance(value, str) else str(value))


async def validation_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    """422 body with only loc, msg and type: no echoed `input`/`ctx`, which may hold values that
    JSON can not carry (NaN, lone surrogates)."""
    assert isinstance(exc, RequestValidationError)
    detail = [
        {"loc": [_clean(p) for p in e["loc"]], "msg": _clean(e["msg"]), "type": _clean(e["type"])}
        for e in exc.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": detail})


def _is_api_path(path: str) -> bool:
    return path == "/api" or path.startswith("/api/")


class ImmutableStaticFiles(StaticFiles):
    """Hashed build assets: cache for a year."""

    async def get_response(self, path: str, scope: Scope) -> Response:
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers["Cache-Control"] = ASSET_CACHE
        return response


class SpaFallbackRoute(Route):
    """Catch-all GET that never matches /api/*, so unknown API routes stay JSON 404 and the
    trailing-slash redirect of the API routes keeps working."""

    def matches(self, scope: Scope) -> tuple[Match, Scope]:
        if scope["type"] == "http" and _is_api_path(scope["path"]):
            return Match.NONE, {}
        return super().matches(scope)


def _health_router() -> APIRouter:
    router = APIRouter()

    @router.get("/health", tags=["health"])
    def health() -> JSONResponse:
        version = os.environ.get("CPQ_VERSION") or "dev"
        db_name = "unknown"  # only if get_engine() itself fails (e.g. bad URL); never a URL part
        try:
            engine = get_engine()
            db_name = engine.dialect.name
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
        except Exception as exc:
            logger.warning("health check failed: %s", type(exc).__name__)
            return JSONResponse(
                status_code=503, content={"status": "error", "db": db_name, "version": version}
            )
        return JSONResponse({"status": "ok", "db": db_name, "version": version})

    return router


def _mount_static(app: FastAPI, static_dir: Path) -> None:
    index_html = (static_dir / "index.html").read_text(encoding="utf-8")
    assets = static_dir / "assets"
    if assets.is_dir():
        app.mount("/assets", ImmutableStaticFiles(directory=assets), name="assets")

    def spa(request: Request) -> HTMLResponse:
        full_path = request.url.path.lstrip("/")
        last = full_path.rsplit("/", 1)[-1]
        if "." in last or full_path == "assets" or full_path.startswith("assets/"):
            raise HTTPException(status_code=404)
        return HTMLResponse(index_html, headers={"Cache-Control": "no-cache"})

    app.router.routes.append(
        SpaFallbackRoute("/{full_path:path}", spa, methods=["GET"], include_in_schema=False)
    )


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    database_url()  # fail fast (CPQ_REQUIRE_DATABASE_URL=1) before serving; opens no connection
    yield


def create_app(static_dir: str | Path | None = None) -> FastAPI:
    """Route order: /api router -> FastAPI docs -> /assets static -> catch-all GET fallback."""
    app = FastAPI(title="CPQ API", lifespan=lifespan)
    app.add_exception_handler(RequestValidationError, validation_error_handler)
    # Cloud Run does not compress, and its free tier is 1 GB of outbound data a month. Starlette
    # leaves fonts and 206 partial responses alone. Level 6: nearly level 9's size for less CPU.
    app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=6)
    api = APIRouter(prefix="/api")
    api.include_router(_health_router())
    api.include_router(products_router)
    api.include_router(categories_router)
    api.include_router(price_books_router)
    api.include_router(currencies_router)
    app.include_router(api)
    if static_dir:
        _mount_static(app, Path(static_dir))
    return app


app = create_app(os.environ.get("CPQ_STATIC_DIR") or None)
