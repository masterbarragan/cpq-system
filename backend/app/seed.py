"""Seed catalog data. Usage: uv run python -m app.seed [--reset] [--empty]

--reset deletes all catalog rows and reloads them (dev/QA only).
--empty loads categories and currencies only: no products, price books or prices.
Currencies are reference data: inserted or updated on every run, never deleted.
Without --reset only missing rows are inserted (idempotent).
"""

import argparse
from datetime import date
from decimal import Decimal

from sqlalchemy import delete, text
from sqlalchemy.orm import Session

from app.catalog.models import (
    Category,
    Currency,
    PriceBook,
    PriceBookEntry,
    Product,
    ProductChange,
    utcnow,
)
from app.db import SessionLocal

CATEGORIES: list[tuple[int, str]] = [
    (1, "Hardware"),
    (2, "Software"),
    (3, "Networking"),
    (4, "Storage"),
    (5, "Services"),
    (6, "Accessories"),
    (7, "Power"),
]

# (id, sku, name, category_id, is_active)
PRODUCTS: list[tuple[int, str, str, int, bool]] = [
    (1, "CAB-CAT6A-50", "Cat6A Patch Cable, 50-pack", 6, True),
    (2, "LIC-VPN-100", "VPN Gateway License, 100 seats", 2, True),
    (3, "NET-SW48-POE", "48-Port PoE+ Managed Switch", 3, True),
    (4, "SRV-EDGE-02", "Edge Compute Node, fanless", 1, False),
    (5, "SRV-R740-01", "Rack Server R740, 2x Xeon Silver, 128 GB", 1, True),
    (6, "STO-NAS-24T", "NAS Appliance 24 TB, 4-bay", 4, True),
    (7, "SUP-PRM-1Y", "Premium Support, 1 year, 24x7", 5, True),
    (8, "SVC-INST-DAY", "On-site Installation, per day", 5, True),
    (9, "SW-ERP-ENT", "ERP Suite Enterprise License (per named user, annual)", 2, True),
    (10, "UPS-3KVA-RM", "UPS 3 kVA Rack-mount, Line-interactive", 7, False),
]

# (id, name, valid_from, valid_to, is_active). Dates keep each validity stable until 2029-12-31.
PRICE_BOOKS: list[tuple[int, str, date, date | None, bool]] = [
    (1, "Standard", date(2026, 1, 1), None, True),
    (2, "List 2025", date(2025, 1, 1), date(2025, 12, 31), True),
    (3, "List 2030", date(2030, 1, 1), None, True),
    (4, "Partner (retired)", date(2024, 1, 1), None, False),
    (5, "QA display cases", date(2026, 1, 1), None, True),
    (6, "Distributor", date(2026, 1, 1), None, True),
]

# (code, name, minor_units)
CURRENCIES: list[tuple[str, str, int]] = [
    ("EUR", "Euro", 2),
    ("GBP", "Pound sterling", 2),
    ("JPY", "Japanese yen", 0),
    ("USD", "US dollar", 2),
]

# (id, price_book_id, product_id, currency, list_price, is_active). Distributor (6) has none.
PRICES: list[tuple[int, int, int, str, Decimal, bool]] = [
    (1, 1, 1, "USD", Decimal("129.9000"), True),
    (2, 1, 2, "GBP", Decimal("899.0000"), True),
    (3, 1, 3, "USD", Decimal("2399.9900"), True),
    (4, 1, 4, "EUR", Decimal("745.2500"), True),
    (5, 1, 5, "USD", Decimal("1250.0000"), True),
    (6, 1, 6, "EUR", Decimal("3150.4950"), True),
    (7, 1, 7, "USD", Decimal("499.0000"), True),
    (8, 1, 8, "JPY", Decimal("150000.0000"), True),
    (9, 1, 9, "USD", Decimal("1890.0000"), True),
    (10, 1, 10, "USD", Decimal("1249.9900"), True),
    (11, 1, 5, "EUR", Decimal("1150.0000"), False),
    (12, 5, 1, "USD", Decimal("0.0050"), True),
    (13, 5, 2, "USD", Decimal("0.0049"), True),
    (14, 5, 3, "JPY", Decimal("1234.5000"), True),
    (15, 5, 5, "USD", Decimal("99999999999999.9999"), True),
    (16, 5, 7, "GBP", Decimal("0.0000"), True),
    (17, 2, 3, "USD", Decimal("2299.0000"), True),
    (18, 2, 5, "USD", Decimal("1199.0000"), True),
    (19, 3, 5, "USD", Decimal("1299.0000"), True),
    (20, 4, 5, "USD", Decimal("999.0000"), True),
]


