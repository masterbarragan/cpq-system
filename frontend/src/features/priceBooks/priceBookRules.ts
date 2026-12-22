import type { PriceBookInput } from '../../api/priceBooks';
import type { FieldIssue } from '../../api/request';
import { DATE_FORMAT_MESSAGE, isIsoDate } from '../../components/form/dateRules';
import { trimmedName, validateName } from '../../components/form/nameRules';
import { mapIssues, type MappedIssues } from '../../components/form/serverIssues';

export const PRICE_BOOK_NAME_MAX = 60;
export const VALID_FROM_REQUIRED_MESSAGE = 'Valid from is required';
export const DATE_ORDER_MESSAGE = 'Valid to must be on or after valid from';

/** The inputs' raw text. */
export interface PriceBookValues {
  name: string;
  validFrom: string;
  validTo: string;
}

export type PriceBookField = keyof PriceBookValues;
export type PriceBookFieldErrors = Partial<Record<PriceBookField, string>>;

/** Unsaved input in the New price book panel: any field not empty (spaces count, as in slice 024). */
export const hasUnsavedInput = (values: PriceBookValues): boolean => FIELDS.some((field) => values[field] !== '');

/** What the panel tells the page at the moment of a row click. */
export interface DraftState {
  dirty: boolean;
  saving: boolean;
}

/** In screen order: the first one with an error takes focus. */
const FIELDS: readonly PriceBookField[] = ['name', 'validFrom', 'validTo'];

export const firstInvalidField = (errors: PriceBookFieldErrors): PriceBookField | undefined =>
  FIELDS.find((field) => errors[field] !== undefined);

/** The one rule that needs both dates: only judged when each is valid on its own. */
export function orderError(values: PriceBookValues): string | undefined {
  const from = values.validFrom.trim();
  const to = values.validTo.trim();
  return isIsoDate(from) && isIsoDate(to) && to < from ? DATE_ORDER_MESSAGE : undefined;
}

/** Each field on its own; the date order is `orderError`. */
export function validateFields(values: PriceBookValues): PriceBookFieldErrors {
  const errors: PriceBookFieldErrors = {};
  const name = validateName(values.name, PRICE_BOOK_NAME_MAX);
  if (name !== undefined) errors.name = name;
  const from = values.validFrom.trim();
  if (from === '') errors.validFrom = VALID_FROM_REQUIRED_MESSAGE;
  else if (!isIsoDate(from)) errors.validFrom = DATE_FORMAT_MESSAGE;
  const to = values.validTo.trim();
  if (to !== '' && !isIsoDate(to)) errors.validTo = DATE_FORMAT_MESSAGE;
  return errors;
}

export function toPriceBookInput(values: PriceBookValues): PriceBookInput {
  const to = values.validTo.trim();
  return { name: trimmedName(values.name), valid_from: values.validFrom.trim(), valid_to: to === '' ? null : to };
}

export function mapPriceBookIssues(issues: readonly FieldIssue[]): MappedIssues<PriceBookField> {
  return mapIssues<PriceBookField>(issues, { name: 'name', valid_from: 'validFrom', valid_to: 'validTo' });
}
