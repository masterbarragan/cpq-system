import os
from concurrent.futures import ThreadPoolExecutor
from dotenv import load_dotenv
load_dotenv()
from sqlalchemy import text
from spike_app.dbutil import make_engine
def run(flag):
    eng = make_engine(os.environ["DATABASE_URL"], prepare_none=flag)
    def w(k):
        errs=[];ok=0
        with eng.connect() as c:
            for i in range(60):
                try:
                    c.execute(text("SELECT id, sku FROM products WHERE id = :i"), {"i": (i % 3)+1}).all()
                    c.execute(text("SELECT count(*) FROM categories WHERE id > :i"), {"i": i}).all()
                    c.commit(); ok+=1
                except Exception as e:
                    c.rollback(); errs.append(type(e).__name__+": "+str(e).splitlines()[0][:100])
        return ok, errs
    with ThreadPoolExecutor(8) as ex: res=list(ex.map(w, range(8)))
    errs=[e for _,es in res for e in es]
    print(f"prepare_threshold=None:{flag} iterations_ok={sum(o for o,_ in res)}/480 errors={len(errs)}", sorted(set(errs))[:3])
run(False); run(True)
