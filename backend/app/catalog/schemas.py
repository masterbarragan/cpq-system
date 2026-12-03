from datetime import UTC, datetime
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
)
from pydantic_core import PydanticCustomError

from app.catalog.rules import (
    NAME_INVALID_MESSAGE,
    NAME_MAX_LENGTH,
    NAME_REQUIRED_MESSAGE,
    NAME_TOO_LONG_MESSAGE,
    SKU_MESSAGE,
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


class CategoryList(BaseModel):
    items: list[CategoryRef]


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


class ErrorItem(BaseModel):
    loc: list[str | int]
    msg: str
    type: str


class ErrorResponse(BaseModel):
    """Error body (FastAPI `detail[]` shape): each item has only loc, msg and type."""

    detail: list[ErrorItem]
