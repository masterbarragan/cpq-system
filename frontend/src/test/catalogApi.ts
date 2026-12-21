import { vi } from 'vitest';
import type { Category } from '../api/categories';
import type { Product } from '../api/products';
import { SEED, priceBooksResponse, productList } from './helpers';

/** The seeded categories as the product form lists them (id and name; API order). */
export const CATEGORY_ITEMS = [
  { id: 6, name: 'Accessories' },
  { id: 1, name: 'Hardware' },
  { id: 3, name: 'Networking' },
  { id: 7, name: 'Power' },
  { id: 5, name: 'Services' },
  { id: 2, name: 'Software' },
  { id: 4, name: 'Storage' },
];

const SEED_CATEGORIES: ReadonlyArray<[number, string]> = [
  [1, 'Hardware'],
  [2, 'Software'],
  [3, 'Networking'],
  [4, 'Storage'],
  [5, 'Services'],
  [6, 'Accessories'],
  [7, 'Power'],
];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export const issue = (field: string, msg: string, type = 'value_error') => ({ loc: ['body', field], msg, type });
export const detail = (status: number, ...issues: ReturnType<typeof issue>[]) => json({ detail: issues }, status);
/** Wrong-state 409, 404 and 405 carry a plain string `detail`. */
export const textDetail = (status: number, message: string) => json({ detail: message }, status);

type Handler = (body: Record<string, unknown>) => Response | Promise<Response> | undefined;

/** One request to /api/categories..., recorded for assertions and offered to `onCategory`. */
export interface CategoryCall {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
}

interface Options {
  /** Categories answer: the list, an HTTP failure, or never. */
  categories?: 'ok' | 'fail' | 'empty' | 'pending' | 'no-hardware';
  /** Fails the first N category-list requests, then answers normally (Retry). */
  categoryFailures?: number;
  /** Overrides the product POST answer; return undefined to fall through to the stateful default. */
  onPost?: Handler;
  /** Overrides any /api/categories request (list, one, create, rename, status change); undefined falls through. */
  onCategory?: (call: CategoryCall) => Response | Promise<Response> | undefined;
  /** Overrides any /api/products/{id} request (read one, update); undefined falls through to the stateful default. */
  onProduct?: (call: CategoryCall) => Response | Promise<Response> | undefined;
  rows?: typeof SEED;
}

interface CategoryState {
  id: number;
  name: string;
  active: boolean;
  created: string;
  updated: string;
  deactivated: string | null;
}

const NAME_MAX = 60;

