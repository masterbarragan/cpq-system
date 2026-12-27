"""Catalog validation rules shared by the product slices (004 create, 005 edit).

The SKU rule is the contract regex ``^(?=.{3,20}$)[A-Z0-9]+(?:-[A-Z0-9]+)*$``, implemented as a
length check plus ``re.fullmatch`` so it is strict: ``$`` can not match before a trailing newline,
and ``[A-Z0-9]`` is explicit, so non-ASCII letters and digits (``isdigit``, ``isalnum``) never pass.
"""

import re
import unicodedata
from datetime import date
from typing import Literal

SKU_MIN_LENGTH = 3
SKU_MAX_LENGTH = 20
NAME_MAX_LENGTH = 120

SKU_MESSAGE = "SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups"
NAME_REQUIRED_MESSAGE = "Name is required"
NAME_INVALID_MESSAGE = "Name contains invalid characters"
NAME_TOO_LONG_MESSAGE = "At most 120 characters"
UNKNOWN_CATEGORY_MESSAGE = "Unknown category"

_SKU_GROUPS = re.compile(r"[A-Z0-9]+(?:-[A-Z0-9]+)*")


def is_valid_sku(value: str) -> bool:
    """True when `value` obeys the SKU rule. Never transforms the value."""
    return (
        SKU_MIN_LENGTH <= len(value) <= SKU_MAX_LENGTH and _SKU_GROUPS.fullmatch(value) is not None
    )


def duplicate_sku_message(sku: str) -> str:
    return f"SKU {sku} already exists"


def has_invalid_name_chars(value: str) -> bool:
    """True for control characters (category Cc, e.g. NUL, tab, newline) and lone surrogates (Cs).

    Ordinary Unicode (accents, emoji, ZWJ sequences, other format characters) is allowed.
    """
    return any(unicodedata.category(ch) in ("Cc", "Cs") for ch in value)


# --- Categories (slice 007) ---

CATEGORY_NAME_MAX_LENGTH = 60
CATEGORY_NAME_TOO_LONG_MESSAGE = "At most 60 characters"
INACTIVE_CATEGORY_MESSAGE = "Category is inactive"


def duplicate_category_message(name: str) -> str:
    return f"Category {name} already exists"


def category_state_message(name: str, state: str) -> str:
    """`state` is "active" or "inactive": the state the category is already in."""
    return f"Category {name} is already {state}"


def category_not_found_message(category_id: int) -> str:
    return f"Category {category_id} not found"


def product_state_message(sku: str, state: str) -> str:
    """`state` is "active" or "inactive": the state the product is already in."""
    return f"Product {sku} is already {state}"


def product_not_found_message(product_id: int) -> str:
    return f"Product {product_id} not found"


# --- Price books (slice 015) ---

Validity = Literal["current", "upcoming", "expired"]


def price_book_validity(valid_from: date, valid_to: date | None, today: date) -> Validity:
    """Where `today` falls against a book's dates, both inclusive; `valid_to` None is open-ended."""
    if today < valid_from:
        return "upcoming"
    if valid_to is not None and today > valid_to:
        return "expired"
    return "current"


def price_book_not_found_message(price_book_id: int) -> str:
    return f"Price book {price_book_id} not found"


def price_book_state_message(name: str, state: str) -> str:
    """`state` is "active" or "inactive": the state the price book is already in."""
    return f"Price book {name} is already {state}"


# --- Price books: create (slice 016) ---

PRICE_BOOK_NAME_MAX_LENGTH = 60
PRICE_BOOK_NAME_TOO_LONG_MESSAGE = "At most 60 characters"
VALID_FROM_REQUIRED_MESSAGE = "Valid from is required"
DATE_FORMAT_MESSAGE = "Enter a date as YYYY-MM-DD"
DATE_ORDER_MESSAGE = "Valid to must be on or after valid from"
# The same rule, worded for the edit of `valid_from` alone (slice 021).
DATE_ORDER_FROM_MESSAGE = "Valid from must be on or before valid to"

# Explicit [0-9] (\d matches non-ASCII digits) and fullmatch ($ allows a trailing newline).
_ISO_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")


def parse_iso_date(value: object) -> date | None:
    """The date when `value` is a string of exactly ``YYYY-MM-DD`` naming a real calendar day,
    otherwise None."""
    if not isinstance(value, str) or _ISO_DATE.fullmatch(value) is None:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def duplicate_price_book_message(name: str) -> str:
    return f"Price book {name} already exists"


# --- Prices (slice 018) ---

UNKNOWN_PRODUCT_MESSAGE = "Unknown product"
INACTIVE_PRODUCT_MESSAGE = "Product is inactive"
UNSUPPORTED_CURRENCY_MESSAGE = "Unsupported currency"


def price_not_found_message(price_id: int, price_book_id: int) -> str:
    return f"Price {price_id} not found in price book {price_book_id}"


def price_state_message(sku: str, currency: str, state: str) -> str:
    """`state` is "active" or "inactive": the state the price is already in."""
    return f"Price for {sku} in {currency} is already {state}"


def inactive_product_message(sku: str) -> str:
    """Refusal to reactivate a price of an inactive product (slice 020)."""
    return f"Product {sku} is inactive"


def duplicate_price_message(sku: str, currency: str, is_active: bool) -> str:
    """`is_active` is the state of the price that already exists."""
    if is_active:
        return f"{sku} already has a price in {currency} in this price book"
    return (
        f"{sku} already has an inactive price in {currency} in this price book. "
        "Reactivate it instead."
    )
