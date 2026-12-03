from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from app.catalog import service
from app.catalog.rules import UNKNOWN_CATEGORY_MESSAGE, duplicate_sku_message
from app.catalog.schemas import (
    CategoryList,
    CategoryRef,
    ErrorResponse,
    ProductCreate,
    ProductList,
    ProductOut,
)
from app.catalog.service import SortField, SortOrder, StatusFilter
from app.db import get_session

router = APIRouter(prefix="/products", tags=["products"])

categories_router = APIRouter(prefix="/categories", tags=["categories"])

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


@categories_router.get("", response_model=CategoryList)
def list_categories(session: SessionDep) -> CategoryList:
    return CategoryList(
        items=[CategoryRef.model_validate(c) for c in service.list_categories(session)]
    )


@router.post(
    "",
    response_model=ProductOut,
    status_code=201,
    responses={
        409: {
            "model": ErrorResponse,
            "description": "SKU already exists (active or inactive product).",
            "content": {
                "application/json": {
                    "example": {
                        "detail": [
                            {
                                "loc": ["body", "sku"],
                                "msg": "SKU SRV-R740-01 already exists",
                                "type": "duplicate",
                            }
                        ]
                    }
                }
            },
        },
        422: {
            "model": ErrorResponse,
            "description": "Validation errors, one item per field (all returned together).",
            "content": {
                "application/json": {
                    "example": {
                        "detail": [
                            {
                                "loc": ["body", "sku"],
                                "msg": "SKU must be 3–20 characters: A–Z, 0–9, hyphens only "
                                "between groups",
                                "type": "value_error",
                            },
                            {
                                "loc": ["body", "name"],
                                "msg": "Name is required",
                                "type": "value_error",
                            },
                        ]
                    }
                }
            },
        },
    },
)
def create_product(payload: ProductCreate, session: SessionDep, response: Response) -> ProductOut:
    try:
        product = service.create_product(session, payload)
    except service.UnknownCategoryError:
        raise HTTPException(
            status_code=422,
            detail=[
                {
                    "loc": ["body", "category_id"],
                    "msg": UNKNOWN_CATEGORY_MESSAGE,
                    "type": "value_error",
                }
            ],
        ) from None
    except service.DuplicateSkuError as exc:
        raise HTTPException(
            status_code=409,
            detail=[
                {
                    "loc": ["body", "sku"],
                    "msg": duplicate_sku_message(exc.sku),
                    "type": "duplicate",
                }
            ],
        ) from None
    response.headers["Location"] = f"/api/products/{product.id}"
    return ProductOut.model_validate(product)
