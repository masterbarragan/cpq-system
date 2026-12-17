// @vitest-environment jsdom
import { expect, test } from "vitest";
import cases from "./cases.json"; import { formatMoney } from "./fmt.mjs";
test("Intl string input in the Vitest/jsdom environment", () => {
  let bad = 0;
  for (const [s, n, exp] of cases) {
    const f = new Intl.NumberFormat("en-US", { minimumFractionDigits: n, maximumFractionDigits: n });
    if (f.format(s) !== exp || formatMoney(s, n) !== exp) bad++;
  }
  console.log("jsdom?", typeof document, "| node", process.version, "| cases", cases.length, "| bad", bad);
  expect(bad).toBe(0);
});
