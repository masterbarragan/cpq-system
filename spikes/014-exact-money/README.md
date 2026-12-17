# Spike 014 prototype (throwaway, never imported by the app)

Run with the backend's venv, from this folder (Postgres scripts need `docker run -d --rm --name cpq-spike014-pg -e POSTGRES_PASSWORD=spike -e POSTGRES_DB=spike -p 55432:5432 postgres:17`):

    ../../backend/.venv/Scripts/python.exe q1_plain_numeric.py     # Q1, option A on SQLite
    ../../backend/.venv/Scripts/python.exe q2_options.py           # Q2/Q3, options A-D, both dialects
    ../../backend/.venv/Scripts/python.exe q2c_variant_with_str.py # option C
    ../../backend/.venv/Scripts/python.exe q3_ddl_drift.py         # Q3: alembic upgrade, DDL, drift (needs alembic_proto/)
    ../../backend/.venv/Scripts/python.exe q3b_drift_negative.py   # drift catches wrong types
    ../../backend/.venv/Scripts/python.exe -m pytest test_guard.py # Q4
    ../../backend/.venv/Scripts/python.exe q5_check.py             # Q5
    ../../backend/.venv/Scripts/python.exe q6_sort_sum.py ; q6_pg.py ; q6b_orm_compare.py   # Q6
    ../../backend/.venv/Scripts/python.exe q7_api.py               # Q7 (pyd_money.py)
    ../../backend/.venv/Scripts/python.exe q8_qa_sql.py            # Q8
    node q9_intl.mjs                                               # Q9
    ../../backend/.venv/Scripts/python.exe gen_cases.py && node q9_bulk.mjs   # Q9, 60,000 cases vs Python ROUND_HALF_UP (writes cases.json)
    (cd ../../frontend && npx vitest run --root ../spikes/014-exact-money q9_vitest.test.mjs)
    ../../backend/.venv/Scripts/python.exe q10_seed.py             # Q10
