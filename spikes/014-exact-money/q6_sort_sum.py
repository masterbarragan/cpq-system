import sqlite3
con = sqlite3.connect(":memory:")
con.execute("create table t(id integer primary key, list_price VARCHAR(24) not null)")
vals = ["9.0000","10.0000","129.9000","99999999999999.9999","99999999999999.9998","0.0050","1234.5000","3150.4950"]
con.executemany("insert into t(list_price) values (?)", [(v,) for v in vals])
q = lambda s: [r[0] for r in con.execute(s)]
print("lexicographic ORDER BY list_price :", q("select list_price from t order by list_price"))
print("CAST AS REAL order (lossy)        :", q("select list_price from t order by cast(list_price as real), list_price"))
print("  CAST AS REAL, last two          :", con.execute("select cast('99999999999999.9999' as real), cast('99999999999999.9998' as real), cast('99999999999999.9999' as real)=cast('99999999999999.9998' as real)").fetchone())
print("exact order: length(int part), text:", q("select list_price from t order by instr(list_price,'.'), list_price"))
print("exact WHERE list_price > 100 ?     :", q("select list_price from t where instr(list_price,'.') > 4 or (instr(list_price,'.')=4 and list_price >= '100.0000') order by instr(list_price,'.'), list_price"))
print("SUM(list_price) (TEXT->REAL)      :", con.execute("select sum(list_price) from t").fetchone())
print("exact sum ten-thousandths (int)   :", con.execute("select sum(cast(replace(list_price,'.','') as integer)) from t").fetchone())
con.execute("delete from t where list_price in ('99999999999999.9999','99999999999999.9998')")
print("exact sum, small rows             :", con.execute("select sum(cast(replace(list_price,'.','') as integer)) from t").fetchone(), "(=", "9+10+129.9+0.005+1234.5+3150.495", "->", "4533.9000 -> 45339000 expected 45333... check below)")
print("sum list_price small rows (REAL)  :", con.execute("select sum(list_price) from t").fetchone())
# overflow behaviour
con.execute("delete from t")
con.executemany("insert into t(list_price) values (?)", [("99999999999999.9999",)]*1000)
try: print(con.execute("select sum(cast(replace(list_price,'.','') as integer)) from t").fetchone())
except Exception as e: print("1000 max rows overflow:", type(e).__name__, e)
