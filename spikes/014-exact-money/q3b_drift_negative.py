import sqlalchemy as sa
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from models import Base
def drift(url, ddl, label):
    e = sa.create_engine(url)
    with e.begin() as c:
        c.exec_driver_sql("drop table if exists price_book_entries"); c.exec_driver_sql(ddl)
        ctx = MigrationContext.configure(c, opts={"compare_type": True})
        d = compare_metadata(ctx, Base.metadata)
        print(f"{label}: ->", [ (x[0], str(x[4]), str(x[5])) if isinstance(x, tuple) else x for x in d] if d else "[] (no drift)")
        c.exec_driver_sql("drop table price_book_entries")
PG="postgresql+psycopg://postgres:spike@localhost:55432/spike"
CK=", CONSTRAINT ck_entries_price_nonneg CHECK (list_price >= 0)"
drift(PG, f"create table price_book_entries(id serial primary key, currency varchar(3) not null, list_price numeric(18,4) not null{CK})", "PG numeric(18,4) [correct]")
drift(PG, f"create table price_book_entries(id serial primary key, currency varchar(3) not null, list_price numeric(10,2) not null{CK})", "PG numeric(10,2) [wrong]")
drift(PG, f"create table price_book_entries(id serial primary key, currency varchar(3) not null, list_price double precision not null{CK})", "PG double precision [wrong]")
drift("sqlite://", f"create table price_book_entries(id integer primary key, currency varchar(3) not null, list_price VARCHAR(24) not null{CK})", "SQLite VARCHAR(24) [correct]")
drift("sqlite://", f"create table price_book_entries(id integer primary key, currency varchar(3) not null, list_price NUMERIC(18,4) not null{CK})", "SQLite NUMERIC(18,4) [wrong: REAL affinity]")
drift("sqlite://", f"create table price_book_entries(id integer primary key, currency varchar(3) not null, list_price REAL not null{CK})", "SQLite REAL [wrong]")
drift("sqlite://", f"create table price_book_entries(id integer primary key, currency varchar(3) not null, list_price TEXT not null{CK})", "SQLite TEXT [correct-ish]")
