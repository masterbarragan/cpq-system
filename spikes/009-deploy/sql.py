"""Run SQL statements (argv) on the session pooler. Prints rows. No secrets printed."""
import os, sys
from dotenv import load_dotenv; load_dotenv()
from sqlalchemy import text
from spike_app.dbutil import make_engine
e = make_engine(os.environ["MIGRATION_DATABASE_URL"])
with e.begin() as c:
    for s in sys.argv[1:]:
        r = c.execute(text(s))
        print(s[:90], "->", r.fetchall() if r.returns_rows else f"ok ({r.rowcount})")
