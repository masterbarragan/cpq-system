import { useQuery } from '@tanstack/react-query';
import { getJson } from './request';

export interface Currency {
  /** ISO 4217. */
  code: string;
  name: string;
  /** Decimals shown for this currency. */
  minor_units: number;
}

export interface CurrencyList {
  items: Currency[];
  total: number;
}

export const currenciesKey = ['currencies'] as const;

export function fetchCurrencies(signal?: AbortSignal): Promise<CurrencyList> {
  return getJson<CurrencyList>('/api/currencies', signal);
}

/** Reference data with no API to change it: read once and kept for the session. An empty list (database not seeded yet) is read again. */
export function useCurrencies() {
  return useQuery({
    queryKey: currenciesKey,
    queryFn: ({ signal }) => fetchCurrencies(signal),
    staleTime: (query) => (query.state.data?.items.length ? Infinity : 0),
    gcTime: Infinity,
  });
}
