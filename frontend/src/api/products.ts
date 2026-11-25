import { useQuery } from '@tanstack/react-query';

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

export async function fetchProducts(signal?: AbortSignal): Promise<ProductList> {
  let res: Response;
  try {
    res = await fetch('/api/products', { signal, headers: { Accept: 'application/json' } });
  } catch {
    throw new ApiError('The API is not reachable.', null);
  }
  if (!res.ok) {
    throw new ApiError(`The API answered with status ${res.status}.`, res.status);
  }
  return (await res.json()) as ProductList;
}

export const productsKey = ['products'] as const;

export function useProducts() {
  return useQuery({ queryKey: productsKey, queryFn: ({ signal }) => fetchProducts(signal) });
}
