"""Run as a Cloud Run Job: latency of SELECT 1 through the session pooler (MIGRATION_DATABASE_URL),
plus a check whether the direct host (DIRECT_HOST env) is reachable from Cloud Run egress."""
import os, socket, statistics, time

from sqlalchemy import text

from spike_app.dbutil import make_engine


def pct(v, p):
    s = sorted(v)
    return round(s[min(len(s) - 1, round(p * (len(s) - 1)))], 1)


eng = make_engine(os.environ["MIGRATION_DATABASE_URL"])
conn_t, sel_t = [], []
for _ in range(30):
    t0 = time.perf_counter()
    with eng.connect() as c:
        t1 = time.perf_counter()
        c.execute(text("SELECT 1"))
        sel_t.append((time.perf_counter() - t1) * 1000)
    conn_t.append((t1 - t0) * 1000)
reuse = []
with eng.connect() as c:
    for _ in range(100):
        t = time.perf_counter(); c.execute(text("SELECT 1")); reuse.append((time.perf_counter() - t) * 1000)
print(f"RESULT session:5432 connect p50={pct(conn_t,.5)}ms p95={pct(conn_t,.95)}ms | SELECT1(new conn) p50={pct(sel_t,.5)}ms | SELECT1(reused) p50={pct(reuse,.5)}ms p95={pct(reuse,.95)}ms")

host = os.environ.get("DIRECT_HOST")
if host:
    for fam, name in ((socket.AF_INET, "IPv4"), (socket.AF_INET6, "IPv6")):
        try:
            infos = socket.getaddrinfo(host, 5432, fam, socket.SOCK_STREAM)
            addr = infos[0][4]
            s = socket.socket(fam, socket.SOCK_STREAM); s.settimeout(8)
            try:
                s.connect(addr); print(f"RESULT direct {name}: DNS ok, TCP connect OK")
            except Exception as e:
                print(f"RESULT direct {name}: DNS ok, TCP connect FAILED ({type(e).__name__}: {e})")
            finally:
                s.close()
        except socket.gaierror as e:
            print(f"RESULT direct {name}: no {name} address record ({e.strerror})")
