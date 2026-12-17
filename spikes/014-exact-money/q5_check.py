import sqlite3, sys
import sqlalchemy as sa
cases = ["-5.0000","-0.0001","0.0000","5.0000","99999999999999.9999","-99999999999999.9999","abc","","-","1e3"," 5.0000","-0.0000"]
con = sqlite3.connect(":memory:")
print("sqlite", sqlite3.sqlite_version)
for label, expr in [("plain  list_price >= 0", "list_price >= 0"),
                    ("cast   CAST(list_price AS NUMERIC) >= 0", "CAST(list_price AS NUMERIC) >= 0"),
                    ("glob   list_price GLOB '[0-9]*' (non-negative shape)", "list_price GLOB '[0-9]*'")]:
    con.execute("drop table if exists t"); con.execute(f"create table t(list_price VARCHAR(24) NOT NULL, CHECK ({expr}))")
    res = []
    for c in cases:
        try: con.execute("insert into t values (?)", (c,)); res.append((c,"ok"))
        except sqlite3.IntegrityError: res.append((c,"REJECT"))
    print(label); print("  ", res)
# NUMERIC-affinity DDL pitfall (what happens if migration emitted plain NUMERIC(18,4) on SQLite and we store text)
con.execute("drop table if exists n"); con.execute("create table n(v NUMERIC(18,4))")
for c in ["3150.4950","99999999999999.9999","150000.0000","0.0050"]: con.execute("insert into n values (?)",(c,))
print("NUMERIC(18,4) DDL + text binds:", con.execute("select v, typeof(v) from n").fetchall())
# Postgres negative: what does PG do with CHECK
