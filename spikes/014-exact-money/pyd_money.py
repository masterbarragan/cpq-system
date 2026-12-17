"""Q7: one reusable Pydantic type for request and response."""
import re
from decimal import Decimal, localcontext
from typing import Annotated, Any

from pydantic import WithJsonSchema, BaseModel, BeforeValidator, ConfigDict, Field, PlainSerializer, model_validator
from pydantic_core import PydanticCustomError

_SCALE = Decimal("0.0001")
_FORMAT = re.compile(r"^(-?)([0-9]+)(?:\.([0-9]+))?$")  # [0-9], not \d: \d matches Arabic-Indic digits


def _err(msg: str) -> PydanticCustomError:
    return PydanticCustomError("value_error", msg)  # msg without pydantic's "Value error, " prefix


def parse_price(v: Any) -> Decimal:
    if v is None or v == "":
        raise _err("Price is required")
    if not isinstance(v, str):  # int, float, bool, list, dict ... (JSON number arrives as int/float)
        raise _err('Price must be a string, e.g. "1249.99"')
    m = _FORMAT.match(v)
    if v.startswith("-") and (m is None or Decimal(v) != 0):  # negative first (spec 018 order)
        if m is not None:
            raise _err("Price cannot be negative")
    if m is None:
        raise _err("Enter a number, e.g. 1249.99")
    sign, int_part, frac = m.group(1), m.group(2), m.group(3) or ""
    if sign and (int_part.strip("0") or frac.strip("0")):
        raise _err("Price cannot be negative")
    if len(frac) > 4:
        raise _err("At most 4 decimal places")
    if len(int_part.lstrip("0")) > 14:
        raise _err("At most 14 digits before the decimal point")
    with localcontext() as ctx:
        ctx.prec = 40
        return (Decimal(int_part) + Decimal("0." + (frac or "0"))).quantize(_SCALE)  # never negative zero


def money_str(d: Decimal) -> str:
    with localcontext() as ctx:
        ctx.prec = 40
        q = d.quantize(_SCALE)
    return format(abs(q) if q == 0 else q, "f")


# Response/read side: any Decimal -> plain 4-decimal string. Request side: parse_price.
MoneyOut = Annotated[Decimal, PlainSerializer(money_str, return_type=str, when_used="always")]
PriceIn = Annotated[MoneyOut, BeforeValidator(parse_price), WithJsonSchema({"type": "string", "pattern": "^[0-9]{1,14}(\\.[0-9]{1,4})?$", "examples": ["1249.99"]})]


class RequestBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="before")
    @classmethod
    def _missing_price_is_required(cls, data: Any) -> Any:
        # a missing key must go through the validator too, so it says "Price is required"
        if isinstance(data, dict) and "list_price" in cls.model_fields and "list_price" not in data:
            return {**data, "list_price": None}
        return data
