from datetime import date
from enum import StrEnum

from sqlalchemy import ColumnElement, Select, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, contains_eager

from app.catalog.models import (
    Category,
    Currency,
    PriceBook,
    PriceBookEntry,
    Product,
    ProductChange,
    utcnow,
)
from app.catalog.schemas import (
    CategoryCreate,
    CategoryUpdate,
    PriceBookCreate,
    PriceBookUpdate,
    PriceCreate,
    PriceUpdate,
    ProductCreate,
    ProductUpdate,
)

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
CATEGORY_NAME_INDEX = "ux_categories_name_ci"
PRICE_BOOK_NAME_INDEX = "ux_price_books_name_ci"
PRICE_BOOK_DATES_CHECK = "ck_price_books_validity"
PRICE_UNIQUE_INDEX = "ux_price_book_entries_book_product_currency"
MAX_INT4 = 2**31 - 1

CategoryRow = tuple[Category, int]
PriceBookRow = tuple[PriceBook, int]


class DuplicateSkuError(Exception):
    def __init__(self, sku: str) -> None:
        super().__init__(sku)
        self.sku = sku


class UnknownCategoryError(Exception):
    pass


class InactiveCategoryError(Exception):
    pass


class DuplicateCategoryNameError(Exception):
    """`name` is the name stored in the database, not the one submitted."""

    def __init__(self, name: str) -> None:
        super().__init__(name)
        self.name = name


class CategoryNotFoundError(Exception):
    def __init__(self, category_id: int) -> None:
        super().__init__(category_id)
        self.category_id = category_id


class ProductNotFoundError(Exception):
    def __init__(self, product_id: int) -> None:
        super().__init__(product_id)
        self.product_id = product_id


class CategoryStateError(Exception):
    """Deactivate on an inactive category, or reactivate on an active one."""

    def __init__(self, name: str, state: str) -> None:
        super().__init__(name, state)
        self.name = name
        self.state = state


class ProductStateError(Exception):
    """Deactivate on an inactive product, or reactivate on an active one."""

    def __init__(self, sku: str, state: str) -> None:
        super().__init__(sku, state)
        self.sku = sku
        self.state = state


def _in_int4(value: int) -> bool:
    return 1 <= value <= MAX_INT4


def _category_rows() -> Select[tuple[Category, int]]:
    """Categories with their product count (active and inactive products) in a single query."""
    count = (
        select(func.count(Product.id))
        .where(Product.category_id == Category.id)
        .correlate(Category)
        .scalar_subquery()
    )
    return select(Category, count.label("product_count")).execution_options(populate_existing=True)


def list_categories(session: Session, status: StatusFilter = StatusFilter.all) -> list[CategoryRow]:
    """Categories by lower(name) in binary order, then id: same order on SQLite and PostgreSQL."""
    pg = session.get_bind().dialect.name == "postgresql"
    key = func.lower(Category.name)
    stmt = _category_rows()
    if status is StatusFilter.active:
        stmt = stmt.where(Category.is_active.is_(True))
    elif status is StatusFilter.inactive:
        stmt = stmt.where(Category.is_active.is_(False))
    stmt = stmt.order_by(key.collate("C") if pg else key, Category.id)
    return [(row[0], row[1]) for row in session.execute(stmt)]


def get_category(session: Session, category_id: int) -> CategoryRow:
    row = None
    if _in_int4(category_id):
        row = session.execute(_category_rows().where(Category.id == category_id)).first()
    if row is None:
        raise CategoryNotFoundError(category_id)
    return row[0], row[1]


def _find_category_by_name(
    session: Session, name: str, exclude_id: int | None = None
) -> Category | None:
    """Category whose name equals `name` ignoring case, across active and inactive ones.

    Compared in Python (str.lower(), full Unicode) so that "Élan" and "élan" clash on SQLite
    (whose lower() only folds ASCII) exactly as on PostgreSQL. The unique index stays the
    authority for races (on SQLite, local dev only, it covers ASCII names).
    """
    key = name.lower()
    for category in session.scalars(select(Category).order_by(Category.id)):
        if category.id != exclude_id and category.name.lower() == key:
            return category
    return None


