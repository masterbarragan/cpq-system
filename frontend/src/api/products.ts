import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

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

export class ApiError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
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
export function useProducts(query: ProductQuery = DEFAULT_QUERY) {
  const normalized: ProductQuery = { ...query, q: query.q.trim() };
  return useQuery({
    queryKey: [...productsKey, normalized],
    queryFn: ({ signal }) => fetchProducts(normalized, signal),
    placeholderData: keepPreviousData,
  });
}

/** Body of POST /api/products. `sku` is sent as typed (the API never transforms it). */
export interface ProductCreate {
  sku: string;
  name: string;
  category_id: number;
  is_active: boolean;
}

/** One entry of the FastAPI `detail[]` array; `field` is the last element of `loc`. */
export interface FieldIssue {
  field: string;
  message: string;
}

/** Failed create. `issues` is filled for 409/422 answers that carry the `detail[]` shape. */
export class ProductCreateError extends ApiError {
  readonly issues: readonly FieldIssue[];
  constructor(message: string, status: number | null, issues: readonly FieldIssue[] = []) {
    super(message, status);
    this.name = 'ProductCreateError';
    this.issues = issues;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Reads `{"detail":[{"loc":[...,"field"],"msg":"..."}]}`; anything else yields no issues. */
export function parseIssues(body: unknown): FieldIssue[] {
  if (!isRecord(body) || !Array.isArray(body.detail)) return [];
  const issues: FieldIssue[] = [];
  for (const entry of body.detail as unknown[]) {
    if (!isRecord(entry) || typeof entry.msg !== 'string' || !Array.isArray(entry.loc)) continue;
    const last = (entry.loc as unknown[]).at(-1);
    issues.push({ field: String(last ?? ''), message: entry.msg });
  }
  return issues;
}

export async function createProduct(body: ProductCreate): Promise<Product> {
  let res: Response;
  try {
    res = await fetch('/api/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ProductCreateError('The API is not reachable.', null);
  }
  if (res.ok) return (await res.json()) as Product;
  let issues: FieldIssue[] = [];
  if (res.status === 409 || res.status === 422) {
    try {
      issues = parseIssues(await res.json());
    } catch {
      issues = [];
    }
  }
  throw new ProductCreateError(`The API answered with status ${res.status}.`, res.status, issues);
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
    },
  });
}
