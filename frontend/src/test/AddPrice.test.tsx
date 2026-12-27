import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { Price, PriceInput } from '../api/priceBooks';
import { detail, issue, textDetail } from './catalogApi';
import { PRICE_BOOKS, priceBookList, productList, renderApp, router, SEED } from './helpers';
import { CURRENCIES, STANDARD } from './priceFixtures';

afterEach(() => {
  vi.unstubAllGlobals();
});

// jsdom has no layout/CSS: colour contrast and target sizes are covered by the style-guide ratios and browser axe (U13).
const AXE_OPTIONS = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  rules: { 'color-contrast': { enabled: false } },
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const offline = () => Promise.reject(new TypeError('Failed to fetch'));
const never = () => new Promise<Response>(() => {});

type Override = () => Response | Promise<Response> | undefined;

interface Options {
  onPost?: (body: PriceInput) => Response | Promise<Response>;
  onProducts?: Override;
  onCurrencies?: Override;
  onBook?: Override;
}

/** `list_price` as the API stores it: 4 decimals, no leading zeros, never -0 (enough for these tests). */
function stored(text: string): string {
  const [int = '', frac = ''] = text.replace('-', '').split('.');
  return `${int.replace(/^0+(?=[0-9])/, '')}.${frac.padEnd(4, '0')}`;
}

/** A stateful API: a successful POST shows up in the next prices list (SKU, then currency) and `price_count`. */
function mockApi({ onPost, onProducts, onCurrencies, onBook }: Options = {}) {
  const prices: Record<number, Price[]> = { 1: [...STANDARD.items], 6: [] };
  const posts: Array<{ url: string; body: PriceInput }> = [];
  const gets: string[] = [];
  let nextId = 21;
  const add = (bookId: number, body: PriceInput) => {
    const [sku = '', name = ''] = SEED[body.product_id - 1] ?? [];
    const price: Price = {
      id: nextId++,
      price_book_id: bookId,
      product: { id: body.product_id, sku, name, is_active: true },
      currency: body.currency,
      list_price: stored(body.list_price),
      is_active: true,
      created_at: '2026-12-26T09:00:00Z',
      updated_at: '2026-12-26T09:00:00Z',
      deactivated_at: null,
    };
    const key = (p: Price) => `${p.product.sku} ${p.currency}`;
    prices[bookId] = [...(prices[bookId] ?? []), price].sort((a, b) => (key(a) < key(b) ? -1 : 1));
    return json(price, 201);
  };
  const books = () => PRICE_BOOKS.map((b) => ({ ...b, price_count: prices[b.id]?.length ?? b.price_count }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as PriceInput;
        posts.push({ url, body });
        return onPost ? onPost(body) : add(Number(url.split('/')[3]), body);
      }
      gets.push(url);
      if (url === '/api/currencies') return onCurrencies?.() ?? json(CURRENCIES);
      if (url === '/api/price-books') return json(priceBookList(books()));
      if (url.startsWith('/api/products')) {
        if (url !== '/api/products?status=active') return json(productList());
        const answer = onProducts?.();
        if (answer) return answer;
        const items = productList().items.filter((p) => p.is_active);
        return json({ items, total: items.length });
      }
      const match = /^\/api\/price-books\/([0-9]+)(\/prices)?$/.exec(url);
      const id = Number(match?.[1]);
      const book = books().find((b) => b.id === id);
      if (match?.[2] === undefined) {
        const answer = onBook?.();
        if (answer) return answer;
      }
      if (!book) return textDetail(404, `Price book ${id} not found`);
      return json(match?.[2] ? { items: prices[id] ?? [], total: prices[id]?.length ?? 0 } : book);
    }),
  );
  return { posts, gets, add };
}

type User = ReturnType<typeof userEvent.setup>;
const trigger = (field: 'product' | 'currency') => screen.getByTestId(`field-${field}-trigger`);
const priceInput = () => screen.getByRole('textbox', { name: 'List price' });
const save = () => screen.getByRole('button', { name: 'Save' });
const addButton = () => screen.getByTestId('add-price');
const panel = () => screen.queryByRole('region', { name: 'Add price' });
const errorOf = (field: 'product' | 'currency' | 'list-price') => screen.queryByTestId(`field-${field}-error`);
const rows = () => screen.queryAllByTestId(/^price-row-/);
const rowText = (id: number) =>
  within(screen.getByTestId(`price-row-${id}`))
    .getAllByRole('gridcell')
    .map((c) => c.textContent);

