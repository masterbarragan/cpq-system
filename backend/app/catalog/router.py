from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from app.catalog import service
from app.catalog.rules import (
    INACTIVE_CATEGORY_MESSAGE,
    UNKNOWN_CATEGORY_MESSAGE,
    category_not_found_message,
    category_state_message,
    duplicate_category_message,
    duplicate_sku_message,
    product_not_found_message,
    product_state_message,
)
from app.catalog.schemas import (
    CategoryCreate,
    CategoryList,
    CategoryOut,
    CategoryUpdate,
    ErrorResponse,
    MessageResponse,
    ProductChangeList,
    ProductChangeOut,
    ProductCreate,
    ProductList,
    ProductOut,
    ProductUpdate,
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


@router.get(
    "/{product_id}",
    response_model=ProductOut,
    responses={
        404: {
            "model": MessageResponse,
            "description": "No product with this id.",
            "content": {"application/json": {"example": {"detail": "Product 999 not found"}}},
        }
    },
)
def get_product(product_id: int, session: SessionDep) -> ProductOut:
    try:
        return ProductOut.model_validate(service.get_product(session, product_id))
    except service.ProductNotFoundError:
        raise HTTPException(status_code=404, detail=product_not_found_message(product_id)) from None


@router.get(
    "/{product_id}/changes",
    response_model=ProductChangeList,
    responses={
        404: {
            "model": MessageResponse,
            "description": "No product with this id.",
            "content": {"application/json": {"example": {"detail": "Product 999 not found"}}},
        }
    },
)
def list_product_changes(product_id: int, session: SessionDep) -> ProductChangeList:
    """Read-only change log (sku, name, category, is_active), newest first."""
    try:
        items = service.list_product_changes(session, product_id)
    except service.ProductNotFoundError:
        raise HTTPException(status_code=404, detail=product_not_found_message(product_id)) from None
    return ProductChangeList(
        items=[ProductChangeOut.model_validate(c) for c in items], total=len(items)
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
            "description": "Validation errors, one item per field (all returned together). "
            'An unknown category_id gives "Unknown category"; an inactive one gives '
            '"Category is inactive".',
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
    except service.InactiveCategoryError:
        raise HTTPException(
            status_code=422,
            detail=[
                {
                    "loc": ["body", "category_id"],
                    "msg": INACTIVE_CATEGORY_MESSAGE,
                    "type": "value_error",
                }
            ],
        ) from None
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


@router.patch(
    "/{product_id}",
    response_model=ProductOut,
    responses={
        404: {
            "model": MessageResponse,
            "description": "No product with this id.",
            "content": {"application/json": {"example": {"detail": "Product 999 not found"}}},
        },
        409: {
            "model": ErrorResponse,
            "description": "SKU belongs to another product (active or inactive).",
            "content": {
                "application/json": {
                    "example": {
                        "detail": [
                            {
                                "loc": ["body", "sku"],
                                "msg": "SKU UPS-3KVA-RM already exists",
                                "type": "duplicate",
                            }
                        ]
                    }
                }
            },
        },
        422: {
            "model": ErrorResponse,
            "description": "Validation errors (same rules as create), empty body, unknown "
            'fields, "Unknown category", or "Category is inactive" (unless it is the '
            "product's current category).",
        },
    },
)
def update_product(product_id: int, payload: ProductUpdate, session: SessionDep) -> ProductOut:
    """Partial update of sku, name and category. A PATCH that changes nothing is a no-op
    (200, nothing written). Last save wins."""

    def error(status: int, field: str, msg: str, kind: str) -> HTTPException:
        return HTTPException(
            status_code=status, detail=[{"loc": ["body", field], "msg": msg, "type": kind}]
        )

    try:
        return ProductOut.model_validate(service.update_product(session, product_id, payload))
    except service.ProductNotFoundError:
        raise HTTPException(status_code=404, detail=product_not_found_message(product_id)) from None
    except service.UnknownCategoryError:
        raise error(422, "category_id", UNKNOWN_CATEGORY_MESSAGE, "value_error") from None
    except service.InactiveCategoryError:
        raise error(422, "category_id", INACTIVE_CATEGORY_MESSAGE, "value_error") from None
    except service.DuplicateSkuError as exc:
        raise error(409, "sku", duplicate_sku_message(exc.sku), "duplicate") from None


def _set_product_active(session: Session, product_id: int, active: bool) -> ProductOut:
    try:
        return ProductOut.model_validate(service.set_product_active(session, product_id, active))
    except service.ProductNotFoundError:
        raise HTTPException(status_code=404, detail=product_not_found_message(product_id)) from None
    except service.ProductStateError as exc:
        raise HTTPException(
            status_code=409, detail=product_state_message(exc.sku, exc.state)
        ) from None


def _product_wrong_state(example: str) -> dict:
    return {
        "model": MessageResponse,
        "description": "The product is already in the requested state; nothing is written.",
        "content": {"application/json": {"example": {"detail": example}}},
    }


_PRODUCT_NOT_FOUND = {
    "model": MessageResponse,
    "description": "No product with this id.",
    "content": {"application/json": {"example": {"detail": "Product 999 not found"}}},
}


@router.post(
    "/{product_id}/deactivate",
    response_model=ProductOut,
    responses={
        404: _PRODUCT_NOT_FOUND,
        409: _product_wrong_state("Product SRV-EDGE-02 is already inactive"),
    },
)
def deactivate_product(product_id: int, session: SessionDep) -> ProductOut:
    """Soft delete: the row stays; there is no hard delete."""
    return _set_product_active(session, product_id, False)


@router.post(
    "/{product_id}/reactivate",
    response_model=ProductOut,
    responses={
        404: _PRODUCT_NOT_FOUND,
        409: _product_wrong_state("Product CAB-CAT6A-50 is already active"),
    },
)
def reactivate_product(product_id: int, session: SessionDep) -> ProductOut:
    return _set_product_active(session, product_id, True)


def _category_out(row: service.CategoryRow) -> CategoryOut:
    category, product_count = row
    return CategoryOut(
        id=category.id,
        name=category.name,
        is_active=category.is_active,
        product_count=product_count,
        created_at=category.created_at,
        updated_at=category.updated_at,
        deactivated_at=category.deactivated_at,
    )


def _not_found(category_id: int) -> HTTPException:
    return HTTPException(status_code=404, detail=category_not_found_message(category_id))


def _duplicate(exc: service.DuplicateCategoryNameError) -> HTTPException:
    return HTTPException(
        status_code=409,
        detail=[
            {
                "loc": ["body", "name"],
                "msg": duplicate_category_message(exc.name),
                "type": "duplicate",
            }
        ],
    )


_EXAMPLE_CATEGORY = {
    "id": 8,
    "name": "Cabling",
    "is_active": True,
    "product_count": 0,
    "created_at": "2026-11-23T10:00:00Z",
    "updated_at": "2026-11-23T10:00:00Z",
    "deactivated_at": None,
}

_NOT_FOUND = {
    "model": MessageResponse,
    "description": "No category with this id.",
    "content": {"application/json": {"example": {"detail": "Category 99 not found"}}},
}

_DUPLICATE_NAME = {
    "model": ErrorResponse,
    "description": "Another category (active or inactive) has this name, ignoring case. "
    "The message quotes the stored name.",
    "content": {
        "application/json": {
            "example": {
                "detail": [
                    {
                        "loc": ["body", "name"],
                        "msg": "Category Hardware already exists",
                        "type": "duplicate",
                    }
                ]
            }
        }
    },
}

_INVALID_NAME = {
    "model": ErrorResponse,
    "description": 'Invalid name: "Name is required", "Name contains invalid characters" '
    'or "At most 60 characters".',
    "content": {
        "application/json": {
            "example": {
                "detail": [
                    {"loc": ["body", "name"], "msg": "Name is required", "type": "value_error"}
                ]
            }
        }
    },
}


def _wrong_state(example: str) -> dict:
    return {
        "model": MessageResponse,
        "description": "The category is already in the requested state; nothing is written.",
        "content": {"application/json": {"example": {"detail": example}}},
    }


@categories_router.get(
    "",
    response_model=CategoryList,
    responses={
        200: {
            "content": {"application/json": {"example": {"items": [_EXAMPLE_CATEGORY], "total": 1}}}
        }
    },
)
def list_categories(
    session: SessionDep,
    status: Annotated[
        StatusFilter, Query(description="Filter by state; default all.")
    ] = StatusFilter.all,
) -> CategoryList:
    rows = service.list_categories(session, status)
    return CategoryList(items=[_category_out(r) for r in rows], total=len(rows))


@categories_router.get(
    "/{category_id}",
    response_model=CategoryOut,
    responses={404: _NOT_FOUND},
)
def get_category(category_id: int, session: SessionDep) -> CategoryOut:
    try:
        return _category_out(service.get_category(session, category_id))
    except service.CategoryNotFoundError:
        raise _not_found(category_id) from None


@categories_router.post(
    "",
    response_model=CategoryOut,
    status_code=201,
    responses={
        201: {"content": {"application/json": {"example": _EXAMPLE_CATEGORY}}},
        409: _DUPLICATE_NAME,
        422: _INVALID_NAME,
    },
)
def create_category(
    payload: CategoryCreate, session: SessionDep, response: Response
) -> CategoryOut:
    try:
        row = service.create_category(session, payload)
    except service.DuplicateCategoryNameError as exc:
        raise _duplicate(exc) from None
    response.headers["Location"] = f"/api/categories/{row[0].id}"
    return _category_out(row)


@categories_router.patch(
    "/{category_id}",
    response_model=CategoryOut,
    responses={404: _NOT_FOUND, 409: _DUPLICATE_NAME, 422: _INVALID_NAME},
)
def rename_category(category_id: int, payload: CategoryUpdate, session: SessionDep) -> CategoryOut:
    """Rename. The exact current name is a no-op (200, nothing written); the same name in another
    case is allowed."""
    try:
        return _category_out(service.rename_category(session, category_id, payload))
    except service.CategoryNotFoundError:
        raise _not_found(category_id) from None
    except service.DuplicateCategoryNameError as exc:
        raise _duplicate(exc) from None


def _set_active(session: Session, category_id: int, active: bool) -> CategoryOut:
    try:
        return _category_out(service.set_category_active(session, category_id, active))
    except service.CategoryNotFoundError:
        raise _not_found(category_id) from None
    except service.CategoryStateError as exc:
        raise HTTPException(
            status_code=409, detail=category_state_message(exc.name, exc.state)
        ) from None


@categories_router.post(
    "/{category_id}/deactivate",
    response_model=CategoryOut,
    responses={
        404: _NOT_FOUND,
        409: _wrong_state("Category Accessories is already inactive"),
    },
)
def deactivate_category(category_id: int, session: SessionDep) -> CategoryOut:
    """Soft delete: products keep the category, new products can not use it."""
    return _set_active(session, category_id, False)


@categories_router.post(
    "/{category_id}/reactivate",
    response_model=CategoryOut,
    responses={
        404: _NOT_FOUND,
        409: _wrong_state("Category Compute Hardware is already active"),
    },
)
def reactivate_category(category_id: int, session: SessionDep) -> CategoryOut:
    return _set_active(session, category_id, True)
