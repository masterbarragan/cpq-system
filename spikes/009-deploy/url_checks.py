import os
from urllib.parse import quote, urlsplit, urlunsplit
from dotenv import load_dotenv; load_dotenv()
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from spike_app.dbutil import normalise_url, make_engine
# 1. raw schemes without normaliser
for s in ("postgres", "postgresql"):
    try:
        create_engine(f"{s}://u:p@h:6543/postgres"); print(f"{s}:// raw -> engine created (default driver psycopg2 would be used)")
    except Exception as e: print(f"{s}:// raw ->", type(e).__name__, str(e).splitlines()[0][:90])
print("normalised:", normalise_url("postgres://u:p@h/db").split("@")[0].split("//")[0], normalise_url("postgresql://u:p@h/db").split("//")[0])
# 2. special-char password
raw = "p@ss/w:rd%#?"
enc = quote(raw, safe="")
u = make_url(f"postgresql+psycopg://postgres.ref:{enc}@host:5432/postgres")
print("encoded:", enc, "| decoded ok:", u.password == raw)
from configparser import ConfigParser, ExtendedInterpolation, BasicInterpolation
cp = ConfigParser()   # alembic uses a ConfigParser with BasicInterpolation
cp.add_section("a")
try: cp.set("a","sqlalchemy.url", f"postgresql+psycopg://u:{enc}@h/db"); print("unescaped % accepted?!")
except ValueError as e: print("unescaped % in alembic cfg ->", "ValueError", str(e).splitlines()[0][:70])
cp.set("a","sqlalchemy.url", f"postgresql+psycopg://u:{enc}@h/db".replace("%","%%")); print("escaped %% accepted; value roundtrips:", cp.get("a","sqlalchemy.url")==f"postgresql+psycopg://u:{enc}@h/db")
# 3. SSL
base = os.environ["MIGRATION_DATABASE_URL"]
for q in ("", "?sslmode=require", "?sslmode=disable"):
    try:
        e = make_engine(base + q)
        with e.connect() as c:
            raw_ = c.connection.driver_connection
            print(f"sslmode{q or ' (default)'} -> connected, ssl_in_use={raw_.pgconn.ssl_in_use}")
    except Exception as ex: print(f"sslmode{q} -> FAILED", type(ex).__name__, str(ex).splitlines()[0][:100])