def _is_index_violation(exc: IntegrityError, index: str) -> bool:
    """True only for a violation of the unique expression index `index`."""
    orig = exc.orig
    constraint = getattr(getattr(orig, "diag", None), "constraint_name", None)  # psycopg
    if constraint is not None:
        return constraint == index
    # SQLite: "UNIQUE constraint failed: index 'ux_categories_name_ci'"
    return str(orig).strip() == f"UNIQUE constraint failed: index '{index}'"


def _is_category_name_violation(exc: IntegrityError) -> bool:
    """True only for the unique index on lower(categories.name)."""
    return _is_index_violation(exc, CATEGORY_NAME_INDEX)


def _stored_name_after_conflict(session: Session, name: str, exclude_id: int | None) -> str:
    """Name of the row that won a race (looked up after rollback); falls back to `name`."""
    found = _find_category_by_name(session, name, exclude_id)
    if found is None:
        stmt = select(Category).where(func.lower(Category.name) == func.lower(name))
        if exclude_id is not None:
            stmt = stmt.where(Category.id != exclude_id)
        found = session.scalars(stmt.order_by(Category.id)).first()
    return found.name if found is not None else name


def _commit_category(session: Session, name: str, exclude_id: int | None) -> None:
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        if _is_category_name_violation(exc):
            raise DuplicateCategoryNameError(
                _stored_name_after_conflict(session, name, exclude_id)
            ) from exc
        raise


def create_category(session: Session, data: CategoryCreate) -> CategoryRow:
    existing = _find_category_by_name(session, data.name)
    if existing is not None:
        raise DuplicateCategoryNameError(existing.name)
    now = utcnow()
    category = Category(
        name=data.name, is_active=True, created_at=now, updated_at=now, deactivated_at=None
    )
    session.add(category)
    _commit_category(session, data.name, None)
    return get_category(session, category.id)


def rename_category(session: Session, category_id: int, data: CategoryUpdate) -> CategoryRow:
    category, _count = get_category(session, category_id)
    if data.name == category.name:
        return get_category(session, category_id)  # same name: nothing to write
    existing = _find_category_by_name(session, data.name, exclude_id=category_id)
    if existing is not None:
        raise DuplicateCategoryNameError(existing.name)
    category.name = data.name
    category.updated_at = utcnow()
    _commit_category(session, data.name, category_id)
    return get_category(session, category_id)


def set_category_active(session: Session, category_id: int, active: bool) -> CategoryRow:
    """Deactivate / reactivate. The UPDATE repeats the state check, so of two simultaneous
    requests only one succeeds and the other gets the wrong-state error."""
    category, _count = get_category(session, category_id)
    name = category.name
    wrong_state = CategoryStateError(name, "active" if active else "inactive")
    if category.is_active == active:
        raise wrong_state
    now = utcnow()
    result = session.execute(
        update(Category)
        .where(Category.id == category_id, Category.is_active.is_(not active))
        .values(is_active=active, updated_at=now, deactivated_at=None if active else now)
    )
    if result.rowcount == 0:
        session.rollback()
        raise wrong_state
    session.commit()
    return get_category(session, category_id)


def _is_sku_violation(exc: IntegrityError) -> bool:
    """True only for the unique index on products.sku (not PK, FK or other violations)."""
    orig = exc.orig
    constraint = getattr(getattr(orig, "diag", None), "constraint_name", None)  # psycopg
    if constraint is not None:
        return constraint == PG_SKU_CONSTRAINT
    # SQLite: "UNIQUE constraint failed: products.sku" (a different index names other columns).
    return str(orig).strip() == "UNIQUE constraint failed: products.sku"


def _bool_text(value: bool) -> str:
    return "true" if value else "false"


def list_product_changes(session: Session, product_id: int) -> list[ProductChange]:
    """Change log of a product, newest first (ties: highest id first). 404 if no such product."""
    get_product(session, product_id)
    stmt = (
        select(ProductChange)
        .where(ProductChange.product_id == product_id)
        .order_by(ProductChange.changed_at.desc(), ProductChange.id.desc())
    )
    return list(session.scalars(stmt))


