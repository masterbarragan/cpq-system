"""Option C with explicit str conversion in the 'schema layer': types seen coming back."""
import sqlalchemy as sa
from money import MoneyC
for name, url in [("sqlite","sqlite://"),("postgres","postgresql+psycopg://postgres:spike@localhost:55432/spike")]:
    e = sa.create_engine(url); md = sa.MetaData()
    t = sa.Table("c2", md, sa.Column("id", sa.Integer, primary_key=True), sa.Column("v", MoneyC))
    md.drop_all(e); md.create_all(e)
    with e.begin() as c:
        c.execute(t.insert().values(id=1, v="99999999999999.9999")); c.execute(t.insert().values(id=2, v="3150.4950"))
    with e.connect() as c:
        print(name, [repr(x) for x in c.execute(sa.select(t.c.v).order_by(t.c.id)).scalars()])
    md.drop_all(e)
