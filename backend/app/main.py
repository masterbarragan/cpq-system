import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from starlette.responses import Response
from starlette.routing import Match, Route
from starlette.types import Scope

from app.catalog.router import router as products_router
from app.db import database_url, get_engine

logger = logging.getLogger(__name__)

ASSET_CACHE = "public, max-age=31536000, immutable"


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
    api = APIRouter(prefix="/api")
    api.include_router(_health_router())
    api.include_router(products_router)
    app.include_router(api)
    if static_dir:
        _mount_static(app, Path(static_dir))
    return app


app = create_app(os.environ.get("CPQ_STATIC_DIR") or None)