/** Stateful test double of slices 002-004 and 007: products and categories, as the backend answers them. */
export function mockCatalogApi(options: Options = {}) {
  const rows = (options.rows ?? SEED).map((r) => [...r] as (typeof SEED)[number]);
  const posts: Array<Record<string, unknown>> = [];
  const patches: Array<{ id: number; body: Record<string, unknown> }> = [];
  // Product ids are stable: a row keeps its id when its SKU (and so its place in the list) changes.
  const rowIds = new Map(rows.map((r, i) => [r, i + 1]));
  const SKU_RE = /^(?=.{3,20}$)[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
  const categoryCalls: CategoryCall[] = [];
  // Product change log (slice 008), newest last; the GET answers it newest first like the backend.
  type ChangeEntry = { id: number; pid: number; field: string; old_value: string; new_value: string; changed_at: string };
  const changes: ChangeEntry[] = [];
  let changeClock = 0;
  const changeStamp = () => `2026-11-23T11:${String(2 + changeClock++).padStart(2, '0')}:13Z`;
  const logChange = (pid: number, at: string, field: string, from: string, to: string) =>
    changes.push({ id: changes.length + 1, pid, field, old_value: from, new_value: to, changed_at: at });
  let categoryFailures = options.categoryFailures ?? 0;
  let clock = 0;
  const stamp = () => `2026-11-23T10:${String(10 + clock++).padStart(2, '0')}:00Z`;
  const cats: CategoryState[] = SEED_CATEGORIES.map(([id, name]) => ({
    id,
    name,
    active: !(options.categories === 'no-hardware' && name === 'Hardware'),
    created: '2026-11-23T09:00:00Z',
    updated: '2026-11-23T09:00:00Z',
    deactivated: options.categories === 'no-hardware' && name === 'Hardware' ? '2026-11-23T09:00:00Z' : null,
  }));

  const view = (c: CategoryState): Category => ({
    id: c.id,
    name: c.name,
    is_active: c.active,
    product_count: rows.filter((r) => r[2] === c.name).length,
    created_at: c.created,
    updated_at: c.updated,
    deactivated_at: c.deactivated,
  });
  const find = (idText: string) => cats.find((c) => String(c.id) === idText);
  const nameIssue = (raw: unknown, ownId?: number): Response | null => {
    const name = typeof raw === 'string' ? raw.trim() : '';
    if (name === '') return detail(422, issue('name', 'Name is required'));
    if ([...name].length > NAME_MAX) return detail(422, issue('name', `At most ${NAME_MAX} characters`));
    const clash = cats.find((c) => c.name.toLowerCase() === name.toLowerCase() && c.id !== ownId);
    return clash ? detail(409, issue('name', `Category ${clash.name} already exists`, 'duplicate')) : null;
  };

  async function categoryApi(url: URL, init?: RequestInit): Promise<Response> {
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    const call: CategoryCall = { method, path: url.pathname + url.search, body };
    categoryCalls.push(call);
    const forced = await options.onCategory?.(call);
    if (forced) return forced;
    const [, , , idText, action] = url.pathname.split('/');

    if (idText === undefined) {
      if (method === 'POST') {
        const bad = nameIssue(body?.name);
        if (bad) return bad;
        const made: CategoryState = { id: Math.max(...cats.map((c) => c.id)) + 1, name: String(body?.name).trim(), active: true, created: stamp(), updated: '', deactivated: null };
        made.updated = made.created;
        cats.push(made);
        return json(view(made), 201);
      }
      if (options.categories === 'pending') return new Promise<Response>(() => {});
      if (options.categories === 'fail' || categoryFailures > 0) {
        categoryFailures = Math.max(0, categoryFailures - 1);
        return new Response('boom', { status: 500 });
      }
      if (options.categories === 'empty') return json({ items: [], total: 0 });
      const status = url.searchParams.get('status') ?? 'all';
      const items = cats
        .filter((c) => status === 'all' || (status === 'active') === c.active)
        .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id - b.id)
        .map(view);
      return json({ items, total: items.length });
    }

    if (!/^\d+$/.test(idText)) return detail(422, { loc: ['path', 'category_id'], msg: 'Input should be a valid integer', type: 'int_parsing' });
    const cat = find(idText);
    if (!cat) return textDetail(404, `Category ${idText} not found`);
    if (method === 'GET') return json(view(cat));
    if (method === 'PATCH') {
      const bad = nameIssue(body?.name, cat.id);
      if (bad) return bad;
      const next = String(body?.name).trim();
      if (next !== cat.name) {
        rows.forEach((r) => {
          if (r[2] === cat.name) r[2] = next;
        });
        cat.name = next;
        cat.updated = stamp();
      }
      return json(view(cat));
    }
    if (method === 'POST' && (action === 'deactivate' || action === 'reactivate')) {
      const activate = action === 'reactivate';
      if (cat.active === activate) return textDetail(409, `Category ${cat.name} is already ${activate ? 'active' : 'inactive'}`);
      cat.active = activate;
      cat.updated = stamp();
      cat.deactivated = activate ? null : cat.updated;
      return json(view(cat));
    }
    return textDetail(405, 'Method Not Allowed');
  }

  const productView = (row: (typeof SEED)[number]): Product => {
    const cat = cats.find((c) => c.name === row[2]);
    return {
      id: rowIds.get(row) ?? 0,
      sku: row[0],
      name: row[1],
      category: { id: cat?.id ?? 0, name: row[2] },
      is_active: row[3],
      created_at: '2026-11-23T09:00:00Z',
      updated_at: '2026-11-23T09:00:00Z',
      deactivated_at: row[3] ? null : '2026-11-23T09:00:00Z',
    };
  };

  async function productApi(url: URL, init?: RequestInit): Promise<Response> {
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    const forced = await options.onProduct?.({ method, path: url.pathname + url.search, body });
    if (forced) return forced;
    const [, , , idText = '', action] = url.pathname.split('/');
    if (action === 'changes') {
      if (!rows.some((r) => String(rowIds.get(r)) === idText)) return textDetail(404, `Product ${idText} not found`);
      if (method !== 'GET') return textDetail(405, 'Method Not Allowed');
      const items = changes
        .filter((c) => String(c.pid) === idText)
        .sort((a, b) => (a.changed_at === b.changed_at ? b.id - a.id : a.changed_at < b.changed_at ? 1 : -1))
        .map((c) => ({ id: c.id, field: c.field, old_value: c.old_value, new_value: c.new_value, changed_at: c.changed_at }));
      return json({ items, total: items.length });
    }
    const row = rows.find((r) => String(rowIds.get(r)) === idText);
    if (!row) return textDetail(404, `Product ${idText} not found`);
    if (method === 'GET') return json(productView(row));
    if (method === 'POST' && (action === 'deactivate' || action === 'reactivate')) {
      const activate = action === 'reactivate';
      if (row[3] === activate) return textDetail(409, `Product ${row[0]} is already ${activate ? 'active' : 'inactive'}`);
      row[3] = activate;
      const at = changeStamp();
      logChange(rowIds.get(row) ?? 0, at, 'is_active', String(!activate), String(activate));
      return json({ ...productView(row), updated_at: at, deactivated_at: activate ? null : at });
    }
    if (method !== 'PATCH' || body === null) return textDetail(405, 'Method Not Allowed');
    patches.push({ id: rowIds.get(row) ?? 0, body });
    if (Object.keys(body).length === 0) return detail(422, { loc: ['body'], msg: 'At least one field is required', type: 'value_error' });
    const bad = Object.keys(body).find((k) => !['sku', 'name', 'category_id'].includes(k));
    if (bad) return detail(422, issue(bad, 'Extra inputs are not permitted', 'extra_forbidden'));
    const next = [...row] as (typeof SEED)[number];
    if (body.sku !== undefined) {
      if (!SKU_RE.test(String(body.sku))) return detail(422, issue('sku', 'SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups'));
      if (rows.some((r) => r !== row && r[0] === body.sku)) return detail(409, issue('sku', `SKU ${String(body.sku)} already exists`, 'duplicate'));
      next[0] = String(body.sku);
    }
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (name === '') return detail(422, issue('name', 'Name is required'));
      if ([...name].length > 120) return detail(422, issue('name', 'At most 120 characters'));
      next[1] = name;
    }
    if (body.category_id !== undefined) {
      const cat = cats.find((c) => c.id === body.category_id);
      if (!cat) return detail(422, issue('category_id', 'Unknown category'));
      if (!cat.active && cat.name !== row[2]) return detail(422, issue('category_id', 'Category is inactive'));
      next[2] = cat.name;
    }
    const at = changeStamp();
    const pid = rowIds.get(row) ?? 0;
    (['sku', 'name', 'category'] as const).forEach((field, i) => {
      if (next[i] !== row[i]) logChange(pid, at, field, String(row[i]), String(next[i]));
    });
    row[0] = next[0];
    row[1] = next[1];
    row[2] = next[2];
    return json(productView(row));
  }

  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname.startsWith('/api/price-books')) return priceBooksResponse();
    if (url.pathname.startsWith('/api/categories')) return categoryApi(url, init);
    if (/^\/api\/products\/[^/]+(\/(de|re)activate|\/changes)?$/.test(url.pathname)) return productApi(url, init);
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push(body);
      const forced = await options.onPost?.(body);
      if (forced) return forced;
      const category = cats.find((c) => c.id === body.category_id);
      if (category && !category.active) return detail(422, issue('category_id', 'Category is inactive'));
      const categoryName = category?.name ?? 'Hardware';
      const made: (typeof SEED)[number] = [String(body.sku), String(body.name), categoryName, body.is_active === true];
      rows.push(made);
      rowIds.set(made, rows.length);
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
    const list = productList(sorted);
    list.items.forEach((p, i) => {
      p.category.id = cats.find((c) => c.name === p.category.name)?.id ?? p.category.id;
      p.id = rowIds.get(sorted[i] as (typeof SEED)[number]) ?? p.id;
    });
    return json(list);
  });
  vi.stubGlobal('fetch', fn);
  return { fn, posts, patches, rows, categoryCalls, cats, changes };
}

export const postCalls = (fn: ReturnType<typeof vi.fn>) =>
  fn.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST' && String(c[0]) === '/api/products');

/** Requests that change categories (POST / PATCH), in order. */
export const categoryWrites = (calls: readonly CategoryCall[]) => calls.filter((c) => c.method !== 'GET');

/** PATCH requests to /api/products/{id}, in order. */
export const patchCalls = (fn: ReturnType<typeof vi.fn>) =>
  fn.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'PATCH' && /^\/api\/products\//.test(String(c[0])));

/** POST /api/products/{id}/deactivate|reactivate requests, in order. */
export const statusCalls = (fn: ReturnType<typeof vi.fn>) =>
  fn.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST' && /^\/api\/products\/\d+\/(de|re)activate$/.test(String(c[0])));
