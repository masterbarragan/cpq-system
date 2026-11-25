import os
from dotenv import load_dotenv; load_dotenv()
from sqlalchemy import text
from spike_app.dbutil import make_engine
e = make_engine(os.environ["DATABASE_URL"])   # transaction pooler, app role
with e.begin() as c:
    print("role:", c.execute(text("select current_user")).scalar().split(".")[0] + ".<ref>")
    print("read products:", c.execute(text("select count(*) from products")).scalar())
    c.execute(text("INSERT INTO categories(id, name, created_at) VALUES (900,'RLS-WRITE-TEST', now())"))
    c.execute(text("UPDATE categories SET name='RLS-WRITE-TEST2' WHERE id=900"))
    print("rows visible after write:", c.execute(text("select count(*) from categories where id=900")).scalar())
    print("deleted:", c.execute(text("DELETE FROM categories WHERE id=900")).rowcount)
