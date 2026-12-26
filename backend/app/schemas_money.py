"""Money in request bodies (spike 014 Q7), shared by the price endpoints (slices 018 and 019).

`PriceIn` is the request type of `list_price`; responses use `MoneyOut` (`app.money`). The
messages are part of the API contract and are shared with the UI.
"""

import re
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, BeforeValidator, ConfigDict, WithJsonSchema, model_validator
from pydantic_core import PydanticCustomError

PRICE_REQUIRED_MESSAGE = "Price is required"
PRICE_NOT_STRING_MESSAGE = 'Price must be a string, e.g. "1249.99"'
PRICE_NEGATIVE_MESSAGE = "Price cannot be negative"
PRICE_FORMAT_MESSAGE = "Enter a number, e.g. 1249.99"
PRICE_DECIMALS_MESSAGE = "At most 4 decimal places"
PRICE_DIGITS_MESSAGE = "At most 14 digits before the decimal point"

MAX_DECIMALS = 4
MAX_INTEGER_DIGITS = 14

# Explicit [0-9] (\d matches non-ASCII digits); used with fullmatch ($ allows a trailing newline).
# No nested quantifiers, so matching is linear however long the input is.
_NUMBER = re.compile(r"(-?)([0-9]+)(?:\.([0-9]+))?")


def _error(message: str) -> PydanticCustomError:
    # not ValueError: that would prefix the message with "Value error, "
    return PydanticCustomError("value_error", message)


def parse_price(value: object) -> Decimal:
    """The non-negative price written in `value`, with exactly 4 decimals. Nothing is trimmed or
    rounded; "-0" is zero and leading zeros are dropped. The order of the checks is the contract."""
    if value is None or value == "":
        raise _error(PRICE_REQUIRED_MESSAGE)
    if not isinstance(value, str):
        raise _error(PRICE_NOT_STRING_MESSAGE)
    match = _NUMBER.fullmatch(value)
    if match is None:
        raise _error(PRICE_FORMAT_MESSAGE)
    sign, integer, fraction = match.group(1), match.group(2), match.group(3) or ""
    integer = integer.lstrip("0")
    if sign and (integer or fraction.strip("0")):
        raise _error(PRICE_NEGATIVE_MESSAGE)
    if len(fraction) > MAX_DECIMALS:
        raise _error(PRICE_DECIMALS_MESSAGE)
    if len(integer) > MAX_INTEGER_DIGITS:
        raise _error(PRICE_DIGITS_MESSAGE)
    # built from text: no arithmetic, so no context precision, and the sign is gone (never -0)
    return Decimal(f"{integer or '0'}.{fraction.ljust(MAX_DECIMALS, '0')}")


# The request schema: without it Swagger would offer a JSON number. The pattern documents the
# canonical form only; `parse_price` decides what is accepted.
PriceIn = Annotated[
    Decimal,
    BeforeValidator(parse_price),
    WithJsonSchema(
        {"type": "string", "pattern": r"^[0-9]{1,14}(\.[0-9]{1,4})?$", "examples": ["1249.99"]}
    ),
]


class PriceRequestBase(BaseModel):
    """Base of the request bodies that carry `list_price: PriceIn`: strict, and a missing
    `list_price` is "Price is required" like a null one, not "Field required"."""

    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="before")
    @classmethod
    def _missing_price_as_null(cls, data: object) -> object:
        if isinstance(data, dict):
            return {"list_price": None, **data}
        return data
