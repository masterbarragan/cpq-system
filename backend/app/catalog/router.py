from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.catalog import service
from app.catalog.schemas import ProductList, ProductOut
from app.catalog.service import SortField, SortOrder, StatusFilter
from app.db import get_session

router = APIRouter(prefix="/products", tags=["products"])

SessionDep = Annotated[Session, Depends(get_session)]


@router.get("", response_model=ProductList)
def list_products(
    session: SessionDep,
    q: Annotated[
        str | None,
        Query(
            max_length=100,
            description="Case-insensitive substring of SKU, name or category name (trimmed).",
        ),
    ] = None,
    sort: SortField = SortField.sku,
    order: SortOrder = SortOrder.asc,
    status: StatusFilter = StatusFilter.all,
) -> ProductList:
    items, total = service.list_products(session, q=q, sort=sort, order=order, status=status)
    return ProductList(items=[ProductOut.model_validate(p) for p in items], total=total)
