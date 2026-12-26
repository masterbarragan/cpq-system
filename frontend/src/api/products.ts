import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { categoriesKey } from './categories';
import { ApiError, sendJson } from './request';

export { ApiError, SubmitError, parseIssues, type FieldIssue } from './request';

export interface CategoryRef {
  id: number;
  name: string;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  category: CategoryRef;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deactivated_at: string | null;
}

export interface ProductList {
  items: Product[];
  total: number;
}

export const SORT_FIELDS = ['sku', 'name', 'category', 'status'] as const;
export type ProductSort = (typeof SORT_FIELDS)[number];
export type SortOrder = 'asc' | 'desc';
export const STATUS_FILTERS = ['all', 'active', 'inactive'] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];
export const MAX_QUERY_LENGTH = 100;

export interface ProductQuery {
  q: string;
  sort: ProductSort;
  order: SortOrder;
  status: StatusFilter;
}

export const DEFAULT_QUERY: ProductQuery = { q: '', sort: 'sku', order: 'asc', status: 'all' };

/** Query string for the API. Defaults are omitted, so the unfiltered request stays `/api/products`. */
export function productQueryString(query: ProductQuery): string {
  const params = new URLSearchParams();
  const q = query.q.trim();
  if (q !== '') params.set('q', q);
  if (query.sort !== DEFAULT_QUERY.sort) params.set('sort', query.sort);
  if (query.order !== DEFAULT_QUERY.order) params.set('order', query.order);
  if (query.status !== DEFAULT_QUERY.status) params.set('status', query.status);
  return params.toString();
}

export async function fetchProducts(query: ProductQuery = DEFAULT_QUERY, signal?: AbortSignal): Promise<ProductList> {
  const qs = productQueryString(query);
  let res: Response;
  try {
    res = await fetch(qs === '' ? '/api/products' : `/api/products?${qs}`, { signal, headers: { Accept: 'application/json' } });
  } catch {
    throw new ApiError('The API is not reachable.', null);
  }
  if (!res.ok) {
    throw new ApiError(`The API answered with status ${res.status}.`, res.status);
  }
  return (await res.json()) as ProductList;
}

export const productsKey = ['products'] as const;

/** Server-side search/sort/filter. Previous rows stay on screen while a new query loads. */
export function useProducts(query: ProductQuery = DEFAULT_QUERY, options: { refetchOnMount?: 'always' } = {}) {
  const normalized: ProductQuery = { ...query, q: query.q.trim() };
  return useQuery({
    queryKey: [...productsKey, normalized],
    queryFn: ({ signal }) => fetchProducts(normalized, signal),
    placeholderData: keepPreviousData,
    refetchOnMount: options.refetchOnMount,
  });
}

/** Body of POST /api/products. `sku` is sent as typed (the API never transforms it). */
export interface ProductCreate {
  sku: string;
  name: string;
  category_id: number;
  is_active: boolean;
}

export async function createProduct(body: ProductCreate): Promise<Product> {
  return sendJson<Product>('POST', '/api/products', body);
}

/** Creates a product, then marks every products query stale so the table, count and stepper refresh. */
export function useCreateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createProduct,
    // Offline must reach the "not reachable" banner, not pause the mutation and leave Save disabled.
    networkMode: 'always',
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: productsKey });
      void queryClient.invalidateQueries({ queryKey: categoriesKey }); // product_count of the category changed
    },
  });
}

export const productKey = (id: number) => [...productsKey, 'detail', id] as const;

async function getProduct(id: number, signal?: AbortSignal): Promise<Product> {
  let res: Response;
  try {
    res = await fetch(`/api/products/${id}`, { signal, headers: { Accept: 'application/json' } });
  } catch {
    throw new ApiError('The API is not reachable.', null);
  }
  if (!res.ok) throw new ApiError(`The API answered with status ${res.status}.`, res.status);
  return (await res.json()) as Product;
}

/** One product for the edit panel. Always re-read when the panel opens, so the form starts from the stored values. */
export function useProduct(id: number | null) {
  return useQuery({
    queryKey: productKey(id ?? 0),
    queryFn: ({ signal }) => getProduct(id ?? 0, signal),
    enabled: id !== null,
    refetchOnMount: 'always',
  });
}

/**
 * Deactivate / reactivate (slice 006): a POST without a body that answers the product. Success puts it in the open
 * panel and refreshes the lists. Any failure (409 wrong state, 404) re-reads the product, so the panel shows its
 * current state.
 */
export function useSetProductActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      sendJson<Product>('POST', `/api/products/${id}/${active ? 'reactivate' : 'deactivate'}`),
    networkMode: 'always',
    onSuccess: (product) => {
      queryClient.setQueryData(productKey(product.id), product);
      void queryClient.invalidateQueries({ queryKey: productChangesKey(product.id) });
    },
    onSettled: (_product, error, { id }) => {
      // Lists only on success; after a failure the detail is read again too (it may be stale).
      void queryClient.invalidateQueries({
        queryKey: productsKey,
        predicate: (q) => error !== null || q.queryKey[1] !== 'detail' || q.queryKey[2] !== id,
      });
    },
  });
}

/** Body of PATCH /api/products/{id}: only the changed fields, at least one. */
export interface ProductUpdate {
  sku?: string;
  name?: string;
  category_id?: number;
}

/** Saves the changed fields; the open panel gets the stored product, the lists and category counts refresh. */
export function useUpdateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: ProductUpdate }) => sendJson<Product>('PATCH', `/api/products/${id}`, body),
    networkMode: 'always',
    onSuccess: (product) => {
      queryClient.setQueryData(productKey(product.id), product);
      void queryClient.invalidateQueries({ queryKey: productChangesKey(product.id) });
      // Lists only: the detail query was just set from the answer.
      void queryClient.invalidateQueries({ queryKey: productsKey, predicate: (q) => q.queryKey[1] !== 'detail' });
      void queryClient.invalidateQueries({ queryKey: categoriesKey });
    },
  });
}

/** One entry of a product's change log (slice 008). `is_active` values are "true" / "false"; category values are names. */
export interface ProductChange {
  id: number;
  field: 'sku' | 'name' | 'category' | 'is_active';
  old_value: string;
  new_value: string;
  /** UTC, e.g. "2026-11-23T11:02:13Z". */
  changed_at: string;
}

export interface ProductChangeList {
  items: ProductChange[];
  total: number;
}

/** Kept outside `productsKey`, so list and detail invalidations never refetch the history. */
export const productChangesKey = (id: number) => ['product-changes', id] as const;

async function getProductChanges(id: number, signal?: AbortSignal): Promise<ProductChangeList> {
  let res: Response;
  try {
    res = await fetch(`/api/products/${id}/changes`, { signal, headers: { Accept: 'application/json' } });
  } catch {
    throw new ApiError('The API is not reachable.', null);
  }
  if (!res.ok) throw new ApiError(`The API answered with status ${res.status}.`, res.status);
  return (await res.json()) as ProductChangeList;
}

/** History of one product, newest first. */
export function useProductChanges(id: number) {
  return useQuery({
    queryKey: productChangesKey(id),
    queryFn: ({ signal }) => getProductChanges(id, signal),
    refetchOnMount: 'always',
  });
}
