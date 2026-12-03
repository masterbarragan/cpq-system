import type { FieldIssue } from '../../api/request';
import { mapIssues, type MappedIssues } from '../../components/form/serverIssues';
import { validateName } from '../../components/form/nameRules';

export const CATEGORY_NAME_MAX = 60;
export type CategoryFieldName = 'name';
export type CategoryFieldErrors = Partial<Record<CategoryFieldName, string>>;

const SERVER_FIELDS: Readonly<Record<string, CategoryFieldName>> = { name: 'name' };

export function validateCategory(name: string): CategoryFieldErrors {
  const message = validateName(name, CATEGORY_NAME_MAX);
  return message === undefined ? {} : { name: message };
}

export function mapCategoryIssues(issues: readonly FieldIssue[]): MappedIssues<CategoryFieldName> {
  return mapIssues(issues, SERVER_FIELDS);
}

export function categoryCount(total: number): string {
  return `${total} ${total === 1 ? 'category' : 'categories'}`;
}

export function usageLine(productCount: number): string {
  if (productCount === 0) return 'Not used by any product';
  return `Used by ${productCount} ${productCount === 1 ? 'product' : 'products'}`;
}

/** The id in /catalog/categories/:id/edit, or null when it is not a plain number (shown as "Category not found"). */
export function parseCategoryId(raw: string | undefined): number | null {
  if (raw === undefined || !/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}
