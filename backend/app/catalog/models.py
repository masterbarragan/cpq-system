from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import (
    CHAR,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    func,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base
from app.money import Money


def utcnow() -> datetime:
    """Naive UTC timestamp (stored as UTC; serialised with a trailing Z)."""
    return datetime.now(UTC).replace(tzinfo=None)


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=true()
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    deactivated_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


# Case-insensitive uniqueness (works on SQLite and PostgreSQL).
Index("ux_categories_name_ci", func.lower(Category.name), unique=True)


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sku: Mapped[str] = mapped_column(String(20), nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=true()
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    deactivated_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    category: Mapped[Category] = relationship(lazy="joined")


class ProductChange(Base):
    """Append-only log of changes to a product's sku, name, category (name) and is_active."""

    __tablename__ = "product_changes"
    __table_args__ = (
        CheckConstraint(
            "field IN ('sku', 'name', 'category', 'is_active')", name="ck_product_changes_field"
        ),
        Index("ix_product_changes_product_id_changed_at", "product_id", "changed_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), nullable=False)
    field: Mapped[str] = mapped_column(String(20), nullable=False)
    old_value: Mapped[str] = mapped_column(String(120), nullable=False)
    new_value: Mapped[str] = mapped_column(String(120), nullable=False)
    changed_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)


class PriceBook(Base):
    """A named price list with validity dates (slice 015). `validity` is computed, never stored."""

    __tablename__ = "price_books"
    __table_args__ = (
        CheckConstraint(
            "valid_to IS NULL OR valid_to >= valid_from", name="ck_price_books_validity"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    valid_from: Mapped[date] = mapped_column(Date, nullable=False)  # inclusive
    valid_to: Mapped[date | None] = mapped_column(Date, nullable=True)  # inclusive; None = open
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=true()
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    deactivated_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


Index("ux_price_books_name_ci", func.lower(PriceBook.name), unique=True)


class Currency(Base):
    """ISO 4217 reference data (seeded; no API changes it). `minor_units` drives display now and
    the pricing engine's final rounding later."""

    __tablename__ = "currencies"
    __table_args__ = (
        CheckConstraint("minor_units BETWEEN 0 AND 4", name="ck_currencies_minor_units"),
    )

    code: Mapped[str] = mapped_column(CHAR(3), primary_key=True)
    name: Mapped[str] = mapped_column(String(40), nullable=False)
    minor_units: Mapped[int] = mapped_column(SmallInteger, nullable=False)


class PriceBookEntry(Base):
    """A price: a product's list price in one currency in one price book (slice 017).

    One per (book, product, currency), active or not: a retired price is reactivated, never
    duplicated. See `app.money` for what SQL may and may not do with `list_price`."""

    __tablename__ = "price_book_entries"
    __table_args__ = (
        CheckConstraint("list_price >= 0", name="ck_price_book_entries_list_price_nonneg"),
        Index(
            "ux_price_book_entries_book_product_currency",
            "price_book_id",
            "product_id",
            "currency",
            unique=True,
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    price_book_id: Mapped[int] = mapped_column(
        ForeignKey("price_books.id"), nullable=False, index=True
    )
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), nullable=False)
    currency: Mapped[str] = mapped_column(CHAR(3), ForeignKey("currencies.code"), nullable=False)
    list_price: Mapped[Decimal] = mapped_column(Money(), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=true()
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    deactivated_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    product: Mapped[Product] = relationship()
