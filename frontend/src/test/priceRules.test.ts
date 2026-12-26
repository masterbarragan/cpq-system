import { describe, expect, it } from 'vitest';
import { mapPriceIssues, priceError, toPriceInput, validatePrice } from '../features/priceBooks/priceRules';

const REQUIRED = 'Price is required';
const FORMAT = 'Enter a number, e.g. 1249.99';
const DECIMALS = 'At most 4 decimal places';
const DIGITS = 'At most 14 digits before the decimal point';
const NEGATIVE = 'Price cannot be negative';

describe('priceError: the AC3 table', () => {
  it.each([
    ['missing', undefined],
    ['null', null],
    ['empty', ''],
  ])('%s is required', (_, value) => {
    expect(priceError(value)).toBe(REQUIRED);
  });

  it('a JSON number is not a string', () => {
    expect(priceError(1249.99)).toBe('Price must be a string, e.g. "1249.99"');
  });

  it.each([
    ['-5.00', NEGATIVE],
    ['-0.0001', NEGATIVE],
    ['-1.23456', NEGATIVE], // checked before the decimals
    ['1,249.99', FORMAT],
    ['abc', FORMAT],
    ['1e3', FORMAT],
    ['.5', FORMAT],
    ['5.', FORMAT],
    ['+5', FORMAT],
    ['  12.50 ', FORMAT], // the rule is strict; the form trims first
    ['12.50\n', FORMAT],
    ['NaN', FORMAT],
    ['Infinity', FORMAT],
    ['١٢٣', FORMAT],
    ['１２', FORMAT],
    ['-', FORMAT],
    ['12.34567', DECIMALS],
    ['1299.99500', DECIMALS],
    ['100000000000000', DIGITS],
    ['100000000000000.00001', DECIMALS], // decimals before digits
  ])('%j -> %s', (value, message) => {
    expect(priceError(value)).toBe(message);
  });

  it.each(['99999999999999.9999', '0', '-0', '-0.00', '12.3456', '007.50', '01299.995', '00000000000000001', `${'0'.repeat(100000)}1`])(
    'accepts %s',
    (value) => {
      expect(priceError(value)).toBeUndefined();
    },
  );

  it('stays quick on very long input', () => {
    expect(priceError('9'.repeat(100000))).toBe(DIGITS);
    expect(priceError(`${'0'.repeat(100000)}x`)).toBe(FORMAT);
    expect(priceError(`1.${'0'.repeat(100000)}`)).toBe(DECIMALS);
  });
});

describe('the Add price form values', () => {
  it('asks for every field', () => {
    expect(validatePrice({ productId: null, currency: null, listPrice: '   ' })).toEqual({
      productId: 'Product is required',
      currency: 'Currency is required',
      listPrice: REQUIRED,
    });
  });

  it('trims the price and sends it otherwise as typed', () => {
    expect(toPriceInput({ productId: 5, currency: 'USD', listPrice: '  -0.00 ' })).toEqual({ product_id: 5, currency: 'USD', list_price: '-0.00' });
    expect(toPriceInput({ productId: 5, currency: 'USD', listPrice: 'x' })).toBeNull();
    expect(toPriceInput({ productId: null, currency: 'USD', listPrice: '1' })).toBeNull();
  });

  it('maps server issues to fields and keeps the unknown ones', () => {
    expect(
      mapPriceIssues([
        { field: 'product_id', message: 'Unknown product' },
        { field: 'currency', message: 'Unsupported currency' },
        { field: 'list_price', message: DECIMALS },
        { field: 'is_active', message: 'Extra inputs are not permitted' },
      ]),
    ).toEqual({
      fields: { productId: 'Unknown product', currency: 'Unsupported currency', listPrice: DECIMALS },
      unmapped: ['is_active: Extra inputs are not permitted'],
    });
  });
});
