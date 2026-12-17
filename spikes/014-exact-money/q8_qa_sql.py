import sqlite3, subprocess
con = sqlite3.connect(":memory:")
con.execute("create table e(id integer primary key, list_price VARCHAR(24) not null)")
for v in ["3150.4950","99999999999999.9999","0.0050","150000.0000","0.0000"]: con.execute("insert into e(list_price) values (?)",(v,))
print("sqlite", sqlite3.sqlite_version)
for sql in ["select list_price, typeof(list_price) from e order by id",
            "select printf('%.4f', list_price) from e order by id",
            "select printf('%s', list_price) from e order by id",
            "select cast(list_price as text) from e order by id",
            "select list_price + 0 from e order by id"]:
    print(f"{sql}\n   ", [r if len(r)>1 else r[0] for r in con.execute(sql)])
