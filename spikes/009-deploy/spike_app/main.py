"""Throwaway spike app. /health = SELECT 1 + timing, /probe = 50x SELECT on products."""

import os
import statistics
import time

from fastapi import FastAPI
from sqlalchemy import text

from spike_app.dbutil import make_engine

app = FastAPI(title="cpq-spike-009")
_engine = None


def engine():
    global _engine
    if _engine is None:
        _engine = make_engine(os.environ["DATABASE_URL"], prepare_none=os.environ.get("PREPARE_NONE", "1") == "1")
    return _engine


def _pct(values: list[float], p: float) -> float:
    s = sorted(values)
    return round(s[min(len(s) - 1, int(round(p * (len(s) - 1))))], 2)


@app.get("/health")
def health() -> dict:
    t0 = time.perf_counter()
    with engine().connect() as c:
        t1 = time.perf_counter()
        c.execute(text("SELECT 1"))
        t2 = time.perf_counter()
    return {"ok": True, "connect_ms": round((t1 - t0) * 1000, 2), "select1_ms": round((t2 - t1) * 1000, 2)}


@app.get("/probe")
def probe(n: int = 50, reuse: bool = False) -> dict:
    """n x SELECT ... FROM products. reuse=true runs all n on ONE connection (forces prepare reuse)."""
    errors: list[str] = []
    times: list[float] = []
    sql = text("SELECT id, sku, name, is_active FROM products WHERE is_active = :a ORDER BY sku")

    def one(conn) -> None:
        t = time.perf_counter()
        try:
            conn.execute(sql, {"a": True}).all()
            times.append((time.perf_counter() - t) * 1000)
        except Exception as e:  # noqa: BLE001
            conn.rollback()
            errors.append(f"{type(e).__name__}: {str(e).splitlines()[0][:160]}")

    t_all = time.perf_counter()
    if reuse:
        with engine().connect() as c:
            for _ in range(n):
                one(c)
    else:
        for _ in range(n):
            with engine().connect() as c:  # new connection each time (NullPool)
                one(c)
    total = (time.perf_counter() - t_all) * 1000
    return {
        "n": n,
        "reuse_connection": reuse,
        "ok": len(times),
        "errors": len(errors),
        "error_samples": sorted(set(errors))[:3],
        "p50_ms": _pct(times, 0.5) if times else None,
        "p95_ms": _pct(times, 0.95) if times else None,
        "mean_ms": round(statistics.mean(times), 2) if times else None,
        "total_ms": round(total, 1),
    }


@app.get("/concurrency")
def concurrency(workers: int = 20, hold_s: float = 1.0) -> dict:
    """Open `workers` simultaneous connections, each holding hold_s (pg_sleep). Counts failures."""
    from concurrent.futures import ThreadPoolExecutor

    def one(_: int) -> str:
        try:
            with engine().connect() as c:
                c.execute(text("SELECT pg_sleep(:s)"), {"s": hold_s})
            return "ok"
        except Exception as e:  # noqa: BLE001
            return f"{type(e).__name__}: {str(e).splitlines()[0][:120]}"

    with ThreadPoolExecutor(workers) as ex:
        res = list(ex.map(one, range(workers)))
    return {"workers": workers, "ok": res.count("ok"), "failed": sorted({r for r in res if r != "ok"})}
