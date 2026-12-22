"""Slice 017 / spike 014: the `Money` column type, `MoneyOut`, the money-type guard and the rule
that migrations are frozen."""

from decimal import Decimal

import pytest
import sqlalchemy as sa
from pydantic import TypeAdapter
from sqlalchemy.exc import StatementError
from sqlalchemy.types import TypeDecorator

from app.money import Money, MoneyOut, money_str
from tests.conftest import BACKEND_DIR
from tests.money_guard import money_type_problems


def _table(column_type: object) -> sa.MetaData:
    metadata = sa.MetaData()
    sa.Table("t", metadata, sa.Column("amount", column_type))
    return metadata


class _FloatDecorator(TypeDecorator):
    impl = sa.Float
    cache_ok = True


class _NarrowDecorator(TypeDecorator):
    impl = sa.Numeric(10, 2)
    cache_ok = True


@pytest.mark.parametrize(
    "column_type",
    [
        sa.Float(),
        sa.REAL(),
        sa.Double(),
        sa.DOUBLE_PRECISION(),
        sa.Numeric(10, 2),
        sa.DECIMAL(10, 2),
        sa.Numeric(18, 4),  # right size, but lossy on SQLite
        sa.Numeric(18, 4).with_variant(sa.String(24), "sqlite"),  # migration form, not for models
        sa.String(24).with_variant(sa.Float(), "postgresql"),
        Money().with_variant(sa.Float(), "postgresql"),
        _FloatDecorator(),
        _NarrowDecorator(),
    ],
    ids=repr,
)
def test_guard_rejects(column_type: object) -> None:
    problems = money_type_problems(_table(column_type))
    assert problems and all(p.startswith("t.amount: ") for p in problems)


@pytest.mark.parametrize("column_type", [Money(), sa.Integer(), sa.String(24)], ids=repr)
def test_guard_accepts(column_type: object) -> None:
    assert money_type_problems(_table(column_type)) == []


def test_no_migration_imports_the_money_type() -> None:
    files = sorted((BACKEND_DIR / "alembic" / "versions").glob("*.py"))
    assert files
    for path in files:
        source = path.read_text(encoding="utf-8")
        for forbidden in ("app.money", "from app import money", "money.Money(", "Money("):
            assert forbidden not in source, f"{path.name} contains {forbidden!r}"


VALUES = [
    "0.0000",
    "0.0049",
    "0.0050",
    "7.5000",
    "129.9000",
    "1234.5000",
    "3150.4950",
    "150000.0000",
    "1234567890123.4567",
    "99999999999999.9998",
    "99999999999999.9999",
]


@pytest.fixture
def money_table():
    metadata = sa.MetaData()
    table = sa.Table(
        "t", metadata, sa.Column("id", sa.Integer, primary_key=True), sa.Column("p", Money())
    )
    engine = sa.create_engine("sqlite://")
    metadata.create_all(engine)
    with engine.connect() as conn:
        yield conn, table
    engine.dispose()


@pytest.mark.parametrize("value", VALUES)
def test_money_round_trip_is_exact_on_sqlite(money_table, value: str) -> None:
    conn, table = money_table
    conn.execute(table.insert().values(id=1, p=Decimal(value)))
    raw = conn.execute(sa.text("SELECT p, typeof(p) FROM t")).one()
    assert tuple(raw) == (value, "text")
    back = conn.execute(sa.select(table.c.p)).scalar_one()
    assert isinstance(back, Decimal) and str(back) == value


@pytest.mark.parametrize(
    ("value", "stored"),
    [
        (Decimal("-0"), "0.0000"),
        (Decimal("-0.0000"), "0.0000"),
        (Decimal("7.5"), "7.5000"),
        (Decimal("1E+3"), "1000.0000"),
        (Decimal("1.50000000"), "1.5000"),
    ],
)
def test_money_writes_canonical_text(money_table, value: Decimal, stored: str) -> None:
    conn, table = money_table
    conn.execute(table.insert().values(id=1, p=value))
    assert conn.execute(sa.text("SELECT p FROM t")).scalar_one() == stored


def test_money_null_stays_null(money_table) -> None:
    conn, table = money_table
    conn.execute(table.insert().values(id=1, p=None))
    assert conn.execute(sa.select(table.c.p)).scalar_one() is None


@pytest.mark.parametrize(
    "value",
    [
        1249.99,
        "1.0000",
        5,
        Decimal("1.00001"),  # would need rounding
        Decimal("100000000000000"),  # 15 integer digits
        Decimal("1E+50"),
        Decimal("NaN"),
        Decimal("Infinity"),
    ],
    ids=repr,
)
def test_money_refuses_to_write(money_table, value: object) -> None:
    conn, table = money_table
    with pytest.raises(StatementError) as exc:
        conn.execute(table.insert().values(id=1, p=value))
    assert isinstance(exc.value.orig, TypeError | ValueError)
    assert conn.execute(sa.text("SELECT COUNT(*) FROM t")).scalar_one() == 0


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("129.9000", "129.9000"),
        ("1.299E+2", "129.9000"),
        ("150000", "150000.0000"),
        ("1E+3", "1000.0000"),
        ("0E+2", "0.0000"),
        ("-0.0000", "0.0000"),
        ("99999999999999.9999", "99999999999999.9999"),
    ],
)
def test_money_out_is_a_plain_4_decimal_string(value: str, expected: str) -> None:
    assert money_str(Decimal(value)) == expected
    adapter = TypeAdapter(MoneyOut)
    assert adapter.dump_json(Decimal(value)) == f'"{expected}"'.encode()
    assert adapter.dump_python(Decimal(value)) == expected
