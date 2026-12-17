"""Q10: ORM seed (fixed ids, delete+reinsert = seed --reset) twice on both dialects."""
from decimal import Decimal
import sqlalchemy as sa
from sqlalchemy.orm import Session
from models import Base, Entry
PRICES = ["129.9000","899.0000","2399.9900","745.2500","1250.0000","1250.0000","3150.4950","499.0000","150000.0000","1890.0000","1249.9900",
          "0.0050","0.0049","1234.5000","99999999999999.9999","0.0000","7.5000","12.3456","1199.0000","0.1000"]
def seed(s, reset):
    if reset: s.execute(sa.delete(Entry))
    for i, p in enumerate(PRICES, 1):
        s.add(Entry(id=i, currency="USD", list_price=Decimal(p)))
    s.flush()
    if s.bind.dialect.name == "postgresql":
        s.execute(sa.text("select setval(pg_get_serial_sequence('price_book_entries','id'), (select max(id) from price_book_entries))"))
    s.commit()
for name, url, raw in [("sqlite","sqlite://", "select typeof(list_price), list_price from price_book_entries order by id"),
                       ("postgres","postgresql+psycopg://postgres:spike@localhost:55432/spike","select pg_typeof(list_price)::text, list_price::text from price_book_entries order by id")]:
    e = sa.create_engine(url); Base.metadata.drop_all(e); Base.metadata.create_all(e)
    for n in (1, 2, 3):
        with Session(e) as s: seed(s, reset=(n > 1))
    with Session(e) as s:
        rows = s.execute(sa.text(raw)).all()
        back = [str(x) for x in s.scalars(sa.select(Entry.list_price).order_by(Entry.id))]
        print(f"[{name}] rows={len(rows)} raw==expected: {[r[1] for r in rows]==PRICES} orm==expected: {back==PRICES} types={sorted({r[0] for r in rows})}")
        print("   id15:", rows[14], "id1:", rows[0])
        # float / str rejected, CHECK enforced
        for bad in (1249.99, "1.0000", Decimal("1.00001"), Decimal("-1.0000"), Decimal("100000000000000.0000"), Decimal("NaN")):
            try:
                with Session(e) as s2: s2.add(Entry(id=99, currency="USD", list_price=bad)); s2.commit()
                print("   ACCEPTED", repr(bad))
            except Exception as ex:
                print(f"   rejected {bad!r:32} {type(ex).__name__}: {str(ex).splitlines()[0][:90]}")
        # raw-SQL negative bypassing Money: CHECK
        try:
            with e.begin() as c: c.exec_driver_sql("insert into price_book_entries(id,currency,list_price) values (98,'USD','-1.0000')")
            print("   raw negative ACCEPTED")
        except Exception as ex: print("   raw negative rejected by CHECK:", type(ex).__name__)
        # next id from sequence works after seed (PG)
        if name == "postgres":
            with Session(e) as s3: x = Entry(currency="USD", list_price=Decimal("1.0000")); s3.add(x); s3.commit(); print("   next id after seed:", x.id)
    Base.metadata.drop_all(e)
