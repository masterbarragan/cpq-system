"""Proposed replacement of backend/tests/test_db_config.py::test_money_type_guard body (as a function)."""
from sqlalchemy import Float, MetaData, Numeric
from sqlalchemy.types import TypeDecorator, TypeEngine
from money import Money   # real app: from app.money import Money


def _layers(t: TypeEngine):
    """The type, every TypeDecorator impl underneath it, and every with_variant() alternative."""
    seen = []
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
            layers = _layers(col.type)
            where = f"{table.name}.{col.name}"
            for t in layers:
                if isinstance(t, Float):
                    bad.append(f"{where}: float type {t!r}")
                elif isinstance(t, Numeric) and (t.precision, t.scale) != (18, 4):
                    bad.append(f"{where}: Numeric({t.precision}, {t.scale})")
            # any Numeric anywhere in the stack must be reached through Money (plain Numeric(18,4)
            # is lossy on SQLite)
            if any(isinstance(t, Numeric) for t in layers) and not isinstance(col.type, Money):
                bad.append(f"{where}: Numeric must be the Money type, got {col.type!r}")
    return bad
