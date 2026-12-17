import fs from "node:fs"; import { formatMoney, hasHiddenPrecision, formatExact } from "./fmt.mjs";
const cases = JSON.parse(fs.readFileSync("cases.json", "utf8"));
const fmts = {}; for (const n of [0, 2, 3]) fmts[n] = new Intl.NumberFormat("en-US", { minimumFractionDigits: n, maximumFractionDigits: n });
let intlBad = 0, fbBad = 0, numBad = 0, ex = [];
for (const [s, n, exp] of cases) {
  if (fmts[n].format(s) !== exp) { intlBad++; if (ex.length < 3) ex.push(["intl", s, n, fmts[n].format(s), exp]); }
  if (formatMoney(s, n) !== exp) fbBad++;
  if (fmts[n].format(Number(s)) !== exp) numBad++;
}
console.log(`cases=${cases.length} Intl(string) mismatches vs Python ROUND_HALF_UP=${intlBad}; string-fallback mismatches=${fbBad}; Intl(Number(s)) control mismatches=${numBad}`, ex);
console.log("hidden:", [["3150.4950",2],["150000.0000",0],["1249.9900",2],["0.0050",2],["0.0049",2],["1234.5000",0],["0.0000",2],["99999999999999.9999",2],["10.0000",0],["10.0100",0]].map(([s,n])=>`${s}/${n}=${hasHiddenPrecision(s,n)}`).join(" "));
console.log("exact:", formatExact("3150.4950"), formatExact("99999999999999.9999"), formatExact("0.0050"), formatExact("150000.0000"));
console.log("fallback table:", [["3150.4950",2],["0.0050",2],["0.0049",2],["1234.5000",0],["99999999999999.9999",2],["150000.0000",0],["0.0000",2]].map(([s,n])=>formatMoney(s,n)).join(" | "));
