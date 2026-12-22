import { render } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { useEffect } from 'react';
import { vi } from 'vitest';
import type { PriceBook, PriceBookList } from '../api/priceBooks';
import type { Product, ProductList } from '../api/products';
import { App, makeQueryClient } from '../App';

const CATEGORY_IDS: Record<string, number> = { Hardware: 1, Software: 2, Networking: 3, Storage: 4, Services: 5, Accessories: 6, Power: 7 };

export const SEED: Array<[string, string, string, boolean]> = [
  ['CAB-CAT6A-50', 'Cat6A Patch Cable, 50-pack', 'Accessories', true],
  ['LIC-VPN-100', 'VPN Gateway License, 100 seats', 'Software', true],
  ['NET-SW48-POE', '48-Port PoE+ Managed Switch', 'Networking', true],
  ['SRV-EDGE-02', 'Edge Compute Node, fanless', 'Hardware', false],
  ['SRV-R740-01', 'Rack Server R740, 2x Xeon Silver, 128 GB', 'Hardware', true],
  ['STO-NAS-24T', 'NAS Appliance 24 TB, 4-bay', 'Storage', true],
  ['SUP-PRM-1Y', 'Premium Support, 1 year, 24x7', 'Services', true],
  ['SVC-INST-DAY', 'On-site Installation, per day', 'Services', true],
  ['SW-ERP-ENT', 'ERP Suite Enterprise License (per named user, annual)', 'Software', true],
  ['UPS-3KVA-RM', 'UPS 3 kVA Rack-mount, Line-interactive', 'Power', false],
];

export function productList(rows = SEED): ProductList {
  const items: Product[] = rows.map(([sku, name, category, active], i) => ({
    id: i + 1,
    sku,
    name,
    category: { id: CATEGORY_IDS[category] ?? 0, name: category },
    is_active: active,
    created_at: '2026-11-23T09:00:00Z',
    updated_at: '2026-11-23T09:00:00Z',
    deactivated_at: active ? null : '2026-11-23T09:00:00Z',
  }));
  return { items, total: items.length };
}

/** The seeded price books (slice 015), in API order. */
export const PRICE_BOOKS: readonly PriceBook[] = (
  [
    [6, 'Distributor', '2026-01-01', null, 'current', true, 0],
    [2, 'List 2025', '2025-01-01', '2025-12-31', 'expired', true, 2],
    [3, 'List 2030', '2030-01-01', null, 'upcoming', true, 1],
    [4, 'Partner (retired)', '2024-01-01', null, 'current', false, 1],
    [5, 'QA display cases', '2026-01-01', null, 'current', true, 5],
    [1, 'Standard', '2026-01-01', null, 'current', true, 11],
  ] as const
).map(([id, name, valid_from, valid_to, validity, is_active, price_count]) => ({
  price_count,
  id,
  name,
  valid_from,
  valid_to,
  validity,
  is_active,
  created_at: '2026-12-17T09:00:00Z',
  updated_at: '2026-12-17T09:00:00Z',
  deactivated_at: is_active ? null : '2026-12-17T09:00:00Z',
}));

export function priceBookList(items: readonly PriceBook[] = PRICE_BOOKS): PriceBookList {
  return { items: [...items], total: items.length };
}

export const isPriceBooksUrl = (input: unknown) => String(input).startsWith('/api/price-books');
export const priceBooksResponse = (body: PriceBookList = priceBookList()) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

/** Every product request answers `body`; the stepper's price-book request answers the seeded books. */
export function mockFetchOk(body: ProductList = productList()) {
  const fn = vi.fn(async (input?: RequestInfo | URL) =>
    isPriceBooksUrl(input) ? priceBooksResponse() : new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

export function mockFetchFail() {
  const fn = vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

/** matchMedia mock for '(prefers-color-scheme: light)'. Returns a setter that fires change events. */
export function mockOsTheme(initial: 'dark' | 'light') {
  let light = initial === 'light';
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        get matches() {
          return query.includes('light') ? light : !light;
        },
        media: query,
        addEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) => listeners.add(cb),
        removeEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) => listeners.delete(cb),
      }) as unknown as MediaQueryList,
  );
  return (next: 'dark' | 'light') => {
    light = next === 'light';
    listeners.forEach((cb) => cb({ matches: light } as MediaQueryListEvent));
  };
}

/** Current router location and navigate(), for URL assertions (no extra DOM, so axe is unaffected). */
export const router: { url: string; navigate: NavigateFunction | null } = { url: '', navigate: null };

function RouterProbe() {
  const loc = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    router.url = `${loc.pathname}${loc.search}`;
    router.navigate = navigate;
  });
  return null;
}

export function renderApp(path = '/catalog') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RouterProbe />
      <App client={makeQueryClient()} />
    </MemoryRouter>,
  );
}

/** Test double of the backend search/sort/filter contract (slice 003). Returns the mock so tests can inspect requested URLs. */
export function mockProductsApi() {
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    if (isPriceBooksUrl(input)) return priceBooksResponse();
    const url = new URL(String(input), 'http://localhost');
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const sort = url.searchParams.get('sort') ?? 'sku';
    const order = url.searchParams.get('order') ?? 'asc';
    const status = url.searchParams.get('status') ?? 'all';
    const rows = SEED.filter(([sku, name, cat, active]) => {
      if (status === 'active' && !active) return false;
      if (status === 'inactive' && active) return false;
      return q === '' || [sku, name, cat].some((v) => v.toLowerCase().includes(q));
    });
    const key = (r: (typeof SEED)[number]): string =>
      sort === 'name' ? r[1].toLowerCase() : sort === 'category' ? r[2].toLowerCase() : sort === 'status' ? (r[3] ? '0' : '1') : r[0];
    const dir = order === 'desc' ? -1 : 1;
    rows.sort((a, b) => (key(a) < key(b) ? -dir : key(a) > key(b) ? dir : a[0] < b[0] ? -1 : 1)); // tie-breaker: sku asc
    return new Response(JSON.stringify(productList(rows)), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

/** Catalog request URLs seen by a fetch mock, e.g. ['/api/products', '/api/products?q=lic'] (not the stepper's price books). */
export function requestedUrls(fn: ReturnType<typeof vi.fn>): string[] {
  return fn.mock.calls.filter((c) => !isPriceBooksUrl(c[0])).map((c) => String(c[0]));
}
