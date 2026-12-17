"""Q1 / option A: plain Numeric(18,4) on SQLite."""
import warnings
from decimal import Decimal
import sqlalchemy as sa

VALUES = ["0.0000","0.0049","0.0050","7.5000","12.3456","129.9000","1234.5000","3150.4950","150000.0000","99999999999999.9999"]
md = sa.MetaData()
t = sa.Table("p", md, sa.Column("id", sa.Integer, primary_key=True), sa.Column("v", sa.Numeric(18, 4)))
e = sa.create_engine("sqlite://")
md.create_all(e)
with warnings.catch_warnings(record=True) as w:
    warnings.simplefilter("always")
    with e.begin() as c:
        for i, v in enumerate(VALUES, 1):
            c.execute(t.insert().values(id=i, v=Decimal(v)))
    print("warnings:", sorted({str(x.message)[:140] for x in w}))
with e.connect() as c:
    raw = c.exec_driver_sql("select id, typeof(v), v from p order by id").all()
    back = c.execute(sa.select(t.c.v).order_by(t.c.id)).scalars().all()
for v, r, b in zip(VALUES, raw, back):
    print(f"{v:>22} typeof={r[1]:5} raw={r[2]!r:24} back={b!r:36} exact={str(b)==v or b==Decimal(v)}")
print(sa.__version__)
