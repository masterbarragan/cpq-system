"""Q2/Q3: compare options A-D round trip on SQLite and Postgres."""
import sys, warnings
from decimal import Decimal
import sqlalchemy as sa
from money import Money, MoneyC

VALUES = ["0.0000","0.0049","0.0050","7.5000","12.3456","129.9000","1234.5000","3150.4950","150000.0000","99999999999999.9999",
          "1234567890123.4567","12345678901234.5678","0.1000","99999999999999.9998","10000000000000.0001"]
URLS = {"sqlite": "sqlite://", "postgres": "postgresql+psycopg://postgres:spike@localhost:55432/spike"}

def run(dialect):
    e = sa.create_engine(URLS[dialect])
    md = sa.MetaData()
    tabs = {
      "A": sa.Table("a", md, sa.Column("id", sa.Integer, primary_key=True), sa.Column("v", sa.Numeric(18,4))),
      "B": sa.Table("b", md, sa.Column("id", sa.Integer, primary_key=True), sa.Column("v", Money())),
      "C": sa.Table("c", md, sa.Column("id", sa.Integer, primary_key=True), sa.Column("v", MoneyC)),
      "D": sa.Table("d", md, sa.Column("id", sa.Integer, primary_key=True), sa.Column("v", sa.BigInteger)),
    }
    md.drop_all(e); md.create_all(e)
    for name, t in tabs.items():
        bad = []; errs = None
        try:
            with e.begin() as c:
                for i, v in enumerate(VALUES, 1):
                    d = Decimal(v)
                    val = int(d.scaleb(4)) if name == "D" else d
                    c.execute(t.insert().values(id=i, v=val))
            with e.connect() as c:
                back = c.execute(sa.select(t.c.v).order_by(t.c.id)).scalars().all()
                typ = c.exec_driver_sql(f"select pg_typeof(v)::text from {t.name} limit 1").scalar() if dialect=="postgres" else c.exec_driver_sql(f"select typeof(v) from {t.name} limit 1").scalar()
            for v, b in zip(VALUES, back):
                bb = Decimal(b).scaleb(-4) if name == "D" else b
                if not isinstance(b, (Decimal,int)) or bb != Decimal(v) or (name!="D" and str(b) != v):
                    bad.append((v, repr(b)))
        except Exception as ex:
            errs = f"{type(ex).__name__}: {str(ex)[:110]}"
        print(f"[{dialect}] option {name}: stored typeof={typ if not errs else '-'} mismatches={bad} error={errs}")
    md.drop_all(e)

for d in sys.argv[1:] or ["sqlite", "postgres"]:
    run(d)
