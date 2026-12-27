from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.catalog import service
from app.catalog.models import PriceBook
from app.catalog.rules import (
    DATE_ORDER_FROM_MESSAGE,
    DATE_ORDER_MESSAGE,
    INACTIVE_CATEGORY_MESSAGE,
    UNKNOWN_CATEGORY_MESSAGE,
    category_not_found_message,
    category_state_message,
    duplicate_category_message,
    duplicate_price_book_message,
    duplicate_price_message,
    duplicate_sku_message,
    inactive_product_message,
    price_book_not_found_message,
    price_book_state_message,
    price_book_validity,
    price_not_found_message,
    price_state_message,
    product_not_found_message,
    product_state_message,
)
from app.catalog.schemas import (
    CategoryCreate,
    CategoryList,
    CategoryOut,
    CategoryUpdate,
    CurrencyList,
    CurrencyOut,
    ErrorResponse,
    MessageResponse,
    PriceBookCreate,
    PriceBookList,
    PriceBookOut,
    PriceBookUpdateBody,
    PriceCreateBody,
    PriceList,
    PriceOut,
    PriceUpdate,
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

price_books_router = APIRouter(prefix="/price-books", tags=["price books"])

currencies_router = APIRouter(prefix="/currencies", tags=["currencies"])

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


def _price_book_out(book: PriceBook, price_count: int, today: date) -> PriceBookOut:
    return PriceBookOut(
        id=book.id,
        name=book.name,
        valid_from=book.valid_from,
        valid_to=book.valid_to,
        validity=price_book_validity(book.valid_from, book.valid_to, today),
        is_active=book.is_active,
        created_at=book.created_at,
        updated_at=book.updated_at,
        deactivated_at=book.deactivated_at,
        price_count=price_count,
    )


_EXAMPLE_PRICE_BOOK = {
    "id": 2,
    "name": "List 2025",
    "valid_from": "2025-01-01",
    "valid_to": "2025-12-31",
    "validity": "expired",
    "is_active": True,
    "created_at": "2026-12-17T09:00:00Z",
    "updated_at": "2026-12-17T09:00:00Z",
    "deactivated_at": None,
    "price_count": 2,
}


@price_books_router.get(
    "",
    response_model=PriceBookList,
    responses={
        200: {
            "content": {
                "application/json": {"example": {"items": [_EXAMPLE_PRICE_BOOK], "total": 1}}
            }
        }
    },
)
def list_price_books(session: SessionDep) -> PriceBookList:
    """Every price book, active and inactive, by name ignoring case."""
    today = service.utc_today()  # once, so all items are judged against the same day
    items = [_price_book_out(b, n, today) for b, n in service.list_price_books(session)]
    return PriceBookList(items=items, total=len(items))


_PRICE_BOOK_NOT_FOUND = {
    "model": MessageResponse,
    "description": "No price book with this id.",
    "content": {"application/json": {"example": {"detail": "Price book 99 not found"}}},
}


def _price_book_not_found(price_book_id: int) -> HTTPException:
    return HTTPException(status_code=404, detail=price_book_not_found_message(price_book_id))


@price_books_router.get(
    "/{id}",
    response_model=PriceBookOut,
    responses={
        200: {"content": {"application/json": {"example": _EXAMPLE_PRICE_BOOK}}},
        404: _PRICE_BOOK_NOT_FOUND,
    },
)
def get_price_book(
    price_book_id: Annotated[int, Path(alias="id")], session: SessionDep
) -> PriceBookOut:
    try:
        book, price_count = service.get_price_book(session, price_book_id)
    except service.PriceBookNotFoundError:
        raise _price_book_not_found(price_book_id) from None
    return _price_book_out(book, price_count, service.utc_today())


_EXAMPLE_PRICE = {
    "id": 6,
    "price_book_id": 1,
    "product": {
        "id": 6,
        "sku": "STO-NAS-24T",
        "name": "NAS Appliance 24 TB, 4-bay",
        "is_active": True,
    },
    "currency": "EUR",
    "list_price": "3150.4950",
    "is_active": True,
    "created_at": "2026-12-17T09:00:00Z",
    "updated_at": "2026-12-17T09:00:00Z",
    "deactivated_at": None,
}


@price_books_router.get(
    "/{id}/prices",
    response_model=PriceList,
    responses={
        200: {
            "content": {"application/json": {"example": {"items": [_EXAMPLE_PRICE], "total": 1}}}
        },
        404: _PRICE_BOOK_NOT_FOUND,
    },
)
def list_prices(price_book_id: Annotated[int, Path(alias="id")], session: SessionDep) -> PriceList:
    """Every price of the book, active and inactive, by product SKU, then currency."""
    try:
        prices = service.list_prices(session, price_book_id)
    except service.PriceBookNotFoundError:
        raise _price_book_not_found(price_book_id) from None
    items = [PriceOut.model_validate(p) for p in prices]
    return PriceList(items=items, total=len(items))


@currencies_router.get(
    "",
    response_model=CurrencyList,
    responses={
        200: {
            "content": {
                "application/json": {
                    "example": {
                        "items": [{"code": "EUR", "name": "Euro", "minor_units": 2}],
                        "total": 1,
                    }
                }
            }
        }
    },
)
def list_currencies(session: SessionDep) -> CurrencyList:
    """The supported currencies, by code."""
    items = [CurrencyOut.model_validate(c) for c in service.list_currencies(session)]
    return CurrencyList(items=items, total=len(items))


_EXAMPLE_NEW_PRICE_BOOK = {
    "id": 7,
    "name": "Partner 2027",
    "valid_from": "2027-01-01",
    "valid_to": "2027-12-31",
    "validity": "upcoming",
    "is_active": True,
    "created_at": "2026-12-17T10:00:00Z",
    "updated_at": "2026-12-17T10:00:00Z",
    "deactivated_at": None,
    "price_count": 0,
}


@price_books_router.post(
    "",
    response_model=PriceBookOut,
    status_code=201,
    responses={
        201: {"content": {"application/json": {"example": _EXAMPLE_NEW_PRICE_BOOK}}},
        409: {
            "model": ErrorResponse,
            "description": "Another price book (active or inactive) has this name, ignoring "
            "case. The message quotes the stored name.",
            "content": {
                "application/json": {
                    "example": {
                        "detail": [
                            {
                                "loc": ["body", "name"],
                                "msg": "Price book Standard already exists",
                                "type": "duplicate",
                            }
                        ]
                    }
                }
            },
        },
        422: {
            "model": ErrorResponse,
            "description": "Validation errors, one item per field (all returned together): "
            '"Name is required", "Name contains invalid characters", "At most 60 characters", '
            '"Valid from is required", "Enter a date as YYYY-MM-DD", "Valid to must be on or '
            'after valid from", or an unknown field.',
            "content": {
                "application/json": {
                    "example": {
                        "detail": [
                            {
                                "loc": ["body", "name"],
                                "msg": "Name is required",
                                "type": "value_error",
                            },
                            {
                                "loc": ["body", "valid_from"],
                                "msg": "Valid from is required",
                                "type": "value_error",
                            },
                        ]
                    }
                }
            },
        },
    },
)
def create_price_book(
    payload: PriceBookCreate, session: SessionDep, response: Response
) -> PriceBookOut:
    """Create an empty, active price book."""
    try:
        book = service.create_price_book(session, payload)
    except service.DuplicatePriceBookNameError as exc:
        raise HTTPException(
            status_code=409,
            detail=[
                {
                    "loc": ["body", "name"],
                    "msg": duplicate_price_book_message(exc.name),
                    "type": "duplicate",
                }
            ],
        ) from None
    response.headers["Location"] = f"/api/price-books/{book.id}"
    return _price_book_out(book, 0, service.utc_today())  # a new book has no prices


_EXAMPLE_NEW_PRICE = {
    "id": 21,
    "price_book_id": 1,
    "product": {
        "id": 5,
        "sku": "SRV-R740-01",
        "name": "Rack Server R740, 2x Xeon Silver, 128 GB",
        "is_active": True,
    },
    "currency": "GBP",
    "list_price": "1050.5000",
    "is_active": True,
    "created_at": "2026-12-17T10:00:00Z",
    "updated_at": "2026-12-17T10:00:00Z",
    "deactivated_at": None,
}


@price_books_router.post(
    "/{book_id}/prices",
    response_model=PriceOut,
    status_code=201,
    responses={
        201: {"content": {"application/json": {"example": _EXAMPLE_NEW_PRICE}}},
        404: _PRICE_BOOK_NOT_FOUND,
        409: {
            "model": ErrorResponse,
            "description": "The book already has a price, active or inactive, for this product "
            "and currency.",
            "content": {
                "application/json": {
                    "example": {
                        "detail": [
                            {
                                "loc": ["body", "product_id"],
                                "msg": duplicate_price_message("SRV-R740-01", "USD", True),
                                "type": "duplicate",
                            }
                        ]
                    }
                }
            },
        },
        422: {
            "model": ErrorResponse,
            "description": "Validation errors, one item per field (all returned together): "
            '"Unknown product", "Product is inactive", "Unsupported currency", "Price is '
            'required", "Price must be a string, e.g. \\"1249.99\\"", "Price cannot be '
            'negative", "Enter a number, e.g. 1249.99", "At most 4 decimal places", "At most 14 '
            'digits before the decimal point", a missing field or an unknown field.',
            "content": {
                "application/json": {
                    "example": {
                        "detail": [
                            {
                                "loc": ["body", "list_price"],
                                "msg": "At most 4 decimal places",
                                "type": "value_error",
                            }
                        ]
                    }
                }
            },
        },
    },
)
def create_price(
    price_book_id: Annotated[int, Path(alias="book_id")],
    payload: PriceCreateBody,
    session: SessionDep,
    response: Response,
) -> PriceOut:
    """Add a product's list price in one currency to a price book. The body is checked first,
    then the book, then whether the price already exists."""
    try:
        data = service.validate_price_create(session, payload)
    except ValidationError as exc:
        raise RequestValidationError(
            [{**error, "loc": ("body", *error["loc"])} for error in exc.errors()]
        ) from None
    try:
        price = service.create_price(session, price_book_id, data)
    except service.PriceBookNotFoundError:
        raise _price_book_not_found(price_book_id) from None
    except service.DuplicatePriceError as exc:
        raise HTTPException(
            status_code=409,
            detail=[
                {
                    "loc": ["body", "product_id"],
                    "msg": duplicate_price_message(exc.sku, exc.currency, exc.is_active),
                    "type": "duplicate",
                }
            ],
        ) from None
    response.headers["Location"] = f"/api/price-books/{price_book_id}/prices/{price.id}"
    return PriceOut.model_validate(price)


_PRICE_NOT_FOUND = {
    "model": MessageResponse,
    "description": "No such price book, or no price with this id in it.",
    "content": {"application/json": {"example": {"detail": "Price 99 not found in price book 1"}}},
}


def _price_not_found(price_id: int, price_book_id: int) -> HTTPException:
    return HTTPException(status_code=404, detail=price_not_found_message(price_id, price_book_id))


@price_books_router.get(
    "/{book_id}/prices/{price_id}",
    response_model=PriceOut,
    responses={
        200: {"content": {"application/json": {"example": _EXAMPLE_NEW_PRICE}}},
        404: _PRICE_NOT_FOUND,
    },
)
def get_price(
    price_book_id: Annotated[int, Path(alias="book_id")], price_id: int, session: SessionDep
) -> PriceOut:
    try:
        return PriceOut.model_validate(service.get_price(session, price_book_id, price_id))
    except service.PriceBookNotFoundError:
        raise _price_book_not_found(price_book_id) from None
    except service.PriceNotFoundError:
        raise _price_not_found(price_id, price_book_id) from None


_EXAMPLE_EDITED_PRICE_BOOK = {
    "id": 6,
    "name": "Distributor 2026",
    "valid_from": "2026-01-01",
    "valid_to": "2029-12-31",
    "validity": "current",
    "is_active": True,
    "created_at": "2026-12-17T09:00:00Z",
    "updated_at": "2026-12-17T11:00:00Z",
    "deactivated_at": None,
    "price_count": 0,
}


@price_books_router.patch(
    "/{id}",
    response_model=PriceBookOut,
    responses={
        200: {"content": {"application/json": {"example": _EXAMPLE_EDITED_PRICE_BOOK}}},
        404: _PRICE_BOOK_NOT_FOUND,
        409: {
            "model": ErrorResponse,
            "description": "Another price book (active or inactive) has this name, ignoring "
            "case. The message quotes the stored name.",
            "content": {
                "application/json": {
                    "example": {
                        "detail": [
                            {
                                "loc": ["body", "name"],
                                "msg": "Price book Standard already exists",
                                "type": "duplicate",
                            }
                        ]
                    }
                }
            },
        },
        422: {
            "model": ErrorResponse,
            "description": "Validation errors, one item per field (all returned together): "
            '"Name is required", "Name contains invalid characters", "At most 60 characters", '
            '"Valid from is required", "Enter a date as YYYY-MM-DD", "Valid to must be on or '
            'after valid from" or "Valid from must be on or before valid to" (checked on the '
            "resulting dates), an unknown field, or an empty body "
            '("At least one field is required").',
            "content": {
                "application/json": {
                    "example": {
                        "detail": [
                            {
                                "loc": ["body", "valid_to"],
                                "msg": "Valid to must be on or after valid from",
                                "type": "value_error",
                            }
                        ]
                    }
                }
            },
        },
    },
)
def update_price_book(
    price_book_id: Annotated[int, Path(alias="id")],
    payload: PriceBookUpdateBody,
    session: SessionDep,
) -> PriceBookOut:
    """Change the name and validity dates of a price book, active or not; its prices are not
    touched. The body is checked first, then the book, then the name. A request that changes
    nothing writes nothing. Last save wins."""
    try:
        data = service.validate_price_book_update(session, price_book_id, payload)
    except ValidationError as exc:
        raise RequestValidationError(
            [{**error, "loc": ("body", *error["loc"])} for error in exc.errors()]
        ) from None
    try:
        book, price_count = service.update_price_book(session, price_book_id, data)
    except service.PriceBookNotFoundError:
        raise _price_book_not_found(price_book_id) from None
    except service.DuplicatePriceBookNameError as exc:
        raise HTTPException(
            status_code=409,
            detail=[
                {
                    "loc": ["body", "name"],
                    "msg": duplicate_price_book_message(exc.name),
                    "type": "duplicate",
                }
            ],
        ) from None
    except service.PriceBookDateOrderError as exc:
        message = DATE_ORDER_MESSAGE if exc.field == "valid_to" else DATE_ORDER_FROM_MESSAGE
        raise HTTPException(
            status_code=422,
            detail=[{"loc": ["body", exc.field], "msg": message, "type": "value_error"}],
        ) from None
    return _price_book_out(book, price_count, service.utc_today())


_EXAMPLE_CHANGED_PRICE = {
    "id": 5,
    "price_book_id": 1,
    "product": {
        "id": 5,
        "sku": "SRV-R740-01",
        "name": "Rack Server R740, 2x Xeon Silver, 128 GB",
        "is_active": True,
    },
    "currency": "USD",
    "list_price": "1299.9950",
    "is_active": True,
    "created_at": "2026-12-17T09:00:00Z",
    "updated_at": "2026-12-17T11:20:00Z",
    "deactivated_at": None,
}


@price_books_router.patch(
    "/{book_id}/prices/{price_id}",
    response_model=PriceOut,
    responses={
        200: {"content": {"application/json": {"example": _EXAMPLE_CHANGED_PRICE}}},
        404: _PRICE_NOT_FOUND,
        422: {
            "model": ErrorResponse,
            "description": 'Validation errors: "Price is required", "Price must be a string, '
            'e.g. \\"1249.99\\"", "Price cannot be negative", "Enter a number, e.g. 1249.99", '
            '"At most 4 decimal places", "At most 14 digits before the decimal point", or an '
            "unknown field (only list_price can change).",
            "content": {
                "application/json": {
                    "example": {
                        "detail": [
                            {
                                "loc": ["body", "list_price"],
                                "msg": "Price is required",
                                "type": "value_error",
                            }
                        ]
                    }
                }
            },
        },
    },
)
def update_price(
    price_book_id: Annotated[int, Path(alias="book_id")],
    price_id: int,
    payload: PriceUpdate,
    session: SessionDep,
) -> PriceOut:
    """Change the list price of a price. The body is checked first, then the book, then the price.
    Sending the stored amount writes nothing. Last save wins."""
    try:
        price = service.update_price(session, price_book_id, price_id, payload)
    except service.PriceBookNotFoundError:
        raise _price_book_not_found(price_book_id) from None
    except service.PriceNotFoundError:
        raise _price_not_found(price_id, price_book_id) from None
    return PriceOut.model_validate(price)


def _set_price_active(
    session: Session, price_book_id: int, price_id: int, active: bool
) -> PriceOut:
    try:
        price = service.set_price_active(session, price_book_id, price_id, active)
    except service.PriceBookNotFoundError:
        raise _price_book_not_found(price_book_id) from None
    except service.PriceNotFoundError:
        raise _price_not_found(price_id, price_book_id) from None
    except service.PriceStateError as exc:
        raise HTTPException(
            status_code=409, detail=price_state_message(exc.sku, exc.currency, exc.state)
        ) from None
    except service.InactiveProductError as exc:
        raise HTTPException(status_code=409, detail=inactive_product_message(exc.sku)) from None
    return PriceOut.model_validate(price)


_EXAMPLE_DEACTIVATED_PRICE = {
    **_EXAMPLE_CHANGED_PRICE,
    "list_price": "1250.0000",
    "is_active": False,
    "updated_at": "2026-12-17T12:30:00Z",
    "deactivated_at": "2026-12-17T12:30:00Z",
}

_EXAMPLE_REACTIVATED_PRICE = {
    **_EXAMPLE_DEACTIVATED_PRICE,
    "is_active": True,
    "updated_at": "2026-12-17T12:45:00Z",
    "deactivated_at": None,
}


@price_books_router.post(
    "/{book_id}/prices/{price_id}/deactivate",
    response_model=PriceOut,
    responses={
        200: {"content": {"application/json": {"example": _EXAMPLE_DEACTIVATED_PRICE}}},
        404: _PRICE_NOT_FOUND,
        409: {
            "model": MessageResponse,
            "description": "The price is already inactive; nothing is written.",
            "content": {
                "application/json": {
                    "example": {"detail": price_state_message("SRV-R740-01", "USD", "inactive")}
                }
            },
        },
    },
)
def deactivate_price(
    price_book_id: Annotated[int, Path(alias="book_id")], price_id: int, session: SessionDep
) -> PriceOut:
    """Soft delete: the row and its list price stay; there is no hard delete."""
    return _set_price_active(session, price_book_id, price_id, False)


@price_books_router.post(
    "/{book_id}/prices/{price_id}/reactivate",
    response_model=PriceOut,
    responses={
        200: {"content": {"application/json": {"example": _EXAMPLE_REACTIVATED_PRICE}}},
        404: _PRICE_NOT_FOUND,
        409: {
            "model": MessageResponse,
            "description": "The price is already active, or its product is inactive (checked in "
            "that order); nothing is written.",
            "content": {
                "application/json": {
                    "examples": {
                        "already_active": {
                            "value": {
                                "detail": price_state_message("CAB-CAT6A-50", "USD", "active")
                            }
                        },
                        "inactive_product": {
                            "value": {"detail": inactive_product_message("SRV-EDGE-02")}
                        },
                    }
                }
            },
        },
    },
)
def reactivate_price(
    price_book_id: Annotated[int, Path(alias="book_id")], price_id: int, session: SessionDep
) -> PriceOut:
    return _set_price_active(session, price_book_id, price_id, True)


def _set_price_book_active(session: Session, price_book_id: int, active: bool) -> PriceBookOut:
    try:
        book, price_count = service.set_price_book_active(session, price_book_id, active)
    except service.PriceBookNotFoundError:
        raise _price_book_not_found(price_book_id) from None
    except service.PriceBookStateError as exc:
        raise HTTPException(
            status_code=409, detail=price_book_state_message(exc.name, exc.state)
        ) from None
    return _price_book_out(book, price_count, service.utc_today())


_EXAMPLE_DEACTIVATED_PRICE_BOOK = {
    "id": 1,
    "name": "Standard",
    "valid_from": "2026-01-01",
    "valid_to": None,
    "validity": "current",
    "is_active": False,
    "created_at": "2026-12-17T09:00:00Z",
    "updated_at": "2026-12-17T12:30:00Z",
    "deactivated_at": "2026-12-17T12:30:00Z",
    "price_count": 11,
}

_EXAMPLE_REACTIVATED_PRICE_BOOK = {
    **_EXAMPLE_DEACTIVATED_PRICE_BOOK,
    "is_active": True,
    "updated_at": "2026-12-17T12:45:00Z",
    "deactivated_at": None,
}


def _price_book_wrong_state(example: str) -> dict:
    return {
        "model": MessageResponse,
        "description": "The price book is already in the requested state; nothing is written.",
        "content": {"application/json": {"example": {"detail": example}}},
    }


@price_books_router.post(
    "/{id}/deactivate",
    response_model=PriceBookOut,
    responses={
        200: {"content": {"application/json": {"example": _EXAMPLE_DEACTIVATED_PRICE_BOOK}}},
        404: _PRICE_BOOK_NOT_FOUND,
        409: _price_book_wrong_state(price_book_state_message("Standard", "inactive")),
    },
)
def deactivate_price_book(
    price_book_id: Annotated[int, Path(alias="id")], session: SessionDep
) -> PriceBookOut:
    """Soft delete: the book and its prices stay; there is no hard delete."""
    return _set_price_book_active(session, price_book_id, False)


@price_books_router.post(
    "/{id}/reactivate",
    response_model=PriceBookOut,
    responses={
        200: {"content": {"application/json": {"example": _EXAMPLE_REACTIVATED_PRICE_BOOK}}},
        404: _PRICE_BOOK_NOT_FOUND,
        409: _price_book_wrong_state(price_book_state_message("QA display cases", "active")),
    },
)
def reactivate_price_book(
    price_book_id: Annotated[int, Path(alias="id")], session: SessionDep
) -> PriceBookOut:
    return _set_price_book_active(session, price_book_id, True)
