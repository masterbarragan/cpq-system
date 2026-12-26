import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, getJson, sendJson } from './request';

/** Computed by the API from today's UTC date; never derived in the browser. */
export type PriceBookValidity = 'current' | 'upcoming' | 'expired';

export interface PriceBook {
  id: number;
  name: string;
  /** `YYYY-MM-DD`, shown as the API sends it. */
  valid_from: string;
  /** `null` = open-ended. */
  valid_to: string | null;
  validity: PriceBookValidity;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deactivated_at: string | null;
  /** All prices of the book, active and inactive. */
  price_count: number;
}

export interface PriceBookList {
  items: PriceBook[];
  total: number;
}

/** `POST /api/price-books` body; `valid_to: null` = open-ended. */
export interface PriceBookInput {
  name: string;
  valid_from: string;
  valid_to: string | null;
}

export const priceBooksKey = ['price-books'] as const;
export const priceBookListKey = [...priceBooksKey, 'list'] as const;

export function fetchPriceBooks(signal?: AbortSignal): Promise<PriceBookList> {
  return getJson<PriceBookList>('/api/price-books', signal);
}

/** Every price book, active or not, in the API's order. Shared by the Price books page and the stepper. */
export function usePriceBooks() {
  return useQuery({ queryKey: priceBookListKey, queryFn: ({ signal }) => fetchPriceBooks(signal) });
}

export interface Price {
  id: number;
  price_book_id: number;
  product: { id: number; sku: string; name: string; is_active: boolean };
  currency: string;
  /** Exact decimal text with 4 decimals; never converted to a number. */
  list_price: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deactivated_at: string | null;
}

export interface PriceList {
  items: Price[];
  total: number;
}

/** One book, for its detail page. `id: null` (not an id) sends nothing. */
export function usePriceBook(id: number | null) {
  return useQuery({
    queryKey: [...priceBooksKey, 'detail', id],
    queryFn: ({ signal }) => getJson<PriceBook>(`/api/price-books/${id}`, signal),
    enabled: id !== null,
    refetchOnMount: 'always',
  });
}

/** The book's prices in the API's order. Re-read on every visit: product names and SKUs can change meanwhile. */
export function usePrices(id: number | null) {
  return useQuery({
    queryKey: [...priceBooksKey, 'prices', id],
    queryFn: ({ signal }) => getJson<PriceList>(`/api/price-books/${id}/prices`, signal),
    enabled: id !== null,
    refetchOnMount: 'always',
  });
}

/** Creates a book; the list (shared with the stepper) is read again, whatever the outcome. */
export function useCreatePriceBook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PriceBookInput) => sendJson<PriceBook>('POST', '/api/price-books', input),
    // Offline must reach the "not reachable" banner, not pause the mutation and leave the form locked.
    networkMode: 'always',
    onSettled: () => {
      // A first load still in flight may predate the write, and invalidating alone would reuse it: cancel it first.
      void queryClient.cancelQueries({ queryKey: priceBooksKey }).then(() => queryClient.invalidateQueries({ queryKey: priceBooksKey }));
    },
  });
}

/** `POST /api/price-books/{id}/prices` body; `list_price` is the typed decimal text. */
export interface PriceInput {
  product_id: number;
  currency: string;
  list_price: string;
}

/** Adds a price to a book. The book's prices, the book and the list (`price_count`) are read again. */
export function useAddPrice(bookId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PriceInput) => sendJson<Price>('POST', `/api/price-books/${bookId}/prices`, input),
    networkMode: 'always',
    onSettled: (_price, error) => {
      // After a 404 the form stays up with its message; reading the book again would swap the page for "not found".
      if (error instanceof ApiError && error.status === 404) return;
      void queryClient.cancelQueries({ queryKey: priceBooksKey }).then(() => queryClient.invalidateQueries({ queryKey: priceBooksKey }));
    },
  });
}
