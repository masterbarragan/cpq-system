"""Local verification helpers. Usage: python verify.py <step>. Output contains no secrets."""
import os, sys
from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))
from sqlalchemy import text
from spike_app.dbutil import make_engine

mig = make_engine(os.environ["MIGRATION_DATABASE_URL"])
app = make_engine(os.environ["DATABASE_URL"])
step = sys.argv[1]

def q(eng, sql, **p):
    with eng.connect() as c:
        return c.execute(text(sql), p).all()

if step == "info":
    print(q(mig, "SHOW server_version"), q(mig, "SELECT version()")[0][0][:60])
    print(q(mig, "SELECT current_user, current_setting('ssl', true)"))
    print(q(mig, "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY 1"))
    print(q(mig, "SELECT tablename, rowsecurity, tableowner='postgres' FROM pg_tables WHERE schemaname='public' ORDER BY 1"))
elif step == "dup":
    with mig.begin() as c:
        c.execute(text("INSERT INTO categories(name, created_at) VALUES ('hardware', now())"))
    try:
        with mig.begin() as c:
            c.execute(text("INSERT INTO categories(name, created_at) VALUES ('Hardware', now())"))
        print("UNEXPECTED: duplicate accepted")
    except Exception as e:
        print("rejected:", type(e).__name__, str(e).splitlines()[0])
    with mig.begin() as c:
        print("cleanup rows:", c.execute(text("DELETE FROM categories WHERE lower(name)='hardware'")).rowcount)
elif step == "seqs":
    for t in ("categories", "products"):
        print(t, q(mig, f"SELECT last_value, is_called FROM {t}_id_seq"), q(mig, f"SELECT count(*), max(id) FROM {t}"))
elif step == "seqtest":
    try:
        with mig.begin() as c:
            c.execute(text("INSERT INTO categories(name, created_at) VALUES ('SeqTest', now())"))
        print("insert ok")
    except Exception as e:
        print("insert failed:", type(e).__name__, str(e).splitlines()[0][:150])
elif step == "prep":
    # prepared-statement behaviour on the TRANSACTION pooler, with and without prepare_threshold=None
    for flag in (False, True):
        eng = make_engine(os.environ["DATABASE_URL"], prepare_none=flag)
        errs = []
        ok = 0
        with eng.connect() as c:
            for i in range(12):
                try:
                    c.execute(text("SELECT id, sku FROM products WHERE id = :i"), {"i": 1}).all(); ok += 1
                except Exception as e:
                    c.rollback(); errs.append(type(e).__name__ + ": " + str(e).splitlines()[0][:110])
        print(f"prepare_threshold=None:{flag} ok={ok}/12 errors={len(errs)}", sorted(set(errs))[:2])
elif step == "lat":
    import time, statistics
    for name, eng in (("txn:6543", app), ("session:5432", mig)):
        ts = []
        for _ in range(30):
            with eng.connect() as c:
                t = time.perf_counter(); c.execute(text("SELECT 1")); ts.append((time.perf_counter()-t)*1000)
        ts.sort(); print(name, "SELECT1 p50", round(ts[15],1), "p95", round(ts[28],1))
