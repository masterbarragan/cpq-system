/**
 * String-only money formatting (spike 014): no number conversion and no `Intl`, so no value is ever rounded through a
 * float. Input is the API's plain non-negative decimal string. Display only; nothing here is pricing math.
 */
const PLAIN = /^([0-9]+)(?:\.([0-9]+))?$/;
const DIGITS = '0123456789';

function parts(exact: string): { int: string; frac: string } {
  const match = PLAIN.exec(exact);
  if (!match) throw new Error(`Not a plain non-negative decimal string: ${exact}`);
  return { int: (match[1] ?? '').replace(/^0+(?=[0-9])/, ''), frac: match[2] ?? '' };
}

const group = (int: string): string => int.replace(/\B(?=([0-9]{3})+(?![0-9]))/g, ',');

/** Adds one to a string of digits, carrying as far as needed. */
function increment(digits: string): string {
  let i = digits.length - 1;
  while (i >= 0 && digits.charAt(i) === '9') i -= 1;
  const zeros = '0'.repeat(digits.length - 1 - i);
  if (i < 0) return `1${zeros}`;
  return digits.slice(0, i) + DIGITS.charAt(DIGITS.indexOf(digits.charAt(i)) + 1) + zeros;
}

/** `exact` with `minorUnits` decimals (half-up on the first dropped digit) and `en-US` grouping. */
export function formatMoney(exact: string, minorUnits: number): string {
  const { int, frac } = parts(exact);
  let digits = int + frac.slice(0, minorUnits).padEnd(minorUnits, '0');
  if (frac.charAt(minorUnits) >= '5') digits = increment(digits);
  const whole = group(digits.slice(0, digits.length - minorUnits));
  return minorUnits > 0 ? `${whole}.${digits.slice(-minorUnits)}` : whole;
}

/** Grouped, with every stored decimal kept: the tooltip text. */
export function formatExact(exact: string): string {
  const { int, frac } = parts(exact);
  return frac === '' ? group(int) : `${group(int)}.${frac}`;
}

/** True when the display differs from the stored value: a non-zero digit after the first `minorUnits` decimals. */
export function hasHiddenPrecision(exact: string, minorUnits: number): boolean {
  return /[1-9]/.test(parts(exact).frac.slice(minorUnits));
}