def seed(session: Session, *, reset: bool = False, empty: bool = False) -> None:
    now = utcnow()
    if reset:
        session.execute(delete(PriceBookEntry))  # first: it refers to books and products
        session.execute(delete(ProductChange))
        session.execute(delete(PriceBook))
        session.execute(delete(Product))
        session.execute(delete(Category))
        session.flush()

    for code, name, minor_units in CURRENCIES:
        currency = session.get(Currency, code)
        if currency is None:
            session.add(Currency(code=code, name=name, minor_units=minor_units))
        else:
            currency.name, currency.minor_units = name, minor_units

    for cid, name in CATEGORIES:
        if session.get(Category, cid) is None:
            session.add(Category(id=cid, name=name, is_active=True, created_at=now, updated_at=now))
    session.flush()

    if not empty:
        for pid, sku, name, cat_id, active in PRODUCTS:
            if session.get(Product, pid) is None:
                session.add(
                    Product(
                        id=pid,
                        sku=sku,
                        name=name,
                        category_id=cat_id,
                        is_active=active,
                        created_at=now,
                        updated_at=now,
                        deactivated_at=None if active else now,
                    )
                )
        for bid, name, valid_from, valid_to, active in PRICE_BOOKS:
            if session.get(PriceBook, bid) is None:
                session.add(
                    PriceBook(
                        id=bid,
                        name=name,
                        valid_from=valid_from,
                        valid_to=valid_to,
                        is_active=active,
                        created_at=now,
                        updated_at=now,
                        deactivated_at=None if active else now,
                    )
                )
        session.flush()  # currencies, products and books must exist before their prices
        for eid, bid, pid, code, list_price, active in PRICES:
            if session.get(PriceBookEntry, eid) is None:
                session.add(
                    PriceBookEntry(
                        id=eid,
                        price_book_id=bid,
                        product_id=pid,
                        currency=code,
                        list_price=list_price,
                        is_active=active,
                        created_at=now,
                        updated_at=now,
                        deactivated_at=None if active else now,
                    )
                )
    if session.get_bind().dialect.name == "postgresql":
        _fix_sequences(session)
    session.commit()


def _fix_sequences(session: Session) -> None:
    """Rows are inserted with fixed ids, so move each id sequence past MAX(id) (Postgres only)."""
    for table in ("categories", "products", "price_books", "price_book_entries"):
        seq = f"pg_get_serial_sequence('{table}', 'id')"
        session.execute(
            text(
                f"SELECT CASE WHEN (SELECT MAX(id) FROM {table}) IS NULL "
                f"THEN setval({seq}, 1, false) "
                f"ELSE setval({seq}, (SELECT MAX(id) FROM {table})) END"
            )
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed the CPQ catalog, price books and prices.")
    parser.add_argument(
        "--reset", action="store_true", help="delete catalog, price book and price rows first"
    )
    parser.add_argument(
        "--empty",
        action="store_true",
        help="categories and currencies only: no products, price books or prices",
    )
    args = parser.parse_args()
    with SessionLocal() as session:
        seed(session, reset=args.reset, empty=args.empty)
    print(f"Seeded (reset={args.reset}, empty={args.empty}).")


if __name__ == "__main__":
    main()
