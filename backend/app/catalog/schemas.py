from datetime import UTC, datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, PlainSerializer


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
