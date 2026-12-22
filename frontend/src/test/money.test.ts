import { describe, expect, it } from 'vitest';
import { formatExact, formatMoney, hasHiddenPrecision } from '../lib/money';

/** `exact`, minor units, display, hidden precision, tooltip text: the slice's Pricing examples tables 1 and 2. */
const EXAMPLES: ReadonlyArray<[string, number, string, boolean, string]> = [
  ['129.9000', 2, '129.90', false, '129.9000'],
  ['899.0000', 2, '899.00', false, '899.0000'],
  ['2399.9900', 2, '2,399.99', false, '2,399.9900'],
  ['745.2500', 2, '745.25', false, '745.2500'],
  ['1150.0000', 2, '1,150.00', false, '1,150.0000'],
  ['1250.0000', 2, '1,250.00', false, '1,250.0000'],
  ['3150.4950', 2, '3,150.50', true, '3,150.4950'],
  ['499.0000', 2, '499.00', false, '499.0000'],
  ['150000.0000', 0, '150,000', false, '150,000.0000'],
  ['1890.0000', 2, '1,890.00', false, '1,890.0000'],
  ['1249.9900', 2, '1,249.99', false, '1,249.9900'],
  ['0.0050', 2, '0.01', true, '0.0050'],
  ['0.0049', 2, '0.00', true, '0.0049'],
  ['1234.5000', 0, '1,235', true, '1,234.5000'],
  ['99999999999999.9999', 2, '100,000,000,000,000.00', true, '99,999,999,999,999.9999'],
  ['0.0000', 2, '0.00', false, '0.0000'],
];

/** `Intl` with a STRING input is exact in Node; it is only the oracle here (spike 014), never used by the app. */
function oracle(minorUnits: number): (exact: string) => string {
  const format = new Intl.NumberFormat('en-US', { minimumFractionDigits: minorUnits, maximumFractionDigits: minorUnits });
  return (exact) => format.format(exact as unknown as number); // the lib types predate string input
}

/** Deterministic mix of lengths, with runs of 9s and 5s so that carries and half-way cases are common. */
function generated(count: number): string[] {
  let seed = 14;
  const next = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
  const digit = () => '0123456789999555'.charAt(next(16));
  const digits = (length: number) => Array.from({ length }, digit).join('');
  return Array.from({ length: count }, () => `${digits(1 + next(14)).replace(/^0+(?=[0-9])/, '')}.${digits(4)}`);
}

describe('money formatter (AC7, AC8)', () => {
  it.each(EXAMPLES)('%s with %i decimals shows %s', (exact, n, display, hidden, tooltip) => {
    expect(formatMoney(exact, n)).toBe(display);
    expect(hasHiddenPrecision(exact, n)).toBe(hidden);
    expect(formatExact(exact)).toBe(tooltip);
  });

  it('matches the Intl oracle on the examples and on a generated table for 0 to 4 decimals', () => {
    const values = [...EXAMPLES.map((e) => e[0]), '9.9999', '999999.9950', '99999999999999.5000', ...generated(2000)];
    for (let n = 0; n <= 4; n += 1) {
      const expected = oracle(n);
      const wrong = values.filter((v) => formatMoney(v, n) !== expected(v));
      expect(wrong, `${n} decimals`).toEqual([]);
    }
  });

  it('keeps inputs without decimals and leading zeros right, and rejects anything that is not a plain decimal', () => {
    expect(formatMoney('007', 2)).toBe('7.00');
    expect(formatExact('1000000')).toBe('1,000,000');
    for (const bad of ['', '-1.0000', '1e3', '1,000.00', ' 1', 'NaN']) expect(() => formatMoney(bad, 2)).toThrow();
  });
});
