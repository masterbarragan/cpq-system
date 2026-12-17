import sqlalchemy as sa
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from decimal import Decimal
from money import Money

class Base(DeclarativeBase): pass

class Entry(Base):
    __tablename__ = "price_book_entries"
    id: Mapped[int] = mapped_column(primary_key=True)
    currency: Mapped[str] = mapped_column(sa.String(3))
    list_price: Mapped[Decimal] = mapped_column(Money(), nullable=False)
    __table_args__ = (sa.CheckConstraint("list_price >= 0", name="ck_entries_price_nonneg"),)