/** Both selects filled with their options. */
async function ready() {
  await screen.findByRole('region', { name: 'Add price' });
  await waitFor(() => {
    expect(screen.queryByTestId('field-product-loading')).toBeNull();
    expect(screen.queryByTestId('field-currency-loading')).toBeNull();
  });
}

async function openForm(user: User) {
  await screen.findByTestId('price-table');
  await user.click(addButton());
  await ready();
  await waitFor(() => expect(trigger('product')).toHaveFocus());
}

async function choose(user: User, field: 'product' | 'currency', testKey: string) {
  await user.click(trigger(field));
  await user.click(await screen.findByTestId(`field-${field}-option-${testKey}`));
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
}

async function fill(user: User, sku: string, currency: string, price: string) {
  await choose(user, 'product', sku);
  await choose(user, 'currency', currency);
  await user.click(priceInput());
  await user.paste(price);
}

const optionTexts = () => within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent);

describe('the form opens (AC9)', () => {
  it('"+ Add price" opens the panel at /prices/new, empty, with focus on Product', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    expect(router.url).toBe('/price-books/1/prices/new');
    expect(screen.getByRole('heading', { level: 2, name: 'Add price' })).toBeInTheDocument();
    expect(screen.getByTestId('field-product-value')).toHaveTextContent('Select a product');
    expect(screen.getByTestId('field-currency-value')).toHaveTextContent('Select a currency');
    expect(priceInput()).toHaveValue('');
    expect(priceInput()).toHaveAttribute('inputmode', 'decimal');
    expect(priceInput()).toHaveAttribute('type', 'text');
    expect(priceInput()).toBeRequired();
    expect(priceInput()).toHaveAccessibleDescription('Up to 4 decimals, e.g. 1249.99');
    expect(screen.queryByTestId('field-list-price-currency')).toBeNull();
    expect(screen.getByTestId('step-price-books')).toHaveAttribute('aria-current', 'step');
  });

  it('offers the 8 active products by SKU and the 4 currencies by code, then shows the code after the price', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await user.click(trigger('product'));
    expect(optionTexts()).toEqual(SEED.filter((r) => r[3]).map(([sku, name]) => `${sku} — ${name}`));
    expect(optionTexts()).toHaveLength(8);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(panel()).not.toBeNull(); // Escape closed the list only
    await user.click(trigger('currency'));
    expect(optionTexts()).toEqual(['EUR — Euro', 'GBP — Pound sterling', 'JPY — Japanese yen', 'USD — US dollar']);
    await user.click(screen.getByTestId('field-currency-option-GBP'));
    await waitFor(() => expect(screen.getByTestId('field-list-price-currency')).toHaveTextContent('GBP'));
    expect(priceInput()).toHaveAccessibleDescription(/GBP/);
    expect(api.gets).toContain('/api/products?status=active');
  });

  it('works from the keyboard: Enter opens, arrows and typing move, Enter chooses (AC14)', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await screen.findByTestId('price-table');
    addButton().focus();
    await user.keyboard('{Enter}');
    await ready();
    await waitFor(() => expect(trigger('product')).toHaveFocus());
    await user.keyboard('{Enter}');
    await screen.findByRole('listbox');
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    await waitFor(() => expect(screen.getByTestId('field-product-value')).toHaveTextContent('NET-SW48-POE'));
    // the value shows before the closing list has given focus back; a Tab in between would be lost
    await waitFor(() => expect(trigger('product')).toHaveFocus());
    await user.tab();
    await waitFor(() => expect(trigger('currency')).toHaveFocus());
    await user.keyboard(' ');
    await screen.findByRole('listbox');
    await user.keyboard('us');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByTestId('field-currency-value')).toHaveTextContent('USD — US dollar'));
  });

  it('opens straight from the URL, and "+ Add price" again focuses Product', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1/prices/new');
    await ready();
    await waitFor(() => expect(trigger('product')).toHaveFocus());
    await user.click(priceInput());
    await user.click(addButton());
    await waitFor(() => expect(trigger('product')).toHaveFocus());
    expect(router.url).toBe('/price-books/1/prices/new');
  });

  it.each(['99', 'abc', '0'])('book "%s" on the /prices/new route says not found, with no panel', async (id) => {
    const api = mockApi();
    renderApp(`/price-books/${id}/prices/new`);
    expect(await screen.findByText('Price book not found')).toBeInTheDocument();
    expect(panel()).toBeNull();
    expect(screen.queryByTestId('add-price')).toBeNull();
    expect(api.gets.filter((u) => u.startsWith('/api/products?'))).toEqual([]);
  });

  it('waits for the book: no panel while it loads or after it failed; Retry brings it', async () => {
    let down = true;
    mockApi({ onBook: () => (down ? offline() : undefined) });
    const user = userEvent.setup();
    renderApp('/price-books/1/prices/new');
    expect(await screen.findByTestId('error-state')).toBeInTheDocument();
    expect(panel()).toBeNull();
    down = false;
    await user.click(screen.getByTestId('retry'));
    await ready();
    await waitFor(() => expect(trigger('product')).toHaveFocus());
  });

  it('says when the options are still loading', async () => {
    mockApi({ onProducts: never, onCurrencies: never });
    const user = userEvent.setup();
    renderApp('/price-books/1/prices/new');
    await screen.findByRole('region', { name: 'Add price' });
    expect(screen.getByTestId('field-product-loading')).toHaveTextContent('Loading products…');
    expect(screen.getByTestId('field-currency-loading')).toHaveTextContent('Loading currencies…');
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('error-banner')).toHaveTextContent('3 fields need fixing'));
  });

  it('says when the options could not be loaded, and Retry reads them again', async () => {
    let down = true;
    mockApi({ onProducts: () => (down ? offline() : undefined), onCurrencies: () => (down ? offline() : undefined) });
    const user = userEvent.setup();
    renderApp('/price-books/1/prices/new');
    expect(await screen.findByTestId('field-product-load-error')).toHaveTextContent('Could not load products.');
    expect(await screen.findByTestId('field-currency-load-error')).toHaveTextContent('Could not load currencies.');
    down = false;
    await user.click(screen.getByTestId('field-product-retry'));
    await user.click(screen.getByTestId('field-currency-retry'));
    await waitFor(() => expect(screen.queryByTestId('field-product-load-error')).toBeNull());
    await waitFor(() => expect(screen.queryByTestId('field-currency-load-error')).toBeNull());
    await screen.findByTestId('price-table');
    await choose(user, 'product', 'SRV-R740-01');
    await choose(user, 'currency', 'GBP');
  });

  it('says when there are no active products', async () => {
    mockApi({ onProducts: () => json({ items: [], total: 0 }) });
    renderApp('/price-books/1/prices/new');
    expect(await screen.findByTestId('field-product-empty')).toHaveTextContent('There are no active products');
  });
});

