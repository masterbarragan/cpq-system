from datetime import UTC, date, datetime
from typing import Annotated

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    PlainSerializer,
    StrictBool,
    StrictInt,
    StrictStr,
    ValidationInfo,
    WrapValidator,
    field_validator,
    model_validator,
)
from pydantic_core import PydanticCustomError

from app.catalog.rules import (
    CATEGORY_NAME_MAX_LENGTH,
    CATEGORY_NAME_TOO_LONG_MESSAGE,
    DATE_FORMAT_MESSAGE,
    DATE_ORDER_FROM_MESSAGE,
    DATE_ORDER_MESSAGE,
    INACTIVE_PRODUCT_MESSAGE,
    NAME_INVALID_MESSAGE,
    NAME_MAX_LENGTH,
    NAME_REQUIRED_MESSAGE,
    NAME_TOO_LONG_MESSAGE,
    PRICE_BOOK_NAME_MAX_LENGTH,
    PRICE_BOOK_NAME_TOO_LONG_MESSAGE,
    SKU_MESSAGE,
    UNKNOWN_PRODUCT_MESSAGE,
    UNSUPPORTED_CURRENCY_MESSAGE,
    VALID_FROM_REQUIRED_MESSAGE,
    Validity,
    has_invalid_name_chars,
    is_valid_sku,
    parse_iso_date,
)
from app.money import MoneyOut
from app.schemas_money import PriceIn, PriceRequestBase


def _to_utc_z(value: datetime) -> str:
    if value.tzinfo is not None:
        value = value.astimezone(UTC).replace(tzinfo=None)
    return value.isoformat(timespec="seconds") + "Z"


UtcDatetime = Annotated[datetime, PlainSerializer(_to_utc_z, return_type=str)]


class CategoryRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sku: str
    name: str
    category: CategoryRef
    is_active: bool
    created_at: UtcDatetime
    updated_at: UtcDatetime
    deactivated_at: UtcDatetime | None


class ProductList(BaseModel):
    items: list[ProductOut]
    total: int


class ProductChangeOut(BaseModel):
    """One entry of a product's change log. Values are text: `is_active` is "true" / "false"."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    field: str
    old_value: str
    new_value: str
    changed_at: UtcDatetime


class ProductChangeList(BaseModel):
    items: list[ProductChangeOut]
    total: int


class CategoryOut(BaseModel):
    """A category as managed by slice 007. `product_count` counts active and inactive products."""

    id: int
    name: str
    is_active: bool
    product_count: int
    created_at: UtcDatetime
    updated_at: UtcDatetime
    deactivated_at: UtcDatetime | None


class CategoryList(BaseModel):
    items: list[CategoryOut]
    total: int


class PriceBookOut(BaseModel):
    """A price book (slice 015). `validity` is computed from today's UTC date, both dates
    inclusive, and does not depend on `is_active`."""

    id: int
    name: str
    valid_from: date
    valid_to: date | None
    validity: Validity
    is_active: bool
    created_at: UtcDatetime
    updated_at: UtcDatetime
    deactivated_at: UtcDatetime | None
    price_count: int = Field(description="All prices of the book, active and inactive.")


class PriceBookList(BaseModel):
    items: list[PriceBookOut]
    total: int


class CurrencyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    code: str
    name: str
    minor_units: int = Field(description="Decimals used to display an amount.")


class CurrencyList(BaseModel):
    items: list[CurrencyOut]
    total: int


class PriceProductRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sku: str
    name: str
    is_active: bool


class PriceOut(BaseModel):
    """A price of a price book (slice 017)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    price_book_id: int
    product: PriceProductRef
    currency: str
    list_price: MoneyOut = Field(description="Exact stored value, a string with 4 decimals.")
    is_active: bool
    created_at: UtcDatetime
    updated_at: UtcDatetime
    deactivated_at: UtcDatetime | None


class PriceList(BaseModel):
    items: list[PriceOut]
    total: int


