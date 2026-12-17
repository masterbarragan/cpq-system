from decimal import Decimal
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel
from pyd_money import MoneyOut, PriceIn, RequestBase, money_str

class Create(RequestBase):
    product_id: int
    currency: str
    list_price: PriceIn
class Out(BaseModel):
    list_price: MoneyOut

app = FastAPI()
@app.post("/p")
def post(b: Create) -> Out: return Out(list_price=b.list_price)
VALS = {"a": Decimal("129.9000"), "z": Decimal("0.0000"), "max": Decimal("99999999999999.9999"), "e4": Decimal("0E-4"), "sci": Decimal("1.299E+2"), "int": Decimal(150000), "neg0": Decimal("-0.0000"), "1E+3": Decimal("1E+3"), "0E+2": Decimal("0E+2")}
@app.get("/v/{k}")
def get(k: str) -> Out: return Out(list_price=VALS[k])
c = TestClient(app)

print("== serialisation: default pydantic Decimal vs MoneyOut")
class Plain(BaseModel):
    v: Decimal
for k, d in VALS.items():
    print(f"{k:5} default-json={Plain(v=d).model_dump_json():34} MoneyOut-http={c.get(f'/v/{k}').text}")
print("== input rules (018 AC3 order)")
cases = [("missing", None), ("null", "null"), ("empty", '""'), ("number 1249.99", "1249.99"), ("int 5", "5"), ("true", "true"), ('"-5.00"', '"-5.00"'), ('"-0.00"', '"-0.00"'),
 ('"1,249.99"','"1,249.99"'),('"abc"','"abc"'),('"1e3"','"1e3"'),('".5"','".5"'),('"5."','"5."'),('"+5"','"+5"'),('"  12.50 "','"  12.50 "'),('"NaN"','"NaN"'),('"Infinity"','"Infinity"'),('"١٢٣"','"١٢٣"'),
 ('"-abc"','"-abc"'),('"-12.34567"','"-12.34567"'),
 ('"12.34567"','"12.34567"'),('"1299.99500"','"1299.99500"'),('"100000000000000"','"100000000000000"'),('"100000000000000.12345"','"100000000000000.12345"'),
 ('"0"','"0"'),('"12.3456"','"12.3456"'),('"99999999999999.9999"','"99999999999999.9999"'),('"01299.995"','"01299.995"'),('"7.5"','"7.5"'),('"00000000000000001"','"00000000000000001"')]
for label, raw in cases:
    body = '{"product_id":1,"currency":"USD"' + ('' if raw is None else f',"list_price":{raw}') + '}'
    r = c.post("/p", content=body.encode(), headers={"content-type": "application/json"})
    print(f"{label:24} -> {r.status_code} {r.text if r.status_code==200 else [(e['loc'], e['msg'], e['type']) for e in r.json()['detail']]}")
r = c.post("/p", json={}); print("body {} ->", [(e['loc'], e['msg'], e['type']) for e in r.json()['detail']])
r = c.post("/p", json={"product_id":1,"currency":"USD","list_price":"1","is_active":True}); print("extra ->", [(e['loc'], e['msg'], e['type']) for e in r.json()['detail']])
print("openapi required:", app.openapi()["components"]["schemas"]["Create"]["required"], "| list_price schema:", app.openapi()["components"]["schemas"]["Create"]["properties"]["list_price"])
print("openapi Out.list_price:", app.openapi()["components"]["schemas"]["Out"]["properties"]["list_price"])
print("full 422 item keys:", list(c.post("/p", json={"product_id":1,"currency":"USD","list_price":"abc"}).json()["detail"][0].keys()))
