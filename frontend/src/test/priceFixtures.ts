import { vi } from 'vitest';
import type { CurrencyList } from '../api/currencies';
import type { Price, PriceList } from '../api/priceBooks';
import { PRICE_BOOKS, priceBookList, productList, SEED } from './helpers';

export const CURRENCIES: CurrencyList = {
  items: [
    { code: 'EUR', name: 'Euro', minor_units: 2 },
    { code: 'GBP', name: 'Pound sterling', minor_units: 2 },
    { code: 'JPY', name: 'Japanese yen', minor_units: 0 },
    { code: 'USD', name: 'US dollar', minor_units: 2 },
  ],
  total: 4,
};

/** [price id, product id, currency, list price, active] */
type Row = [number, number, string, string, boolean];

function prices(bookId: number, rows: readonly Row[]): PriceList {
  const items: Price[] = rows.map(([id, productId, currency, list_price, is_active]) => {
    const [sku = '', name = '', , productActive = true] = SEED[productId - 1] ?? [];
    return {
      id,
      price_book_id: bookId,
      product: { id: productId, sku, name, is_active: productActive },
      currency,
      list_price,
      is_active,
      created_at: '2026-12-17T09:00:00Z',
      updated_at: '2026-12-17T09:00:00Z',
      deactivated_at: is_active ? null : '2026-12-17T09:00:00Z',
    };
  });
  return { items, total: items.length };
}

/** The seeded Standard prices (book 1), in API order. */
export const STANDARD = prices(1, [
  [1, 1, 'USD', '129.9000', true],
  [2, 2, 'GBP', '899.0000', true],
  [3, 3, 'USD', '2399.9900', true],
  [4, 4, 'EUR', '745.2500', true],
  [11, 5, 'EUR', '1150.0000', false],
  [5, 5, 'USD', '1250.0000', true],
  [6, 6, 'EUR', '3150.4950', true],
  [7, 7, 'USD', '499.0000', true],
  [8, 8, 'JPY', '150000.0000', true],
  [9, 9, 'USD', '1890.0000', true],
  [10, 10, 'USD', '1249.9900', true],
]);

/** The "QA display cases" book (5): the rounding edge cases. */
export const QA_CASES = prices(5, [
  [12, 1, 'USD', '0.0050', true],
  [13, 2, 'USD', '0.0049', true],
  [14, 3, 'JPY', '1234.5000', true],
  [15, 5, 'USD', '99999999999999.9999', true],
  [16, 7, 'GBP', '0.0000', true],
]);

const BOOK_PRICES: Record<number, PriceList> = { 1: STANDARD, 5: QA_CASES, 6: { items: [], total: 0 } };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export type Resource = 'book' | 'prices' | 'currencies';

/** The API of the detail page; `override` may answer (or fail) one of its three requests. */
export function mockPriceApi(override: (resource: Resource) => Response | Promise<Response> | undefined = () => undefined) {
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/api/currencies') return (await override('currencies')) ?? json(CURRENCIES);
    if (url === '/api/price-books') return json(priceBookList());
    const match = /^\/api\/price-books\/([0-9]+)(\/prices)?$/.exec(url);
    if (!match) return json(productList());
    const id = Number(match[1]);
    const resource: Resource = match[2] ? 'prices' : 'book';
    const answer = await override(resource);
    if (answer) return answer;
    const book = PRICE_BOOKS.find((b) => b.id === id);
    if (!book) return json({ detail: `Price book ${id} not found` }, 404);
    return json(resource === 'book' ? book : (BOOK_PRICES[id] ?? { items: [], total: 0 }));
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

export const jsonResponse = json;
