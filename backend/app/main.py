from fastapi import APIRouter, FastAPI

from app.catalog.router import router as products_router

app = FastAPI(title="CPQ API")

api = APIRouter(prefix="/api")


@api.get("/health", tags=["health"])
def health() -> dict[str, str]:
    return {"status": "ok"}


api.include_router(products_router)
app.include_router(api)
