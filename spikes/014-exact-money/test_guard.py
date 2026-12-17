import sqlalchemy as sa
from sqlalchemy.types import TypeDecorator
from guard import money_type_problems
from models import Base
from money import Money

def md(coltype):
    m = sa.MetaData(); sa.Table("t", m, sa.Column("id", sa.Integer, primary_key=True), sa.Column("v", coltype)); return m

class WrapsFloat(TypeDecorator):
    impl = sa.Float; cache_ok = True
class WrapsNum102(TypeDecorator):
    impl = sa.Numeric(10, 2); cache_ok = True

def test_real_models_pass():            assert money_type_problems(Base.metadata) == []
def test_money_passes():                assert money_type_problems(md(Money())) == []
def test_float_caught():                assert money_type_problems(md(sa.Float())) != []
def test_real_caught():                 assert money_type_problems(md(sa.REAL())) != []
def test_double_caught():               assert money_type_problems(md(sa.Double())) != []
def test_double_precision_caught():     assert money_type_problems(md(sa.DOUBLE_PRECISION())) != []
def test_numeric_10_2_caught():         assert "Numeric(10, 2)" in money_type_problems(md(sa.Numeric(10, 2)))[0]
def test_decimal_10_2_caught():         assert money_type_problems(md(sa.DECIMAL(10, 2))) != []
def test_plain_numeric_18_4_caught():   assert "must be the Money type" in money_type_problems(md(sa.Numeric(18, 4)))[0]
def test_variant_plain_caught():        assert money_type_problems(md(sa.Numeric(18, 4).with_variant(sa.String(24), "sqlite"))) != []
def test_variant_float_caught():        assert money_type_problems(md(sa.String(5).with_variant(sa.Float(), "sqlite"))) != []
def test_decorator_wrapping_float():    assert money_type_problems(md(WrapsFloat())) != []
def test_decorator_wrapping_10_2():     assert money_type_problems(md(WrapsNum102())) != []
def test_old_guard_is_blind_to_money():
    # the CURRENT guard (isinstance Float/Numeric on col.type) does not see inside a TypeDecorator
    t = md(WrapsFloat()).tables["t"].c.v.type
    assert not isinstance(t, sa.Float) and not isinstance(t, sa.Numeric)
    assert not isinstance(Money(), sa.Numeric)
def test_non_money_columns_ignored(): assert money_type_problems(md(sa.String(5))) == []
