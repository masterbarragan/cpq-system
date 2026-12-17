import sqlalchemy as sa
e = sa.create_engine("postgresql+psycopg://postgres:spike@localhost:55432/spike")
with e.begin() as c:
    c.exec_driver_sql("drop table if exists t6; create table t6(list_price numeric(18,4) not null)")
    for v in ["9.0000","10.0000","129.9000","99999999999999.9999","99999999999999.9998","0.0050","1234.5000","3150.4950"]:
        c.exec_driver_sql("insert into t6 values (%s)", (v,))
    print([str(r[0]) for r in c.exec_driver_sql("select list_price from t6 order by list_price")])
    print(c.exec_driver_sql("select sum(list_price), pg_typeof(sum(list_price))::text from t6").one())
    print(c.exec_driver_sql("select list_price::text from t6 where list_price = 99999999999999.9999").all())
    c.exec_driver_sql("drop table t6")
