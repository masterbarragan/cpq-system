"""Spike 014 prototype: option B (TypeDecorator) and option C (with_variant). Throwaway."""
from __future__ import annotations

import re
from decimal import Decimal, localcontext
from typing import Any

import sqlalchemy as sa
from sqlalchemy.types import TypeDecorator

SCALE = Decimal("0.0001")
MAX_ABS = Decimal(10) ** 14  # 14 integer digits
_PLAIN = re.compile(r"^\d{1,14}\.\d{4}$")


class Money(TypeDecorator[Decimal]):
    """Numeric(18, 4) on Postgres, exact 'ddd.dddd' TEXT on SQLite. Python side: Decimal."""

    impl = sa.Numeric(18, 4, asdecimal=True)
    cache_ok = True

    def load_dialect_impl(self, dialect: Any) -> Any:
        if dialect.name == "sqlite":
            return dialect.type_descriptor(sa.String(24))
        return dialect.type_descriptor(self.impl)

    def process_bind_param(self, value: Any, dialect: Any) -> Any:
        if value is None:
            return None
        if not isinstance(value, Decimal):  # float/int/str: never silently accepted
            raise TypeError(f"Money needs Decimal, got {type(value).__name__}")
        with localcontext() as ctx:
            ctx.prec = 40
            q = value.quantize(SCALE)  # ROUND_HALF_EVEN by default: so refuse to round at all
            if q != value or not value.is_finite() or abs(q) >= MAX_ABS:
                raise ValueError(f"not representable as Numeric(18,4): {value}")
        return format(q, "f") if dialect.name == "sqlite" else q

    def process_result_value(self, value: Any, dialect: Any) -> Decimal | None:
        if value is None:
            return None
        return Decimal(value) if isinstance(value, str) else value


# Option C: plain Numeric + sqlite variant, no conversion
MoneyC = sa.Numeric(18, 4).with_variant(sa.String(24), "sqlite")
