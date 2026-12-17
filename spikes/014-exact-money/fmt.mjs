// String-only fallback: no Number(), no float. Pure ROUND_HALF_UP on the decimal string.
const RE = /^(\d+)(?:\.(\d+))?$/;
export function group(intDigits) { return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
export function formatMoney(exact, n) {
  const m = RE.exec(exact); if (!m) throw new Error("not a plain non-negative decimal string: " + exact);
  let int = m[1].replace(/^0+(?=\d)/, ""), frac = (m[2] ?? "");
  const rest = frac.slice(n); frac = frac.slice(0, n).padEnd(n, "0");
  if (rest.length && rest[0] >= "5") {            // half-up on the first dropped digit
    const digits = (int + frac).split(""); let i = digits.length - 1;
    while (i >= 0) { if (digits[i] === "9") { digits[i] = "0"; i--; } else { digits[i] = String(+digits[i] + 1); break; } }
    if (i < 0) digits.unshift("1");
    const all = digits.join(""); int = all.slice(0, all.length - n) || "0"; frac = n ? all.slice(all.length - n) : "";
  }
  return group(int) + (n ? "." + frac : "");
}
// "display differs from exact": any non-zero digit after the first n decimals
export const hasHiddenPrecision = (exact, n) => /[1-9]/.test((exact.split(".")[1] ?? "").slice(n));
export function formatExact(exact) {          // tooltip text: grouped, all 4 decimals kept as stored
  const [i, f] = exact.split("."); return group(i.replace(/^0+(?=\d)/, "")) + (f !== undefined ? "." + f : "");
}