describe('client validation (AC10)', () => {
  it('Save with everything empty sends nothing, shows three messages and focuses Product', async () => {
    const { posts } = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('error-banner')).toHaveTextContent('3 fields need fixing'));
    expect(errorOf('product')).toHaveTextContent('Product is required');
    expect(errorOf('currency')).toHaveTextContent('Currency is required');
    expect(errorOf('list-price')).toHaveTextContent('Price is required');
    expect(priceInput()).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(trigger('product')).toHaveFocus());
    expect(posts).toHaveLength(0);
    // Choosing clears that field's error and recounts.
    await choose(user, 'product', 'SRV-R740-01');
    await waitFor(() => expect(errorOf('product')).toBeNull());
    expect(screen.getByTestId('error-banner')).toHaveTextContent('2 fields need fixing');
  });

  it('shows the errors of the selects after they are left, not before', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    expect(errorOf('product')).toBeNull();
    await user.tab();
    await waitFor(() => expect(errorOf('product')).toHaveTextContent('Product is required'));
    expect(errorOf('currency')).toBeNull();
    await user.tab();
    await waitFor(() => expect(errorOf('currency')).toHaveTextContent('Currency is required'));
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it.each([
    ['1,249.99', 'Enter a number, e.g. 1249.99'],
    ['12.34567', 'At most 4 decimal places'],
    ['-5', 'Price cannot be negative'],
    ['100000000000000', 'At most 14 digits before the decimal point'],
    ['١٢٣', 'Enter a number, e.g. 1249.99'],
    ['NaN', 'Enter a number, e.g. 1249.99'],
    ['Infinity', 'Enter a number, e.g. 1249.99'],
    ['1299.99500', 'At most 4 decimal places'],
    ['   ', 'Price is required'],
  ])('the price %j reads "%s" after blur, and Save sends nothing', async (text, message) => {
    const { posts } = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await fill(user, 'SRV-R740-01', 'GBP', text);
    expect(errorOf('list-price')).toBeNull();
    await user.tab();
    await waitFor(() => expect(errorOf('list-price')).toHaveTextContent(message));
    await user.click(save());
    await waitFor(() => expect(priceInput()).toHaveFocus());
    expect(screen.getByTestId('error-banner')).toHaveTextContent('1 field needs fixing');
    expect(posts).toHaveLength(0);
  });

  it('a cleared price is required again', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await user.type(priceInput(), '5');
    await user.clear(priceInput());
    await user.tab();
    await waitFor(() => expect(errorOf('list-price')).toHaveTextContent('Price is required'));
  });
});

