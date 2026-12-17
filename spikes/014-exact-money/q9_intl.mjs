const cases = [["3150.4950","EUR",2,"3,150.50"],["0.0050","USD",2,"0.01"],["0.0049","USD",2,"0.00"],["1234.5000","JPY",0,"1,235"],
 ["99999999999999.9999","USD",2,"100,000,000,000,000.00"],["150000.0000","JPY",0,"150,000"],["0.0000","GBP",2,"0.00"],
 ["2399.9900","USD",2,"2,399.99"],["149999.5000","JPY",0,"150,000"],["0.0149","USD",2,"0.01"],["0.0150","USD",2,"0.02"],["0.0250","USD",2,"0.03"],["2.5000","JPY",0,"3"],["0.5000","JPY",0,"1"],
 ["12345678901234.5678","USD",2,"12,345,678,901,234.57"],["99999999999999.9949","USD",2,"99,999,999,999,999.99"],["99999999999999.9950","USD",2,"100,000,000,000,000.00"],["1234567890123.4567","USD",4,"1,234,567,890,123.4567"]];
console.log("node", process.version, "v8", process.versions.v8, "icu", process.versions.icu, "unicode", process.versions.unicode, "cldr", process.versions.cldr);
let fail = 0;
for (const [s, cur, n, exp] of cases) {
  const f = new Intl.NumberFormat("en-US", { minimumFractionDigits: n, maximumFractionDigits: n });
  const got = f.format(s);
  const ok = got === exp; if (!ok) fail++;
  console.log(`${ok ? "OK  " : "FAIL"} ${s.padEnd(22)} ${cur} n=${n} got=${got.padEnd(26)} exp=${exp}`);
}
console.log("failures:", fail);
// is the default rounding half-expand (half-up for positives)?
console.log("roundingMode default:", new Intl.NumberFormat("en-US",{maximumFractionDigits:2}).resolvedOptions().roundingMode);
// control: number input (float) shows the double problem
const f2 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
console.log("control Number('99999999999999.9999') ->", f2.format(Number("99999999999999.9999")), "| Number('1.005') ->", f2.format(1.005), "| string '1.005' ->", f2.format("1.005"));
// resolvedOptions().maximumFractionDigits per currency (style-guide 4.6 alternative source of n)
for (const c of ["EUR","GBP","JPY","USD","KWD","CLF"]) console.log(c, new Intl.NumberFormat("en-US",{style:"currency",currency:c}).resolvedOptions().maximumFractionDigits);
// String("0.0050") vs Number: show a Number path would lose
console.log("Number('99999999999999.9999') =", Number("99999999999999.9999"));