def get_product(session: Session, product_id: int) -> Product:
    product = session.get(Product, product_id) if _in_int4(product_id) else None
    if product is None:
        raise ProductNotFoundError(product_id)
    return product


def set_product_active(session: Session, product_id: int, active: bool) -> Product:
    """Deactivate / reactivate. The UPDATE repeats the state check, so of two simultaneous
    requests only one succeeds and the other gets the wrong-state error."""
    product = get_product(session, product_id)
    sku = product.sku
    wrong_state = ProductStateError(sku, "active" if active else "inactive")
    if product.is_active == active:
        raise wrong_state
    now = utcnow()
    result = session.execute(
        update(Product)
        .where(Product.id == product_id, Product.is_active.is_(not active))
        .values(is_active=active, updated_at=now, deactivated_at=None if active else now)
    )
    if result.rowcount == 0:
        session.rollback()
        raise wrong_state
    session.add(
        ProductChange(
            product_id=product_id,
            field="is_active",
            old_value=_bool_text(not active),
            new_value=_bool_text(active),
            changed_at=now,
        )
    )
    session.commit()
    session.refresh(product)
    return product


def update_product(session: Session, product_id: int, data: ProductUpdate) -> Product:
    """Partial update. Writes (and bumps updated_at) only when a value actually changes."""
    product = get_product(session, product_id)
    sent = data.model_fields_set
    new_category: Category | None = None
    if "category_id" in sent and data.category_id != product.category_id:
        new_category = (
            session.get(Category, data.category_id) if _in_int4(data.category_id) else None
        )
        if new_category is None:
            raise UnknownCategoryError
        if not new_category.is_active:
            raise InactiveCategoryError
    sku_changed = "sku" in sent and data.sku != product.sku
    if sku_changed:
        clash = session.scalar(
            select(Product.id).where(Product.sku == data.sku, Product.id != product.id)
        )
        if clash is not None:
            raise DuplicateSkuError(data.sku)
    name_changed = "name" in sent and data.name != product.name
    if not (sku_changed or name_changed or new_category is not None):
        return product  # no-op: nothing to write
    now = utcnow()
    changes: list[tuple[str, str, str]] = []  # (field, old, new) in log order
    if sku_changed:
        changes.append(("sku", product.sku, data.sku))
        product.sku = data.sku
    if name_changed:
        changes.append(("name", product.name, data.name))
        product.name = data.name
    if new_category is not None:
        changes.append(("category", product.category.name, new_category.name))
        product.category = new_category
    product.updated_at = now
    for field, old, new in changes:
        session.add(
            ProductChange(
                product_id=product.id, field=field, old_value=old, new_value=new, changed_at=now
            )
        )
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        if _is_sku_violation(exc):
            raise DuplicateSkuError(data.sku) from exc
        raise
    return product


def create_product(session: Session, data: ProductCreate) -> Product:
    """Insert a product. The unique index on `sku` is the authority for duplicates."""
    category = session.get(Category, data.category_id) if _in_int4(data.category_id) else None
    if category is None:
        raise UnknownCategoryError
    if not category.is_active:
        raise InactiveCategoryError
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


class PriceBookNotFoundError(Exception):
    def __init__(self, price_book_id: int) -> None:
        super().__init__(price_book_id)
        self.price_book_id = price_book_id


class PriceBookStateError(Exception):
    """Deactivate on an inactive price book, or reactivate on an active one."""

    def __init__(self, name: str, state: str) -> None:
        super().__init__(name, state)
        self.name = name
        self.state = state


def utc_today() -> date:
    """The day price book validity is judged against: today in UTC."""
    return utcnow().date()


def _price_book_rows() -> Select[tuple[PriceBook, int]]:
    """Price books with their price count (active and inactive prices) in a single query."""
    count = (
        select(func.count(PriceBookEntry.id))
        .where(PriceBookEntry.price_book_id == PriceBook.id)
        .correlate(PriceBook)
        .scalar_subquery()
    )
    return select(PriceBook, count.label("price_count"))


