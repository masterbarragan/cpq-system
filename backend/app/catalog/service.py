from enum import StrEnum

from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.orm import Session

from app.catalog.models import Category, Product

LIKE_ESCAPE = "\\"


class SortField(StrEnum):
    sku = "sku"
    name = "name"
    category = "category"
    status = "status"


class SortOrder(StrEnum):
    asc = "asc"
    desc = "desc"


class StatusFilter(StrEnum):
    all = "all"
    active = "active"
    inactive = "inactive"


def escape_like(term: str) -> str:
    """Escape LIKE wildcards so `%`, `_` and `\\` match literally (use with ESCAPE '\\')."""
    return (
        term.replace(LIKE_ESCAPE, LIKE_ESCAPE * 2)
        .replace("%", LIKE_ESCAPE + "%")
        .replace("_", LIKE_ESCAPE + "_")
    )


def list_products(
    session: Session,
    q: str | None = None,
    sort: SortField = SortField.sku,
    order: SortOrder = SortOrder.asc,
    status: StatusFilter = StatusFilter.all,
) -> tuple[list[Product], int]:
    """Products matching the filters, ordered by `sort`/`order`, then SKU ascending."""
    # SQLite's default BINARY collation sorts by byte value; PostgreSQL needs COLLATE "C"
    # so both databases give the same order.
    pg = session.get_bind().dialect.name == "postgresql"

    def binary(expr: ColumnElement[str]) -> ColumnElement[str]:
        return expr.collate("C") if pg else expr

    conditions: list[ColumnElement[bool]] = []
    term = (q or "").strip()
    if term:
        pattern = f"%{escape_like(term.lower())}%"
        conditions.append(
            or_(
                func.lower(Product.sku).like(pattern, escape=LIKE_ESCAPE),
                func.lower(Product.name).like(pattern, escape=LIKE_ESCAPE),
                func.lower(Category.name).like(pattern, escape=LIKE_ESCAPE),
            )
        )
    if status is StatusFilter.active:
        conditions.append(Product.is_active.is_(True))
    elif status is StatusFilter.inactive:
        conditions.append(Product.is_active.is_(False))

    key: ColumnElement
    match sort:
        case SortField.name:
            key = binary(func.lower(Product.name))
        case SortField.category:
            key = binary(func.lower(Category.name))
        case SortField.status:
            # Active first when ascending.
            key = Product.is_active
            order = SortOrder.desc if order is SortOrder.asc else SortOrder.asc
        case _:
            key = binary(Product.sku)
    primary = key.asc() if order is SortOrder.asc else key.desc()

    stmt = (
        select(Product)
        .join(Category, Category.id == Product.category_id)
        .where(*conditions)
        .order_by(primary, binary(Product.sku).asc())
    )
    items = list(session.scalars(stmt).unique())
    return items, len(items)