describe('server errors (AC11)', () => {
  const DUPLICATE = 'SRV-R740-01 already has a price in USD in this price book';

  it('a duplicate 409 goes under Product with the banner and focus, until Product changes', async () => {
    mockApi({ onPost: () => detail(409, issue('product_id', DUPLICATE, 'duplicate')) });
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await fill(user, 'SRV-R740-01', 'USD', '1.00');
    await user.click(save());
    await waitFor(() => expect(errorOf('product')).toHaveTextContent(DUPLICATE));
    expect(screen.getByTestId('error-banner')).toHaveTextContent('1 field needs fixing');
    await waitFor(() => expect(trigger('product')).toHaveFocus());
    expect(priceInput()).toHaveValue('1.00');
    expect(screen.getByTestId('price-count')).toHaveTextContent('11 prices');
    await choose(user, 'product', 'SUP-PRM-1Y');
    await waitFor(() => expect(errorOf('product')).toBeNull());
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('changing Currency also clears a duplicate 409, which names the currency', async () => {
    mockApi({ onPost: () => detail(409, issue('product_id', DUPLICATE, 'duplicate')) });
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await fill(user, 'SRV-R740-01', 'USD', '1.00');
    await user.click(save());
    await waitFor(() => expect(errorOf('product')).toHaveTextContent(DUPLICATE));
    await choose(user, 'currency', 'GBP');
    await waitFor(() => expect(errorOf('product')).toBeNull());
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('changing Currency keeps a product error that is not about the currency', async () => {
    mockApi({ onPost: () => detail(422, issue('product_id', 'Product is inactive')) });
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await fill(user, 'SRV-R740-01', 'USD', '1.00');
    await user.click(save());
    await waitFor(() => expect(errorOf('product')).toHaveTextContent('Product is inactive'));
    await choose(user, 'currency', 'GBP');
    await waitFor(() => expect(trigger('currency')).toHaveTextContent('GBP'));
    expect(errorOf('product')).toHaveTextContent('Product is inactive');
  });

  it('maps 422s to their fields and focuses the first', async () => {
    mockApi({
      onPost: () => detail(422, issue('currency', 'Unsupported currency'), issue('list_price', 'At most 4 decimal places')),
    });
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await fill(user, 'SRV-R740-01', 'GBP', '1');
    await user.click(save());
    await waitFor(() => expect(errorOf('currency')).toHaveTextContent('Unsupported currency'));
    expect(errorOf('list-price')).toHaveTextContent('At most 4 decimal places');
    expect(screen.getByTestId('error-banner')).toHaveTextContent('2 fields need fixing');
    await waitFor(() => expect(trigger('currency')).toHaveFocus());
  });

  it('"Product is inactive" reads the products again', async () => {
    const api = mockApi({ onPost: () => detail(422, issue('product_id', 'Product is inactive')) });
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await fill(user, 'SRV-R740-01', 'GBP', '1');
    const before = api.gets.filter((u) => u === '/api/products?status=active').length;
    await user.click(save());
    await waitFor(() => expect(errorOf('product')).toHaveTextContent('Product is inactive'));
    await waitFor(() => expect(api.gets.filter((u) => u === '/api/products?status=active').length).toBe(before + 1));
  });

  it.each([
    ['an unreachable API', offline, 'Could not add the price. The API is not reachable.'],
    ['a 404', () => textDetail(404, 'Price book 1 not found'), 'Could not add the price. Price book 1 not found'],
    ['a 500', () => new Response('boom', { status: 500 }), 'Could not add the price. The API answered with status 500.'],
  ])('%s is shown in the banner and what was typed stays', async (_, onPost, message) => {
    mockApi({ onPost });
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await fill(user, 'SRV-R740-01', 'GBP', '1050.5');
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('error-banner-message')).toHaveTextContent(message));
    expect(priceInput()).toHaveValue('1050.5');
    expect(screen.getByTestId('field-product-value')).toHaveTextContent('SRV-R740-01');
    await waitFor(() => expect(save()).toHaveFocus());
    expect(panel()).not.toBeNull();
  });
});

describe('success (AC12, AC13)', () => {
  it('announces the price, resets the form and shows the row, both counts updated', async () => {
    const { posts } = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await fill(user, 'SRV-R740-01', 'GBP', '1050.5');
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('saved-status')).toHaveTextContent('Price for SRV-R740-01 in GBP added'));
    expect(screen.getByTestId('saved-status')).toHaveAttribute('role', 'status');
    expect(posts).toEqual([{ url: '/api/price-books/1/prices', body: { product_id: 5, currency: 'GBP', list_price: '1050.5' } }]);
    await waitFor(() => expect(screen.getByTestId('price-count')).toHaveTextContent('12 prices'));
    const order = rows().map((r) => r.getAttribute('data-testid'));
    expect(order.slice(order.indexOf('price-row-11'), order.indexOf('price-row-11') + 3)).toEqual(['price-row-11', 'price-row-21', 'price-row-5']);
    expect(rowText(21)).toEqual(['Rack Server R740, 2x Xeon Silver, 128 GB', '1,050.50', 'GBP', 'Active']);
    expect(screen.getByTestId('field-product-value')).toHaveTextContent('Select a product');
    expect(screen.getByTestId('field-currency-value')).toHaveTextContent('Select a currency');
    expect(priceInput()).toHaveValue('');
    expect(screen.queryByTestId('field-list-price-currency')).toBeNull();
    await waitFor(() => expect(trigger('product')).toHaveFocus());
    expect(screen.queryByTestId('error-banner')).toBeNull();
    expect(errorOf('product')).toBeNull();

    // The banner goes with the next entry; the list's PRICES column has the new count.
    await user.type(priceInput(), '9');
    expect(screen.queryByTestId('saved-banner')).toBeNull();
    await user.click(screen.getByTestId('form-cancel'));
    await user.click(screen.getByTestId('back-to-price-books'));
    await waitFor(() => expect(screen.getByTestId('price-book-cell-1-prices')).toHaveTextContent('12'));
    expect(posts).toHaveLength(1);
  });

  it.each(['Cancel', 'Escape'])('%s closes without a request and focuses "+ Add price"', async (how) => {
    const { posts } = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await user.type(priceInput(), '9');
    if (how === 'Cancel') await user.click(screen.getByTestId('form-cancel'));
    else await user.keyboard('{Escape}');
    await waitFor(() => expect(panel()).toBeNull());
    expect(router.url).toBe('/price-books/1');
    await waitFor(() => expect(addButton()).toHaveFocus());
    expect(posts).toHaveLength(0);
    // Reopened, it is empty again.
    await user.click(addButton());
    await ready();
    expect(priceInput()).toHaveValue('');
  });

  it.each([false, true])('Escape on the closed Product select closes the panel (product chosen: %s)', async (chosen) => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    if (chosen) await choose(user, 'product', 'SRV-R740-01');
    await waitFor(() => expect(trigger('product')).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(panel()).toBeNull());
    await waitFor(() => expect(addButton()).toHaveFocus());
  });

  it('a row pressed right after Save, before the form has re-rendered, does not replace the form', async () => {
    mockApi({ onPost: () => new Promise<Response>(() => {}) });
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await fill(user, 'SUP-PRM-1Y', 'EUR', '450');
    fireEvent.click(save());
    fireEvent.click(screen.getByTestId('price-row-5'));
    expect(router.url).toBe('/price-books/1/prices/new');
    await waitFor(() => expect(screen.getByTestId('form-cancel')).toBeDisabled());
  });

  it('posts once while saving, locks the form and ignores Escape and Cancel', async () => {
    let release: () => void = () => {};
    let answer: () => Response = () => json({}, 500);
    const api = mockApi({
      onPost: () =>
        new Promise<Response>((resolve) => {
          release = () => resolve(answer());
        }),
    });
    answer = () => api.add(1, { product_id: 7, currency: 'EUR', list_price: '450' });
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await fill(user, 'SUP-PRM-1Y', 'EUR', '450');
    await user.dblClick(save());
    await waitFor(() => expect(save()).toBeDisabled());
    expect(priceInput()).toHaveAttribute('readonly');
    expect(trigger('product')).toBeDisabled();
    expect(trigger('currency')).toBeDisabled();
    expect(screen.getByTestId('form-cancel')).toBeDisabled();
    await user.click(screen.getByTestId('form-cancel'));
    await user.click(priceInput());
    await user.keyboard('{Enter}{Escape}');
    expect(panel()).not.toBeNull();
    expect(api.posts).toHaveLength(1);
    release();
    await waitFor(() => expect(screen.getByTestId('saved-status')).toHaveTextContent('Price for SUP-PRM-1Y in EUR added'));
    expect(api.posts).toHaveLength(1);
  });

  it('the empty state button opens the form; 0.005 shows as 0.01 with the exact value on focus (AC13)', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/6');
    const empty = await screen.findByTestId('empty-state');
    await user.click(within(empty).getByRole('button', { name: '+ Add price' }));
    await ready();
    expect(router.url).toBe('/price-books/6/prices/new');
    await waitFor(() => expect(trigger('product')).toHaveFocus());
    await user.click(within(screen.getByTestId('empty-state')).getByRole('button', { name: '+ Add price' }));
    await waitFor(() => expect(trigger('product')).toHaveFocus());
    await fill(user, 'CAB-CAT6A-50', 'USD', '0.005');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByTestId('price-count')).toHaveTextContent('1 price'));
    expect(screen.getByTestId('saved-status')).toHaveTextContent('Price for CAB-CAT6A-50 in USD added');
    const value = await screen.findByTestId('precision-trigger');
    expect(within(value).getByTestId('precision-value')).toHaveTextContent('0.01');
    expect(screen.getByTestId('price-cell-21-currency')).toHaveTextContent('USD');
    expect(screen.getByTestId('precision-hint')).toBeInTheDocument();
    // Keyboard first: from "+ Add price", Tab into the grid and arrow to the list price.
    const grid = screen.getByRole('grid', { name: 'Prices' });
    addButton().focus();
    await user.tab();
    await waitFor(() => expect(grid.contains(document.activeElement)).toBe(true));
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
    await waitFor(() => expect(value).toHaveFocus());
    expect(await screen.findByRole('tooltip')).toHaveTextContent('0.0050 USD exact');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    await user.click(screen.getByTestId('price-book-title'));
    await user.hover(value);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('0.0050 USD exact');
  });

  it.each([
    ['  12.50 ', '12.50', '12.50'],
    ['-0.00', '-0.00', '0.00'],
    ['00000000000000001', '00000000000000001', '1.00'],
    ['99999999999999.9999', '99999999999999.9999', '100,000,000,000,000.00'],
  ])('the price %j is sent as %j and shown as %s', async (typed, sent, shown) => {
    const { posts } = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/6');
    await screen.findByTestId('empty-state');
    await user.click(addButton());
    await ready();
    await fill(user, 'SW-ERP-ENT', 'GBP', typed);
    await user.tab();
    expect(errorOf('list-price')).toBeNull();
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('price-cell-21-list-price').textContent).toContain(shown));
    expect(posts[0]?.body.list_price).toBe(sent);
    expect(screen.queryByTestId('field-list-price-error')).toBeNull();
  });
});

