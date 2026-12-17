from decimal import Decimal
import sqlalchemy as sa
from sqlalchemy.orm import Session
from models import Base, Entry
for name, url in [("sqlite","sqlite://"),("postgres","postgresql+psycopg://postgres:spike@localhost:55432/spike")]:
    e = sa.create_engine(url); Base.metadata.drop_all(e); Base.metadata.create_all(e)
    with Session(e) as s:
        for i, v in enumerate(["9.0000","10.0000","129.9000","1234.5000"], 1): s.add(Entry(id=i, currency="USD", list_price=Decimal(v)))
        s.commit()
        eq = s.scalars(sa.select(Entry.id).where(Entry.list_price == Decimal("129.9"))).all()
        gt = s.scalars(sa.select(Entry.list_price).where(Entry.list_price > Decimal("100")).order_by(Entry.id)).all()
        print(name, "== Decimal('129.9') ids:", eq, "| > Decimal('100'):", [str(x) for x in gt], "| max:", s.scalar(sa.select(sa.func.max(Entry.list_price))), "| sum:", s.scalar(sa.select(sa.func.sum(Entry.list_price))))
    Base.metadata.drop_all(e)
