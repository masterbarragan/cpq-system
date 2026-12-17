import json, random
from decimal import Decimal, ROUND_HALF_UP
random.seed(14)
out = []
def add(s):
    d = Decimal(s)
    for n in (0, 2, 3):
        out.append([s, n, format(d.quantize(Decimal(1).scaleb(-n), rounding=ROUND_HALF_UP), ",f")])
for _ in range(15000):
    ip = random.choice([0, 1, 2, 3, 5, 9, 13, 14]); i = "".join(random.choice("0123456789") for _ in range(ip)) or "0"
    i = i.lstrip("0") or "0"; f = "".join(random.choice("0123456789") for _ in range(4)); add(f"{i}.{f}")
for _ in range(5000):   # edge: lots of 9s and 5s
    i = "9" * random.randint(0, 14) or "0"; f = "".join(random.choice("0559") for _ in range(4)); add(f"{i}.{f}")
json.dump(out, open("cases.json", "w"))
print(len(out))