class PriceCreate(PriceRequestBase):
    """Body of POST /api/price-books/{book_id}/prices. New prices are always active; extra fields
    are rejected.

    Validate with a context, so that unknown or inactive references are reported together with
    the other errors: `product_is_active(id)` (None when there is no such product) and
    `currencies` (the supported codes)."""

    model_config = ConfigDict(
        json_schema_extra={
            "examples": [{"product_id": 5, "currency": "GBP", "list_price": "1249.99"}]
        }
    )

    product_id: StrictInt = Field(description="An active product.")
    currency: StrictStr = Field(description="A code from GET /api/currencies, exactly as written.")
    list_price: PriceIn = Field(description="A string with at most 4 decimals, zero or more.")

    @field_validator("product_id")
    @classmethod
    def _check_product(cls, value: int, info: ValidationInfo) -> int:
        is_active = info.context["product_is_active"](value)
        if is_active is None:
            raise PydanticCustomError("value_error", UNKNOWN_PRODUCT_MESSAGE)
        if not is_active:
            raise PydanticCustomError("value_error", INACTIVE_PRODUCT_MESSAGE)
        return value

    @field_validator("currency")
    @classmethod
    def _check_currency(cls, value: str, info: ValidationInfo) -> str:
        if value not in info.context["currencies"]:
            raise PydanticCustomError("value_error", UNSUPPORTED_CURRENCY_MESSAGE)
        return value


# The route's body type: documented as `PriceCreate`, but handed over unvalidated, because the
# validation needs the database (see `service.validate_price_create`).
PriceCreateBody = Annotated[PriceCreate, WrapValidator(lambda value, _handler: value)]


class PriceUpdate(PriceRequestBase):
    """Body of PATCH /api/price-books/{book_id}/prices/{price_id}: only the list price can change;
    extra fields are rejected."""

    model_config = ConfigDict(json_schema_extra={"examples": [{"list_price": "1299.995"}]})

    list_price: PriceIn = Field(description="A string with at most 4 decimals, zero or more.")


def _clean_name(value: str, max_length: int, too_long_message: str) -> str:
    """Name rules shared by categories and price books: trimmed, required, no control
    characters, limited length."""
    value = value.strip()
    if not value:
        raise PydanticCustomError("value_error", NAME_REQUIRED_MESSAGE)
    if has_invalid_name_chars(value):
        raise PydanticCustomError("value_error", NAME_INVALID_MESSAGE)
    if len(value) > max_length:
        raise PydanticCustomError("value_error", too_long_message)
    return value


def _clean_category_name(value: str) -> str:
    return _clean_name(value, CATEGORY_NAME_MAX_LENGTH, CATEGORY_NAME_TOO_LONG_MESSAGE)


def _parse_date(value: object) -> date:
    parsed = parse_iso_date(value)
    if parsed is None:
        raise PydanticCustomError("value_error", DATE_FORMAT_MESSAGE)
    return parsed


class CategoryCreate(BaseModel):
    """Body of POST /api/categories. New categories are always active; extra fields are rejected."""

    model_config = ConfigDict(extra="forbid", json_schema_extra={"examples": [{"name": "Cabling"}]})

    name: StrictStr = Field(description="Trimmed; 1-60 characters; unique ignoring case.")

    @field_validator("name")
    @classmethod
    def _check_name(cls, value: str) -> str:
        return _clean_category_name(value)


class CategoryUpdate(BaseModel):
    """Body of PATCH /api/categories/{id}: only the name can change."""

    model_config = ConfigDict(extra="forbid", json_schema_extra={"examples": [{"name": "Cables"}]})

    name: StrictStr = Field(description="Trimmed; 1-60 characters; unique ignoring case.")

    @field_validator("name")
    @classmethod
    def _check_name(cls, value: str) -> str:
        return _clean_category_name(value)


def _check_order(valid_from: date | None, valid_to: date | None) -> None:
    """The date-order rule, reported on `valid_to`. A missing date can not break it."""
    if valid_from is not None and valid_to is not None and valid_to < valid_from:
        raise PydanticCustomError("value_error", DATE_ORDER_MESSAGE)


