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
    field_validator,
    model_validator,
)
from pydantic_core import PydanticCustomError

from app.catalog.rules import (
    CATEGORY_NAME_MAX_LENGTH,
    CATEGORY_NAME_TOO_LONG_MESSAGE,
    NAME_INVALID_MESSAGE,
    NAME_MAX_LENGTH,
    NAME_REQUIRED_MESSAGE,
    NAME_TOO_LONG_MESSAGE,
    SKU_MESSAGE,
    Validity,
    has_invalid_name_chars,
    is_valid_sku,
)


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


class PriceBookList(BaseModel):
    items: list[PriceBookOut]
    total: int


def _clean_category_name(value: str) -> str:
    value = value.strip()
    if not value:
        raise PydanticCustomError("value_error", NAME_REQUIRED_MESSAGE)
    if has_invalid_name_chars(value):
        raise PydanticCustomError("value_error", NAME_INVALID_MESSAGE)
    if len(value) > CATEGORY_NAME_MAX_LENGTH:
        raise PydanticCustomError("value_error", CATEGORY_NAME_TOO_LONG_MESSAGE)
    return value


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
