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

/** `PATCH /api/price-books/{id}` body: the changed fields only; `valid_to: null` = open-ended. */
export type PriceBookUpdate = Partial<PriceBookInput>;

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

const priceBookKey = (id: number | null) => [...priceBooksKey, 'detail', id] as const;

/** One book, for its detail page. `id: null` (not an id) sends nothing. */
export function usePriceBook(id: number | null) {
  return useQuery({
    queryKey: priceBookKey(id),
    queryFn: ({ signal }) => getJson<PriceBook>(`/api/price-books/${id}`, signal),
    enabled: id !== null,
    refetchOnMount: 'always',
  });
}

const pricesKey = (bookId: number | null) => [...priceBooksKey, 'prices', bookId] as const;

/** The book's prices in the API's order. Re-read on every visit: product names and SKUs can change meanwhile. */
export function usePrices(id: number | null) {
  return useQuery({
    queryKey: pricesKey(id),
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

const priceKey = (bookId: number, priceId: number | null) => [...priceBooksKey, 'price', bookId, priceId] as const;

/** One price, for the edit panel. `priceId: null` (not an id) sends nothing. */
export function usePrice(bookId: number, priceId: number | null) {
  return useQuery({
    queryKey: priceKey(bookId, priceId),
    queryFn: ({ signal }) => getJson<Price>(`/api/price-books/${bookId}/prices/${priceId}`, signal),
    enabled: priceId !== null,
    refetchOnMount: 'always',
  });
}

/** After a write of one price: the answer goes into the panel and the row, then everything is read again. */
function usePriceWrite(bookId: number, priceId: number) {
  const queryClient = useQueryClient();
  return {
    // Offline must reach the "not reachable" banner, not pause the mutation and leave the form locked.
    networkMode: 'always' as const,
    // Awaited before the form's own callback: the field shows the stored value as soon as its draft is dropped.
    onSuccess: async (price: Price) => {
      // A read still in flight may predate the write and would put the old value back.
      const listKey = pricesKey(bookId);
      await Promise.all([priceKey(bookId, priceId), listKey].map((queryKey) => queryClient.cancelQueries({ queryKey })));
      queryClient.setQueryData(priceKey(bookId, priceId), price);
      // The row is right even if the re-read below fails.
      queryClient.setQueryData<PriceList>(listKey, (list) => list && { ...list, items: list.items.map((p) => (p.id === price.id ? price : p)) });
    },
    onSettled: (_price: Price | undefined, error: Error | null) => {
      // After a 404 the form stays up with its message; reading again would swap it for "not found".
      if (error instanceof ApiError && error.status === 404) return;
      void queryClient.cancelQueries({ queryKey: priceBooksKey }).then(() => queryClient.invalidateQueries({ queryKey: priceBooksKey }));
    },
  };
}

/** Changes the list price (the only editable field); `listPrice` is the typed decimal text. */
export function useUpdatePrice(bookId: number, priceId: number) {
  return useMutation({
    mutationFn: (listPrice: string) => sendJson<Price>('PATCH', `/api/price-books/${bookId}/prices/${priceId}`, { list_price: listPrice }),
    ...usePriceWrite(bookId, priceId),
  });
}

/**
 * Deactivate (`false`) / reactivate (`true`), slice 020: a POST without a body that answers the price. A 409 (wrong
 * state, inactive product) reads the price again, so the panel shows its current state.
 */
export function useSetPriceActive(bookId: number, priceId: number) {
  return useMutation({
    mutationFn: (active: boolean) =>
      sendJson<Price>('POST', `/api/price-books/${bookId}/prices/${priceId}/${active ? 'reactivate' : 'deactivate'}`),
    ...usePriceWrite(bookId, priceId),
  });
}

/** The list's order (by lower-cased name, then id), so a renamed book moves at once; a re-read has the last word. */
function byName(a: PriceBook, b: PriceBook): number {
  const [x, y] = [a.name.toLowerCase(), b.name.toLowerCase()];
  return x < y ? -1 : x > y ? 1 : a.id - b.id;
}

/** After a write of one book: the answer goes into the page and the list, then everything is read again. */
function usePriceBookWrite(bookId: number) {
  const queryClient = useQueryClient();
  return {
    // Offline must reach the "not reachable" banner, not pause the mutation and leave the form locked.
    networkMode: 'always' as const,
    // Awaited before the form's own callback, as for a price write.
    onSuccess: async (book: PriceBook) => {
      // A read still in flight may predate the write and would put the old values back.
      await Promise.all([priceBookKey(bookId), priceBookListKey].map((queryKey) => queryClient.cancelQueries({ queryKey })));
      queryClient.setQueryData(priceBookKey(bookId), book);
      // The page and the list are right even if the re-read below fails.
      queryClient.setQueryData<PriceBookList>(
        priceBookListKey,
        (list) => list && { ...list, items: list.items.map((b) => (b.id === book.id ? book : b)).sort(byName) },
      );
    },
    onSettled: (_book: PriceBook | undefined, error: Error | null) => {
      // After a 404 the form stays up with its message; reading again would swap the page for "not found".
      if (error instanceof ApiError && error.status === 404) return;
      void queryClient.cancelQueries({ queryKey: priceBooksKey }).then(() => queryClient.invalidateQueries({ queryKey: priceBooksKey }));
    },
  };
}

/** Renames a book or changes its validity dates (slice 021). Its prices are not affected. */
export function useUpdatePriceBook(bookId: number) {
  return useMutation({
    mutationFn: (body: PriceBookUpdate) => sendJson<PriceBook>('PATCH', `/api/price-books/${bookId}`, body),
    ...usePriceBookWrite(bookId),
  });
}

/**
 * Deactivate (`false`) / reactivate (`true`), slice 022: a POST without a body that answers the book. A 409 (already in
 * that state) reads the book again, so the panel and the header show its current state.
 */
export function useSetPriceBookActive(bookId: number) {
  return useMutation({
    mutationFn: (active: boolean) => sendJson<PriceBook>('POST', `/api/price-books/${bookId}/${active ? 'reactivate' : 'deactivate'}`),
    ...usePriceBookWrite(bookId),
  });
}
