import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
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

export function mockFetchOk(body: ProductList = productList()) {
  const fn = vi.fn(async () => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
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

export function renderApp(path = '/catalog') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App client={makeQueryClient()} />
    </MemoryRouter>,
  );
}
