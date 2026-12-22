"""The money-type guard (spike 014 Q4): no float, and money only through `app.money.Money`."""

from sqlalchemy import Float, MetaData, Numeric
from sqlalchemy.types import TypeDecorator, TypeEngine

from app.money import Money


def _layers(t: TypeEngine) -> list[TypeEngine]:
    """The type, every TypeDecorator impl under it, and every with_variant() alternative."""
    seen: list[TypeEngine] = []
    stack = [t]
    while stack:
        cur = stack.pop()
        seen.append(cur)
        if isinstance(cur, TypeDecorator):
            stack.append(cur.impl_instance)
        stack.extend(getattr(cur, "_variant_mapping", {}).values())
    return seen


def money_type_problems(metadata: MetaData) -> list[str]:
    bad: list[str] = []
    for table in metadata.tables.values():
        for col in table.columns:
            layers, where = _layers(col.type), f"{table.name}.{col.name}"
            for t in layers:
                if isinstance(t, Float):  # Float, REAL, DOUBLE, DOUBLE_PRECISION
                    bad.append(f"{where}: float type {t!r}")
                elif isinstance(t, Numeric) and (t.precision, t.scale) != (18, 4):
                    bad.append(f"{where}: Numeric({t.precision}, {t.scale})")
            # plain Numeric(18, 4) is lossy on SQLite: any Numeric must be reached through Money
            if any(isinstance(t, Numeric) for t in layers) and not isinstance(col.type, Money):
                bad.append(f"{where}: Numeric must be the Money type, got {col.type!r}")
    return bad
