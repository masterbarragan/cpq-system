"""Catalog validation rules shared by the product slices (004 create, 005 edit).

The SKU rule is the contract regex ``^(?=.{3,20}$)[A-Z0-9]+(?:-[A-Z0-9]+)*$``, implemented as a
length check plus ``re.fullmatch`` so it is strict: ``$`` can not match before a trailing newline,
and ``[A-Z0-9]`` is explicit, so non-ASCII letters and digits (``isdigit``, ``isalnum``) never pass.
"""

import re
import unicodedata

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