def list_price_books(session: Session) -> list[PriceBookRow]:
    """Active and inactive books by lower(name) in binary order, then id."""
    pg = session.get_bind().dialect.name == "postgresql"
    key = func.lower(PriceBook.name)
    stmt = _price_book_rows().order_by(key.collate("C") if pg else key, PriceBook.id)
    return [(row[0], row[1]) for row in session.execute(stmt)]


def get_price_book(session: Session, price_book_id: int) -> PriceBookRow:
    row = None
    if _in_int4(price_book_id):
        row = session.execute(_price_book_rows().where(PriceBook.id == price_book_id)).first()
    if row is None:
        raise PriceBookNotFoundError(price_book_id)
    return row[0], row[1]


def list_currencies(session: Session) -> list[Currency]:
    return list(session.scalars(select(Currency).order_by(Currency.code)))


def _price_rows(price_book_id: int) -> Select[tuple[PriceBookEntry]]:
    """The prices of a book with their products, in one query."""
    return (
        select(PriceBookEntry)
        .join(PriceBookEntry.product)
        # the response has no category, so do not join it
        .options(contains_eager(PriceBookEntry.product).lazyload(Product.category))
        .where(PriceBookEntry.price_book_id == price_book_id)
    )


def list_prices(session: Session, price_book_id: int) -> list[PriceBookEntry]:
    """Active and inactive prices of a book by product SKU (binary order), then currency, in one
    query with their products. Never ordered by `list_price` (see `app.money`)."""
    get_price_book(session, price_book_id)
    pg = session.get_bind().dialect.name == "postgresql"
    stmt = _price_rows(price_book_id).order_by(
        Product.sku.collate("C") if pg else Product.sku, PriceBookEntry.currency
    )
    return list(session.scalars(stmt))


class PriceNotFoundError(Exception):
    pass


class DuplicatePriceError(Exception):
    """The book already has a price for this product and currency; `is_active` is its state."""

    def __init__(self, sku: str, currency: str, is_active: bool) -> None:
        super().__init__(sku, currency, is_active)
        self.sku = sku
        self.currency = currency
        self.is_active = is_active


class PriceStateError(Exception):
    """The price is already in the requested `state` ("active" or "inactive")."""

    def __init__(self, sku: str, currency: str, state: str) -> None:
        super().__init__(sku, currency, state)
        self.sku = sku
        self.currency = currency
        self.state = state


class InactiveProductError(Exception):
    def __init__(self, sku: str) -> None:
        super().__init__(sku)
        self.sku = sku


def get_price(session: Session, price_book_id: int, price_id: int) -> PriceBookEntry:
    get_price_book(session, price_book_id)
    price = None
    if _in_int4(price_id):
        stmt = _price_rows(price_book_id).where(PriceBookEntry.id == price_id)
        price = session.scalars(stmt).first()
    if price is None:
        raise PriceNotFoundError
    return price


def update_price(
    session: Session, price_book_id: int, price_id: int, data: PriceUpdate
) -> PriceBookEntry:
    """Change the list price; any price can be changed, whatever the state of it, its product or
    its book. Writes (and bumps updated_at) only when the amount changes. Last save wins."""
    price = get_price(session, price_book_id, price_id)
    # both are Decimals: compared here, never in SQL (see `app.money`)
    if data.list_price == price.list_price:
        return price
    price.list_price = data.list_price
    price.updated_at = utcnow()
    session.commit()
    return price


def set_price_active(
    session: Session, price_book_id: int, price_id: int, active: bool
) -> PriceBookEntry:
    """Deactivate / reactivate, whatever the state of the book. An inactive product's price can
    be deactivated but not reactivated. `list_price` is never written. The UPDATE repeats the
    state check, so of two simultaneous requests only one succeeds and the other gets the
    wrong-state error. The product check is not repeated there: an active price of a product
    deactivated meanwhile is a valid state (deactivating a product leaves its prices alone)."""
    price = get_price(session, price_book_id, price_id)
    wrong_state = PriceStateError(
        price.product.sku, price.currency, "active" if active else "inactive"
    )
    if price.is_active == active:
        raise wrong_state
    if active and not price.product.is_active:
        raise InactiveProductError(price.product.sku)
    now = utcnow()
    result = session.execute(
        update(PriceBookEntry)
        .where(PriceBookEntry.id == price_id, PriceBookEntry.is_active.is_(not active))
        .values(is_active=active, updated_at=now, deactivated_at=None if active else now)
    )
    if result.rowcount == 0:
        session.rollback()
        raise wrong_state
    session.commit()
    session.refresh(price)
    return price


