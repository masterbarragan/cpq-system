import { useQuery } from '@tanstack/react-query';
import { ApiError, type CategoryRef } from './products';

export type Category = CategoryRef;

export interface CategoryList {
  items: Category[];
}

export async function fetchCategories(signal?: AbortSignal): Promise<CategoryList> {
  let res: Response;
  try {
    res = await fetch('/api/categories', { signal, headers: { Accept: 'application/json' } });
  } catch {
    throw new ApiError('The API is not reachable.', null);
  }
  if (!res.ok) throw new ApiError(`The API answered with status ${res.status}.`, res.status);
  return (await res.json()) as CategoryList;
}

export const categoriesKey = ['categories'] as const;

/** Categories for the product form, already sorted by name by the API. */
export function useCategories() {
  return useQuery({ queryKey: categoriesKey, queryFn: ({ signal }) => fetchCategories(signal) });
}
