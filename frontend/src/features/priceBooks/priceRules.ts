/**
 * Price input rules (slice 018, reused by 019). String checks only: a price is never turned into a number.
 * Messages and their order are the contract of backend/app/schemas_money.py.
 */
import type { PriceInput } from '../../api/priceBooks';
import type { FieldIssue } from '../../api/request';
import { mapIssues, type MappedIssues } from '../../components/form/serverIssues';

export const PRICE_REQUIRED_MESSAGE = 'Price is required';
export const PRICE_NOT_STRING_MESSAGE = 'Price must be a string, e.g. "1249.99"';
export const PRICE_NEGATIVE_MESSAGE = 'Price cannot be negative';
export const PRICE_FORMAT_MESSAGE = 'Enter a number, e.g. 1249.99';
export const PRICE_DECIMALS_MESSAGE = 'At most 4 decimal places';
export const PRICE_DIGITS_MESSAGE = 'At most 14 digits before the decimal point';
export const PRODUCT_REQUIRED_MESSAGE = 'Product is required';
export const CURRENCY_REQUIRED_MESSAGE = 'Currency is required';

const MAX_DECIMALS = 4;
const MAX_INTEGER_DIGITS = 14;

// [0-9], not a Unicode digit class: ASCII digits only. No nested quantifiers, so long input stays linear.
const NUMBER = /^(-?)([0-9]+)(?:\.([0-9]+))?$/;

/**
 * The first broken rule of a price text, else undefined. Strict like the API: nothing is trimmed here (the forms trim
 * first). "-0" is zero and leading zeros do not count as digits.
 */
export function priceError(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return PRICE_REQUIRED_MESSAGE;
  if (typeof value !== 'string') return PRICE_NOT_STRING_MESSAGE;
  const match = NUMBER.exec(value);
  if (match === null) return PRICE_FORMAT_MESSAGE;
  const sign = match[1] ?? '';
  const integer = (match[2] ?? '').replace(/^0+/, '');
  const fraction = match[3] ?? '';
  if (sign !== '' && (integer !== '' || /[1-9]/.test(fraction))) return PRICE_NEGATIVE_MESSAGE;
  if (fraction.length > MAX_DECIMALS) return PRICE_DECIMALS_MESSAGE;
  if (integer.length > MAX_INTEGER_DIGITS) return PRICE_DIGITS_MESSAGE;
  return undefined;
}

/** What the Add price form holds: the chosen options and the price field's raw text. */
export interface PriceValues {
  productId: number | null;
  currency: string | null;
  listPrice: string;
}

export type PriceField = keyof PriceValues;
export type PriceFieldErrors = Partial<Record<PriceField, string>>;

/** In screen order: the first one with an error takes focus. */
const FIELDS: readonly PriceField[] = ['productId', 'currency', 'listPrice'];

export const firstInvalidPriceField = (errors: PriceFieldErrors): PriceField | undefined => FIELDS.find((field) => errors[field] !== undefined);

export function validatePrice(values: PriceValues): PriceFieldErrors {
  const errors: PriceFieldErrors = {};
  if (values.productId === null) errors.productId = PRODUCT_REQUIRED_MESSAGE;
  if (values.currency === null) errors.currency = CURRENCY_REQUIRED_MESSAGE;
  const price = priceError(values.listPrice.trim());
  if (price !== undefined) errors.listPrice = price;
  return errors;
}

/** The request body of a valid form, else null. The price is sent as typed, trimmed; the API normalises it. */
export function toPriceInput(values: PriceValues): PriceInput | null {
  if (values.productId === null || values.currency === null || Object.keys(validatePrice(values)).length > 0) return null;
  return { product_id: values.productId, currency: values.currency, list_price: values.listPrice.trim() };
}

export function mapPriceIssues(issues: readonly FieldIssue[]): MappedIssues<PriceField> {
  return mapIssues<PriceField>(issues, { product_id: 'productId', currency: 'currency', list_price: 'listPrice' });
}
