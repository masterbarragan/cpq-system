import type { Category } from '../../api/categories';
import type { FieldIssue, ProductCreate } from '../../api/products';

/** Messages are part of the contract: identical to backend/app/catalog/rules.py (en dashes included). */
export const SKU_MESSAGE = 'SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups';
export const NAME_REQUIRED_MESSAGE = 'Name is required';
export const NAME_INVALID_MESSAGE = 'Name contains invalid characters';
export const NAME_TOO_LONG_MESSAGE = 'At most 120 characters';
export const CATEGORY_REQUIRED_MESSAGE = 'Category is required';
export const NAME_MAX_LENGTH = 120;

/** Same rule as the server: 3-20 characters in groups of A-Z / 0-9 separated by single hyphens. */
const SKU_PATTERN = /^(?=.{3,20}$)[A-Z0-9]+(?:-[A-Z0-9]+)*$/;

export type FieldName = 'sku' | 'name' | 'category' | 'active';
/** Form order: the first invalid field in this order receives focus. */
export const FIELD_ORDER: readonly FieldName[] = ['sku', 'name', 'category', 'active'];
export type FieldErrors = Partial<Record<FieldName, string>>;

export interface FormValues {
  sku: string;
  name: string;
  categoryId: number | null;
  isActive: boolean;
}

/** Name as the server sees it: trimmed. Length is counted in code points (Python `len`), not UTF-16 units. */
export function trimmedName(name: string): string {
  return name.trim();
}

export function validate(values: FormValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!SKU_PATTERN.test(values.sku)) errors.sku = SKU_MESSAGE;
  const name = trimmedName(values.name);
  if (name === '') errors.name = NAME_REQUIRED_MESSAGE;
  else if (/[\p{Cc}\p{Cs}]/u.test(name)) errors.name = NAME_INVALID_MESSAGE; // control characters, lone surrogates
  else if ([...name].length > NAME_MAX_LENGTH) errors.name = NAME_TOO_LONG_MESSAGE;
  if (values.categoryId === null) errors.category = CATEGORY_REQUIRED_MESSAGE;
  return errors;
}

export function firstInvalid(errors: FieldErrors): FieldName | undefined {
  return FIELD_ORDER.find((f) => errors[f] !== undefined);
}

export function errorCount(errors: FieldErrors): number {
  return FIELD_ORDER.filter((f) => errors[f] !== undefined).length;
}

export function fieldsNeedFixing(count: number): string {
  return count === 1 ? '1 field needs fixing' : `${count} fields need fixing`;
}

/**
 * Upper-cases letters only. A letter whose upper-case form has a different length (e.g. "ß" -> "SS") is kept as typed,
 * so the text length never changes and the caret index stays valid; the format check then reports it.
 */
export function uppercaseSku(value: string): string {
  let out = '';
  for (const ch of value) {
    const up = ch.toUpperCase();
    out += /\p{L}/u.test(ch) && up.length === ch.length ? up : ch;
  }
  return out;
}

export function toCreateBody(values: FormValues): ProductCreate | null {
  if (values.categoryId === null) return null;
  return { sku: values.sku, name: trimmedName(values.name), category_id: values.categoryId, is_active: values.isActive };
}

const SERVER_FIELDS: Readonly<Record<string, FieldName>> = { sku: 'sku', name: 'name', category_id: 'category', is_active: 'active' };

export interface MappedIssues {
  fields: FieldErrors;
  /** Errors for fields the form does not have: shown in the banner, never swallowed. */
  unmapped: string[];
}

/** One mapping path for 409 and 422: `loc`'s last element picks the field slot. */
export function mapServerIssues(issues: readonly FieldIssue[]): MappedIssues {
  const fields: FieldErrors = {};
  const unmapped: string[] = [];
  for (const issue of issues) {
    const field = Object.hasOwn(SERVER_FIELDS, issue.field) ? SERVER_FIELDS[issue.field] : undefined;
    if (field === undefined) unmapped.push(`${issue.field}: ${issue.message}`);
    else if (fields[field] === undefined) fields[field] = issue.message;
  }
  return { fields, unmapped };
}

/** Default category: the one named "Hardware", else the first, else none. */
export function defaultCategoryId(categories: readonly Category[]): number | null {
  return (categories.find((c) => c.name === 'Hardware') ?? categories[0])?.id ?? null;
}