class _PriceBookFields(BaseModel):
    """Field rules shared by price book create (slice 016) and edit (slice 021)."""

    @field_validator("name", mode="before", check_fields=False)
    @classmethod
    def _require_name(cls, value: object) -> object:
        if value is None:
            raise PydanticCustomError("value_error", NAME_REQUIRED_MESSAGE)
        return value

    @field_validator("name", check_fields=False)
    @classmethod
    def _check_name(cls, value: str) -> str:
        return _clean_name(value, PRICE_BOOK_NAME_MAX_LENGTH, PRICE_BOOK_NAME_TOO_LONG_MESSAGE)

    @field_validator("valid_from", mode="before", check_fields=False)
    @classmethod
    def _check_valid_from(cls, value: object) -> date:
        if value is None:
            raise PydanticCustomError("value_error", VALID_FROM_REQUIRED_MESSAGE)
        return _parse_date(value)

    @field_validator("valid_to", mode="before", check_fields=False)
    @classmethod
    def _check_valid_to(cls, value: object) -> date | None:
        return None if value is None else _parse_date(value)


class PriceBookCreate(_PriceBookFields):
    """Body of POST /api/price-books. New price books are always active; extra fields are
    rejected."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "examples": [
                {"name": "Partner 2027", "valid_from": "2027-01-01", "valid_to": "2027-12-31"}
            ]
        },
    )

    name: StrictStr = Field(description="Trimmed; 1-60 characters; unique ignoring case.")
    valid_from: date = Field(description="First day, inclusive: YYYY-MM-DD.")
    valid_to: date | None = Field(
        default=None,
        description="Last day, inclusive: YYYY-MM-DD, on or after valid_from. "
        "Omitted or null: open-ended.",
    )

    @model_validator(mode="before")
    @classmethod
    def _missing_as_null(cls, data: object) -> object:
        """A missing required field gets the same message as a null one, not "Field required"."""
        if isinstance(data, dict):
            return {"name": None, "valid_from": None, **data}
        return data

    @field_validator("valid_to")
    @classmethod
    def _check_date_order(cls, value: date | None, info: ValidationInfo) -> date | None:
        # A field validator, not a model one: it is reported together with a bad name.
        # `info.data` has valid_from only when that field is itself valid.
        _check_order(info.data.get("valid_from"), value)
        return value


class PriceBookUpdate(_PriceBookFields):
    """Body of PATCH /api/price-books/{id}. All fields optional, at least one; unknown fields
    (is_active, id...) are rejected. Only `valid_to` may be null (open-ended).

    Validate with a context, so that the date order of the resulting dates is reported together
    with the other errors: `sent` (the keys of the body) and `stored` (the book's current
    `(valid_from, valid_to)`, or None when there is no such book)."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "examples": [
                {"name": "Distributor 2026", "valid_to": "2029-12-31"},
                {"valid_from": "2027-01-01"},
            ]
        },
    )

    # Default None means "not sent"; validators do not run on defaults.
    name: StrictStr = Field(default=None, description="Trimmed; 1-60 characters; unique.")  # type: ignore[assignment]
    valid_from: date = Field(default=None, description="First day, inclusive: YYYY-MM-DD.")  # type: ignore[assignment]
    valid_to: date | None = Field(
        default=None,
        description="Last day, inclusive: YYYY-MM-DD, on or after valid_from. "
        "Null: open-ended. Not sent: unchanged.",
    )

    @field_validator("valid_from")
    @classmethod
    def _check_against_stored_end(cls, value: date, info: ValidationInfo) -> date:
        # when valid_to is sent too, `_check_date_order` judges the pair
        stored = info.context["stored"]
        if "valid_to" not in info.context["sent"] and stored is not None:
            valid_to = stored[1]
            if valid_to is not None and value > valid_to:
                raise PydanticCustomError("value_error", DATE_ORDER_FROM_MESSAGE)
        return value

    @field_validator("valid_to")
    @classmethod
    def _check_date_order(cls, value: date | None, info: ValidationInfo) -> date | None:
        stored = info.context["stored"]
        if "valid_from" in info.context["sent"]:
            _check_order(info.data.get("valid_from"), value)
        elif stored is not None:
            _check_order(stored[0], value)
        return value

    @model_validator(mode="after")
    def _at_least_one(self) -> "PriceBookUpdate":
        if not self.model_fields_set:
            raise PydanticCustomError("value_error", "At least one field is required")
        return self


