import type { Category } from '../../api/categories';
import type { FieldIssue, Product, ProductCreate, ProductUpdate } from '../../api/products';
import { NAME_INVALID_MESSAGE, NAME_REQUIRED_MESSAGE, nameTooLongMessage, trimmedName, validateName } from '../../components/form/nameRules';
import { countErrors, fieldsNeedFixing, mapIssues, type MappedIssues } from '../../components/form/serverIssues';

export { fieldsNeedFixing, trimmedName, type MappedIssues };
export { NAME_INVALID_MESSAGE, NAME_REQUIRED_MESSAGE };

/** Messages are part of the contract: identical to backend/app/catalog/rules.py (en dashes included). */
export const SKU_MESSAGE = 'SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups';
export const CATEGORY_REQUIRED_MESSAGE = 'Category is required';
export const NAME_MAX_LENGTH = 120;
export const NAME_TOO_LONG_MESSAGE = nameTooLongMessage(NAME_MAX_LENGTH);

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

export function validate(values: FormValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!SKU_PATTERN.test(values.sku)) errors.sku = SKU_MESSAGE;
  const nameError = validateName(values.name, NAME_MAX_LENGTH);
  if (nameError !== undefined) errors.name = nameError;
  if (values.categoryId === null) errors.category = CATEGORY_REQUIRED_MESSAGE;
  return errors;
}

export function firstInvalid(errors: FieldErrors): FieldName | undefined {
  return FIELD_ORDER.find((f) => errors[f] !== undefined);
}

export function errorCount(errors: FieldErrors): number {
  return countErrors(errors);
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

/** One mapping path for 409 and 422: `loc`'s last element picks the field slot. */
export function mapServerIssues(issues: readonly FieldIssue[]): MappedIssues<FieldName> {
  return mapIssues(issues, SERVER_FIELDS);
}

/** The category a new product starts with: Hardware (id 1), but only while it is in the (active) list. */
export const DEFAULT_CATEGORY_ID = 1;
export function defaultCategoryId(categories: readonly Category[]): number | null {
  return categories.some((c) => c.id === DEFAULT_CATEGORY_ID) ? DEFAULT_CATEGORY_ID : null;
}

/** What the open product panel tells the page at the moment of a row click (slices 024 and 025). */
export interface DraftState {
  dirty: boolean;
  /** A save or a status change is running. */
  saving: boolean;
  /** Edit product only: the SKU as stored, which the question quotes. */
  storedSku?: string;
}

/**
 * Unsaved input in the New product panel (slice 024): SKU or Name not empty (spaces count), Active off, or a category
 * that was chosen and is not the default. `choice` is the user's pick (null = never touched), so categories that are
 * still loading, or a default that is not offered, never count as input.
 */
export function hasUnsavedInput(raw: { sku: string; name: string; isActive: boolean; choice: number | null }): boolean {
  return raw.sku !== '' || raw.name !== '' || !raw.isActive || (raw.choice !== null && raw.choice !== DEFAULT_CATEGORY_ID);
}

/** The id in `/catalog/:id/edit`: a positive integer, else null (the panel then shows "Product not found"). */
export function parseProductId(raw: string | undefined): number | null {
  return raw !== undefined && /^[1-9]\d*$/.test(raw) ? Number(raw) : null;
}

/**
 * Only the fields that differ from the stored product (slice 005 AC12). The name is compared trimmed, like the API.
 * An empty object means "nothing to save".
 */
export function changedFields(values: Pick<FormValues, 'sku' | 'name' | 'categoryId'>, stored: Product): ProductUpdate {
  const body: ProductUpdate = {};
  if (values.sku !== stored.sku) body.sku = values.sku;
  if (trimmedName(values.name) !== stored.name) body.name = trimmedName(values.name);
  if (values.categoryId !== null && values.categoryId !== stored.category.id) body.category_id = values.categoryId;
  return body;
}

/** "Unsaved changes" of the Edit product panel: one rule for enabling Save (005 AC12) and for asking (025). */
export function hasProductChanges(values: Pick<FormValues, 'sku' | 'name' | 'categoryId'>, stored: Product): boolean {
  return Object.keys(changedFields(values, stored)).length > 0;
}
