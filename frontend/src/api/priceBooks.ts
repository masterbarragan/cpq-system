import { useQuery } from '@tanstack/react-query';
import { getJson } from './request';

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
}

export interface PriceBookList {
  items: PriceBook[];
  total: number;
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
