import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, sendJson } from './request';

/** `product_count` counts every product that uses the category, active or not. */
export interface Category {
  id: number;
  name: string;
  is_active: boolean;
  product_count: number;
  created_at: string;
  updated_at: string;
  deactivated_at: string | null;
}

export interface CategoryList {
  items: Category[];
  total: number;
}

export const CATEGORY_STATUSES = ['all', 'active', 'inactive'] as const;
export type CategoryStatus = (typeof CATEGORY_STATUSES)[number];

export const categoriesKey = ['categories'] as const;
export const categoryListKey = (status: CategoryStatus) => [...categoriesKey, 'list', status] as const;
export const categoryKey = (id: number) => [...categoriesKey, 'detail', id] as const;
/** Products show the category name everywhere, so a category change refreshes their queries too. */
const productsKey = ['products'] as const;

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  } catch {
    throw new ApiError('The API is not reachable.', null);
  }
  if (!res.ok) throw new ApiError(`The API answered with status ${res.status}.`, res.status);
  return (await res.json()) as T;
}

export function fetchCategories(status: CategoryStatus = 'all', signal?: AbortSignal): Promise<CategoryList> {
  return getJson<CategoryList>(status === 'all' ? '/api/categories' : `/api/categories?status=${status}`, signal);
}

export function fetchCategory(id: number, signal?: AbortSignal): Promise<Category> {
  return getJson<Category>(`/api/categories/${id}`, signal);
}

/** Categories sorted by name by the API. The product form asks for `active`, the Categories screen for `all`. */
export function useCategories(status: CategoryStatus = 'all', options: { refetchOnMount?: boolean | 'always' } = {}) {
  return useQuery({
    queryKey: categoryListKey(status),
    queryFn: ({ signal }) => fetchCategories(status, signal),
    refetchOnMount: options.refetchOnMount,
  });
}

/** One category for the edit panel. Always refetched when the panel opens (`product_count` moves with products). */
export function useCategory(id: number | null) {
  return useQuery({
    queryKey: categoryKey(id ?? 0),
    queryFn: ({ signal }) => fetchCategory(id ?? 0, signal),
    enabled: id !== null,
    refetchOnMount: 'always',
  });
}

/** A 404, or a 422 for an id the API cannot parse: the category does not exist. */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 422);
}

/** After any write: the category lists and the open panel refresh; products (names) and their form options follow. */
function useRefreshAfterWrite() {
  const queryClient = useQueryClient();
  return {
    settled: () => void queryClient.invalidateQueries({ queryKey: categoriesKey }),
    succeeded: (category: Category) => {
      queryClient.setQueryData(categoryKey(category.id), category);
      void queryClient.invalidateQueries({ queryKey: productsKey });
    },
  };
}

// networkMode 'always': offline must reach the "not reachable" banner, not pause the mutation and leave the form locked.

export function useCreateCategory() {
  const refresh = useRefreshAfterWrite();
  return useMutation({
    mutationFn: (name: string) => sendJson<Category>('POST', '/api/categories', { name }),
    networkMode: 'always',
    onSuccess: refresh.succeeded,
    onSettled: refresh.settled,
  });
}

export function useRenameCategory() {
  const refresh = useRefreshAfterWrite();
  return useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) => sendJson<Category>('PATCH', `/api/categories/${id}`, { name }),
    networkMode: 'always',
    onSuccess: refresh.succeeded,
    onSettled: refresh.settled,
  });
}

/** Deactivate / reactivate: a POST without a body. A wrong-state 409 refreshes the lists as well (onSettled). */
export function useSetCategoryActive() {
  const refresh = useRefreshAfterWrite();
  return useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      sendJson<Category>('POST', `/api/categories/${id}/${active ? 'reactivate' : 'deactivate'}`),
    networkMode: 'always',
    onSuccess: refresh.succeeded,
    onSettled: refresh.settled,
  });
}
