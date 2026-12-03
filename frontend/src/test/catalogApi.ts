import { vi } from 'vitest';
import type { Product } from '../api/products';
import { SEED, productList } from './helpers';

export const CATEGORY_ITEMS = [
  { id: 6, name: 'Accessories' },
  { id: 1, name: 'Hardware' },
  { id: 3, name: 'Networking' },
  { id: 7, name: 'Power' },
  { id: 5, name: 'Services' },
  { id: 2, name: 'Software' },
  { id: 4, name: 'Storage' },
];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export const issue = (field: string, msg: string, type = 'value_error') => ({ loc: ['body', field], msg, type });
export const detail = (status: number, ...issues: ReturnType<typeof issue>[]) => json({ detail: issues }, status);

type Handler = (body: Record<string, unknown>) => Response | Promise<Response> | undefined;

interface Options {
  /** Categories answer: the list, an HTTP failure, or never. */
  categories?: 'ok' | 'fail' | 'empty' | 'pending' | 'no-hardware';
  /** Fails the first N category requests, then answers normally (Retry). */
  categoryFailures?: number;
  /** Overrides the POST answer; return undefined to fall through to the stateful default. */
  onPost?: Handler;
  rows?: typeof SEED;
}

/** Stateful test double of slice 002-004: GET /api/products (sku order), GET /api/categories, POST /api/products. */
export function mockCatalogApi(options: Options = {}) {
  const rows = [...(options.rows ?? SEED)];
  const posts: Array<Record<string, unknown>> = [];
  let categoryFailures = options.categoryFailures ?? 0;

  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname === '/api/categories') {
      if (options.categories === 'pending') return new Promise<Response>(() => {});
      if (options.categories === 'fail' || categoryFailures > 0) {
        categoryFailures = Math.max(0, categoryFailures - 1);
        return new Response('boom', { status: 500 });
      }
      if (options.categories === 'empty') return json({ items: [] });
      if (options.categories === 'no-hardware') return json({ items: CATEGORY_ITEMS.filter((c) => c.name !== 'Hardware') });
      return json({ items: CATEGORY_ITEMS });
    }
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push(body);
      const forced = await options.onPost?.(body);
      if (forced) return forced;
      const categoryName = CATEGORY_ITEMS.find((c) => c.id === body.category_id)?.name ?? 'Hardware';
      rows.push([String(body.sku), String(body.name), categoryName, body.is_active === true]);
      const created: Product = {
        id: rows.length,
        sku: String(body.sku),
        name: String(body.name),
        category: { id: Number(body.category_id), name: categoryName },
        is_active: body.is_active === true,
        created_at: '2026-11-23T10:15:00Z',
        updated_at: '2026-11-23T10:15:00Z',
        deactivated_at: body.is_active === true ? null : '2026-11-23T10:15:00Z',
      };
      return json(created, 201);
    }
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const status = url.searchParams.get('status') ?? 'all';
    const sorted = rows
      .filter(([sku, name, cat, active]) => {
        if (status === 'active' && !active) return false;
        if (status === 'inactive' && active) return false;
        return q === '' || [sku, name, cat].some((v) => v.toLowerCase().includes(q));
      })
      .sort((a, b) => (a[0] < b[0] ? -1 : 1));
    return json(productList(sorted));
  });
  vi.stubGlobal('fetch', fn);
  return { fn, posts, rows };
}

export const postCalls = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST');
