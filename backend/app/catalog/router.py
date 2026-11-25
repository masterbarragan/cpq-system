from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.catalog import service
from app.catalog.schemas import ProductList, ProductOut
from app.db import get_session

router = APIRouter(prefix="/products", tags=["products"])

SessionDep = Annotated[Session, Depends(get_session)]


@router.get("", response_model=ProductList)
def list_products(session: SessionDep) -> ProductList:
    items, total = service.list_products(session)
    return ProductList(items=[ProductOut.model_validate(p) for p in items], total=total)
