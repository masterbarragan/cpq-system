from enum import StrEnum

from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.catalog.models import Category, Product, utcnow
from app.catalog.schemas import ProductCreate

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


PG_SKU_CONSTRAINT = "products_sku_key"
MAX_INT4 = 2**31 - 1


class DuplicateSkuError(Exception):
    def __init__(self, sku: str) -> None:
        super().__init__(sku)
        self.sku = sku


class UnknownCategoryError(Exception):
    pass


def list_categories(session: Session) -> list[Category]:
    """All categories by name (binary order on lower-cased name, same on SQLite and PostgreSQL)."""
    pg = session.get_bind().dialect.name == "postgresql"
    key = func.lower(Category.name)
    return list(
        session.scalars(select(Category).order_by(key.collate("C") if pg else key, Category.id))
    )


def _is_sku_violation(exc: IntegrityError) -> bool:
    """True only for the unique index on products.sku (not PK, FK or other violations)."""
    orig = exc.orig
    constraint = getattr(getattr(orig, "diag", None), "constraint_name", None)  # psycopg
    if constraint is not None:
        return constraint == PG_SKU_CONSTRAINT
    # SQLite: "UNIQUE constraint failed: products.sku" (a different index names other columns).
    return str(orig).strip() == "UNIQUE constraint failed: products.sku"


def create_product(session: Session, data: ProductCreate) -> Product:
    """Insert a product. The unique index on `sku` is the authority for duplicates."""
    category = (
        session.get(Category, data.category_id) if 1 <= data.category_id <= MAX_INT4 else None
    )
    if category is None:
        raise UnknownCategoryError
    now = utcnow()
    product = Product(
        sku=data.sku,
        name=data.name,
        category=category,
        is_active=data.is_active,
        created_at=now,
        updated_at=now,
        deactivated_at=None if data.is_active else now,
    )
    session.add(product)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        if _is_sku_violation(exc):
            raise DuplicateSkuError(data.sku) from exc
        raise
    return product
