import os, subprocess, sys
import sqlalchemy as sa
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from models import Base
PY = sys.executable
for name, url in [("sqlite","sqlite:///proto.db"),("postgres","postgresql+psycopg://postgres:spike@localhost:55432/spike")]:
    env = dict(os.environ, PROTO_URL=url)
    if name == "sqlite" and os.path.exists("proto.db"): os.remove("proto.db")
    subprocess.run([PY,"-m","alembic","-c","alembic.ini","downgrade","base"],env=env,capture_output=True)
    r = subprocess.run([PY,"-m","alembic","-c","alembic.ini","upgrade","head"],env=env,capture_output=True,text=True)
    print(f"[{name}] upgrade rc={r.returncode}", r.stderr.strip().splitlines()[-1:] )
    e = sa.create_engine(url)
    with e.connect() as c:
        if name == "sqlite":
            print("  DDL:", c.exec_driver_sql("select sql from sqlite_master where name='price_book_entries'").scalar().replace("\n"," "))
        else:
            print("  info_schema:", c.exec_driver_sql("select data_type, numeric_precision, numeric_scale from information_schema.columns where table_name='price_book_entries' and column_name='list_price'").one())
            print("  pg_get_constraintdef:", c.exec_driver_sql("select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid='price_book_entries'::regclass and contype='c'").all())
        ctx = MigrationContext.configure(c, opts={"compare_type": True})
        print("  drift (compare_type=True):", compare_metadata(ctx, Base.metadata))
    e.dispose()
r = subprocess.run([PY,"-m","alembic","-c","alembic.ini","upgrade","head","--sql"],env=dict(os.environ,PROTO_URL="postgresql+psycopg://x:y@localhost/z"),capture_output=True,text=True)
print("offline PG DDL:\n", "\n".join(l for l in r.stdout.splitlines() if "list_price" in l or "CREATE" in l))
r = subprocess.run([PY,"-m","alembic","-c","alembic.ini","upgrade","head","--sql"],env=dict(os.environ,PROTO_URL="sqlite://"),capture_output=True,text=True)
print("offline SQLite DDL:\n", "\n".join(l for l in r.stdout.splitlines() if "list_price" in l or "CREATE" in l))
