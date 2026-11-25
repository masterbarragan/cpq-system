import os
from dotenv import load_dotenv; load_dotenv()
from sqlalchemy import text
from spike_app.dbutil import make_engine
e = make_engine(os.environ["MIGRATION_DATABASE_URL"])
with e.connect() as c:
    print("grants to anon/authenticated on public tables:", c.execute(text("select table_name, grantee, string_agg(privilege_type, ',') from information_schema.role_table_grants where table_schema='public' and grantee in ('anon','authenticated','service_role') group by 1,2 order by 1,2")).all())
    print("default ACLs:", c.execute(text("select r.rolname, n.nspname, d.defaclobjtype, d.defaclacl::text from pg_default_acl d join pg_roles r on r.oid=d.defaclrole left join pg_namespace n on n.oid=d.defaclnamespace")).all())
    print("event triggers:", c.execute(text("select evtname, evtevent, evtenabled from pg_event_trigger")).all())
    print("policies:", c.execute(text("select tablename, policyname from pg_policies where schemaname='public'")).all())
    print("rowsecurity/forced:", c.execute(text("select relname, relrowsecurity, relforcerowsecurity from pg_class where relnamespace='public'::regnamespace and relkind='r' order by 1")).all())
    print("role attrs:", c.execute(text("select rolname, rolbypassrls, rolsuper from pg_roles where rolname in (current_user,'anon','authenticated','postgres')")).all())