# Documented as `PriceBookUpdate`, handed over unvalidated like `PriceCreateBody`
# (see `service.validate_price_book_update`).
PriceBookUpdateBody = Annotated[PriceBookUpdate, WrapValidator(lambda value, _handler: value)]


class ProductCreate(BaseModel):
    """Body of POST /api/products. Strict: unknown fields and wrong types are rejected."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "examples": [
                {
                    "sku": "SRV-R750-01",
                    "name": "Rack Server R750, 2x Xeon Gold, 256 GB",
                    "category_id": 1,
                    "is_active": True,
                }
            ]
        },
    )

    sku: StrictStr = Field(description="3-20 chars, A-Z 0-9, single hyphens between groups.")
    name: StrictStr = Field(description="Trimmed; 1-120 characters.")
    category_id: StrictInt
    is_active: StrictBool = True

    @field_validator("sku")
    @classmethod
    def _check_sku(cls, value: str) -> str:
        if not is_valid_sku(value):
            raise PydanticCustomError("value_error", SKU_MESSAGE)
        return value

    @field_validator("name")
    @classmethod
    def _check_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise PydanticCustomError("value_error", NAME_REQUIRED_MESSAGE)
        if has_invalid_name_chars(value):
            raise PydanticCustomError("value_error", NAME_INVALID_MESSAGE)
        if len(value) > NAME_MAX_LENGTH:
            raise PydanticCustomError("value_error", NAME_TOO_LONG_MESSAGE)
        return value


class ProductUpdate(BaseModel):
    """Body of PATCH /api/products/{id}. All fields optional, at least one; unknown fields
    (is_active, id...) are rejected. The API never transforms the SKU."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={"examples": [{"name": "Rack Server R740xd", "category_id": 4}]},
    )

    # Default None means "not sent"; an explicit null fails the strict type.
    sku: StrictStr = Field(default=None, description="3-20 chars, A-Z 0-9, single hyphens.")  # type: ignore[assignment]
    name: StrictStr = Field(default=None, description="Trimmed; 1-120 characters.")  # type: ignore[assignment]
    category_id: StrictInt = Field(default=None)  # type: ignore[assignment]

    @field_validator("sku")
    @classmethod
    def _check_sku(cls, value: str) -> str:
        if not is_valid_sku(value):
            raise PydanticCustomError("value_error", SKU_MESSAGE)
        return value

    @field_validator("name")
    @classmethod
    def _check_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise PydanticCustomError("value_error", NAME_REQUIRED_MESSAGE)
        if has_invalid_name_chars(value):
            raise PydanticCustomError("value_error", NAME_INVALID_MESSAGE)
        if len(value) > NAME_MAX_LENGTH:
            raise PydanticCustomError("value_error", NAME_TOO_LONG_MESSAGE)
        return value

    @model_validator(mode="after")
    def _at_least_one(self) -> "ProductUpdate":
        if not self.model_fields_set:
            raise PydanticCustomError("value_error", "At least one field is required")
        return self


class ErrorItem(BaseModel):
    loc: list[str | int]
    msg: str
    type: str


class ErrorResponse(BaseModel):
    """Error body (FastAPI `detail[]` shape): each item has only loc, msg and type."""

    detail: list[ErrorItem]


class MessageResponse(BaseModel):
    """Error body with a plain string detail (404 not found, 409 wrong state)."""

    detail: str
