"""Seed catalog data. Usage: uv run python -m app.seed [--reset] [--empty]

--reset deletes all catalog rows and reloads them (dev/QA only).
--empty loads categories but no products.
Without --reset only missing rows are inserted (idempotent).
"""

import argparse

from sqlalchemy import delete, text
from sqlalchemy.orm import Session

from app.catalog.models import Category, Product, ProductChange, utcnow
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


def seed(session: Session, *, reset: bool = False, empty: bool = False) -> None:
    now = utcnow()
    if reset:
        session.execute(delete(ProductChange))
        session.execute(delete(Product))
        session.execute(delete(Category))
        session.flush()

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
    if session.get_bind().dialect.name == "postgresql":
        _fix_sequences(session)
    session.commit()


def _fix_sequences(session: Session) -> None:
    """Rows are inserted with fixed ids, so move each id sequence past MAX(id) (Postgres only)."""
    for table in ("categories", "products"):
        seq = f"pg_get_serial_sequence('{table}', 'id')"
        session.execute(
            text(
                f"SELECT CASE WHEN (SELECT MAX(id) FROM {table}) IS NULL "
                f"THEN setval({seq}, 1, false) "
                f"ELSE setval({seq}, (SELECT MAX(id) FROM {table})) END"
            )
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed the CPQ catalog.")
    parser.add_argument("--reset", action="store_true", help="delete catalog rows first")
    parser.add_argument("--empty", action="store_true", help="categories only, no products")
    args = parser.parse_args()
    with SessionLocal() as session:
        seed(session, reset=args.reset, empty=args.empty)
    print(f"Seeded (reset={args.reset}, empty={args.empty}).")


if __name__ == "__main__":
    main()
