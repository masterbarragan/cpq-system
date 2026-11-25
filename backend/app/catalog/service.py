from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.catalog.models import Product


def list_products(session: Session) -> tuple[list[Product], int]:
    """All products (active and inactive), SKU ascending (binary order)."""
    # SQLite's default BINARY collation sorts by byte value; PostgreSQL needs COLLATE "C".
    order = (
        Product.sku.collate("C") if session.get_bind().dialect.name == "postgresql" else Product.sku
    )
    items = list(session.scalars(select(Product).order_by(order)).unique())
    total = session.scalar(select(func.count()).select_from(Product)) or 0
    return items, total