describe('accessibility and test ids (AC14)', () => {
  it.each(['dark', 'light'])('has no axe violations with the panel open, a list open and errors shown, %s', async (theme) => {
    mockApi();
    window.localStorage.setItem('cpq.theme', theme);
    const user = userEvent.setup();
    const { container } = renderApp('/price-books/1');
    await openForm(user);
    expect(document.documentElement.dataset.theme).toBe(theme);
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
    await user.click(trigger('product'));
    const popover = await screen.findByTestId('field-product-popover');
    expect(await axe(popover, { ...AXE_OPTIONS, rules: { ...AXE_OPTIONS.rules, region: { enabled: false } } })).toHaveNoViolations();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('error-banner')).toHaveTextContent('3 fields need fixing'));
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('exposes the test ids of the form', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await openForm(user);
    await choose(user, 'currency', 'USD');
    const ids = [
      'price-book-layout',
      'price-book-table-column',
      'price-book-toolbar',
      'add-price',
      'price-form',
      'price-form-title',
      'price-form-body',
      'saved-status',
      ...['product', 'currency'].flatMap((n) => ['', '-group', '-label', '-required', '-trigger', '-value', '-caret'].map((p) => `field-${n}${p}`)),
      'field-list-price',
      'field-list-price-label',
      'field-list-price-required',
      'field-list-price-row',
      'field-list-price-input',
      'field-list-price-currency',
      'field-list-price-hint',
      'form-actions',
      'form-cancel',
      'form-save',
    ];
    for (const id of ids) expect(screen.getByTestId(id)).toBeInTheDocument();
    await user.click(trigger('product'));
    for (const id of ['field-product-popover', 'field-product-listbox', 'field-product-option-SRV-R740-01']) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });
});
