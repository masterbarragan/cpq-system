"""Exact money (spike 014): NUMERIC(18, 4) on Postgres, canonical 'ddd.dddd' text (VARCHAR(24))
on SQLite, whose NUMERIC is a float. Python side is always `Decimal`; JSON side is a string.

On SQLite only `=` is safe on a `Money` column: never filter by range, order or aggregate it in
SQL (text semantics). Load the rows and work with the `Decimal`s in Python.

Migrations never import this module: they spell the column type out (frozen).
"""

from decimal import ROUND_HALF_UP, Decimal, localcontext
from typing import Annotated, Any

import sqlalchemy as sa
from pydantic import PlainSerializer
from sqlalchemy.types import TypeDecorator

SCALE = Decimal("0.0001")
MAX_ABS = Decimal(10) ** 14  # 14 integer digits


class Money(TypeDecorator[Decimal]):
    """Accepts only a `Decimal` that fits NUMERIC(18, 4) as it is: nothing is rounded on write."""

    impl = sa.Numeric(18, 4, asdecimal=True)
    cache_ok = True

    def load_dialect_impl(self, dialect: Any) -> Any:
        if dialect.name == "sqlite":
            return dialect.type_descriptor(sa.String(24))
        return dialect.type_descriptor(self.impl)

    def process_bind_param(self, value: Any, dialect: Any) -> Any:
        if value is None:
            return None
        if not isinstance(value, Decimal):  # never float, int or str
            raise TypeError(f"Money needs Decimal, got {type(value).__name__}")
        if not value.is_finite() or abs(value) >= MAX_ABS:
            raise ValueError(f"not representable as Numeric(18, 4): {value}")
        with localcontext() as ctx:
            ctx.prec = 40
            quantized = value.quantize(SCALE)
        if quantized != value:
            raise ValueError(f"not representable as Numeric(18, 4): {value}")
        if quantized == 0:
            quantized = abs(quantized)  # no negative zero
        return format(quantized, "f") if dialect.name == "sqlite" else quantized

    def process_result_value(self, value: Any, dialect: Any) -> Decimal | None:
        if value is None:
            return None
        return Decimal(value) if isinstance(value, str) else value


def money_str(value: Decimal) -> str:
    """Plain notation with 4 decimals: never "1E+3" or "-0.0000".

    For stored values, which have at most 4 decimals. It would round a longer computed value, so
    do not use it for the pricing engine's full-precision steps.
    """
    with localcontext() as ctx:
        ctx.prec = 40
        quantized = value.quantize(SCALE, rounding=ROUND_HALF_UP)
    return format(abs(quantized) if quantized == 0 else quantized, "f")


# Response type for money: always a JSON string.
MoneyOut = Annotated[Decimal, PlainSerializer(money_str, return_type=str, when_used="always")]