def validate_price_create(session: Session, body: object) -> PriceCreate:
    """Every rule of the body at once, including the product and currency lookups. Raises
    pydantic's ValidationError."""

    def product_is_active(product_id: int) -> bool | None:
        product = session.get(Product, product_id) if _in_int4(product_id) else None
        return None if product is None else product.is_active

    context = {
        "product_is_active": product_is_active,
        "currencies": {c.code for c in list_currencies(session)},
    }
    # from_attributes: the same error type as other endpoints for a body that is not an object
    return PriceCreate.model_validate(body, context=context, from_attributes=True)


def _find_price_state(
    session: Session, price_book_id: int, product_id: int, currency: str
) -> bool | None:
    """`is_active` of the price with this key, or None when there is none."""
    return session.scalar(
        select(PriceBookEntry.is_active).where(
            PriceBookEntry.price_book_id == price_book_id,
            PriceBookEntry.product_id == product_id,
            PriceBookEntry.currency == currency,
        )
    )


def _is_price_key_violation(exc: IntegrityError) -> bool:
    """True only for the unique index on (book, product, currency)."""
    orig = exc.orig
    constraint = getattr(getattr(orig, "diag", None), "constraint_name", None)  # psycopg
    if constraint is not None:
        return constraint == PRICE_UNIQUE_INDEX
    # SQLite names the columns of a plain unique index, not the index
    return str(orig).strip() == (
        "UNIQUE constraint failed: price_book_entries.price_book_id, "
        "price_book_entries.product_id, price_book_entries.currency"
    )


def create_price(session: Session, price_book_id: int, data: PriceCreate) -> PriceBookEntry:
    """Insert an active price; any book accepts one, whatever its state or dates. `data` comes
    from `validate_price_create`. The unique index decides races."""
    get_price_book(session, price_book_id)
    product = get_product(session, data.product_id)
    sku = product.sku
    state = _find_price_state(session, price_book_id, data.product_id, data.currency)
    if state is not None:
        raise DuplicatePriceError(sku, data.currency, state)
    now = utcnow()
    price = PriceBookEntry(
        price_book_id=price_book_id,
        product=product,
        currency=data.currency,
        list_price=data.list_price,
        is_active=True,
        created_at=now,
        updated_at=now,
        deactivated_at=None,
    )
    session.add(price)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        if _is_price_key_violation(exc):
            state = _find_price_state(session, price_book_id, data.product_id, data.currency)
            raise DuplicatePriceError(sku, data.currency, state is not False) from exc
        raise
    return price


class DuplicatePriceBookNameError(Exception):
    """`name` is the name stored in the database, not the one submitted."""

    def __init__(self, name: str) -> None:
        super().__init__(name)
        self.name = name


def _find_price_book_by_name(
    session: Session, name: str, exclude_id: int | None = None
) -> PriceBook | None:
    """Price book whose name equals `name` ignoring case, active or not. Compared in Python for
    the same reason as `_find_category_by_name`."""
    key = name.lower()
    for book in session.scalars(select(PriceBook).order_by(PriceBook.id)):
        if book.id != exclude_id and book.name.lower() == key:
            return book
    return None


def _stored_price_book_name_after_conflict(
    session: Session, name: str, exclude_id: int | None = None
) -> str:
    """Name of the row that won a race (looked up after rollback); falls back to `name`."""
    found = _find_price_book_by_name(session, name, exclude_id)
    if found is None:
        stmt = select(PriceBook).where(func.lower(PriceBook.name) == func.lower(name))
        if exclude_id is not None:
            stmt = stmt.where(PriceBook.id != exclude_id)
        found = session.scalars(stmt.order_by(PriceBook.id)).first()
    return found.name if found is not None else name


def create_price_book(session: Session, data: PriceBookCreate) -> PriceBook:
    """Insert an active price book. The unique index on lower(name) decides races."""
    existing = _find_price_book_by_name(session, data.name)
    if existing is not None:
        raise DuplicatePriceBookNameError(existing.name)
    now = utcnow()
    book = PriceBook(
        name=data.name,
        valid_from=data.valid_from,
        valid_to=data.valid_to,
        is_active=True,
        created_at=now,
        updated_at=now,
        deactivated_at=None,
    )
    session.add(book)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        if _is_index_violation(exc, PRICE_BOOK_NAME_INDEX):
            raise DuplicatePriceBookNameError(
                _stored_price_book_name_after_conflict(session, data.name)
            ) from exc
        raise
    return book


class PriceBookDateOrderError(Exception):
    """A concurrent change of the other date made the resulting dates end before they start;
    `field` is the one to report it on."""

    def __init__(self, field: str) -> None:
        super().__init__(field)
        self.field = field


def validate_price_book_update(
    session: Session, price_book_id: int, body: object
) -> PriceBookUpdate:
    """Every rule of the body at once, including the date order of the resulting dates. An
    unknown book is not an error here. Raises pydantic's ValidationError."""
    book = session.get(PriceBook, price_book_id) if _in_int4(price_book_id) else None
    context = {
        "sent": set(body) if isinstance(body, dict) else set(),
        "stored": None if book is None else (book.valid_from, book.valid_to),
    }
    return PriceBookUpdate.model_validate(body, context=context, from_attributes=True)


def _is_price_book_dates_violation(exc: IntegrityError) -> bool:
    """True only for the CHECK on the date order."""
    orig = exc.orig
    constraint = getattr(getattr(orig, "diag", None), "constraint_name", None)  # psycopg
    if constraint is not None:
        return constraint == PRICE_BOOK_DATES_CHECK
    return str(orig).strip() == f"CHECK constraint failed: {PRICE_BOOK_DATES_CHECK}"


def update_price_book(session: Session, price_book_id: int, data: PriceBookUpdate) -> PriceBookRow:
    """Partial update of name and dates, for active and inactive books. Writes only the columns
    that change (and updated_at); nothing when none does. Last save wins, except that the unique
    index on lower(name) and the date-order CHECK decide races."""
    book, price_count = get_price_book(session, price_book_id)
    # no field but valid_to can be sent as null, and prices belong to the book, not its dates
    changes = {
        field: value
        for field in data.model_fields_set
        if (value := getattr(data, field)) != getattr(book, field)
    }
    if not changes:
        return book, price_count
    if "name" in changes:
        existing = _find_price_book_by_name(session, data.name, exclude_id=price_book_id)
        if existing is not None:
            raise DuplicatePriceBookNameError(existing.name)
    changes["updated_at"] = utcnow()
    for field, value in changes.items():
        setattr(book, field, value)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        if _is_index_violation(exc, PRICE_BOOK_NAME_INDEX):
            raise DuplicatePriceBookNameError(
                _stored_price_book_name_after_conflict(session, data.name, price_book_id)
            ) from exc
        if _is_price_book_dates_violation(exc):
            field = "valid_to" if "valid_to" in data.model_fields_set else "valid_from"
            raise PriceBookDateOrderError(field) from exc
        raise
    session.refresh(book)  # a column this request did not write may have changed meanwhile
    return book, price_count


def set_price_book_active(session: Session, price_book_id: int, active: bool) -> PriceBookRow:
    """Deactivate / reactivate a book; its prices are never written. The UPDATE repeats the
    state check, so of two simultaneous requests only one succeeds and the other gets the
    wrong-state error."""
    book, price_count = get_price_book(session, price_book_id)
    wrong_state = PriceBookStateError(book.name, "active" if active else "inactive")
    if book.is_active == active:
        raise wrong_state
    now = utcnow()
    result = session.execute(
        update(PriceBook)
        .where(PriceBook.id == price_book_id, PriceBook.is_active.is_(not active))
        .values(is_active=active, updated_at=now, deactivated_at=None if active else now)
    )
    if result.rowcount == 0:
        session.rollback()
        raise wrong_state
    session.commit()
    session.refresh(book)
    return book, price_count
