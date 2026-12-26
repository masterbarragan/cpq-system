import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { Price } from '../api/priceBooks';
import { detail, issue, textDetail } from './catalogApi';
import { PRICE_BOOKS, mockOsTheme, priceBookList, productList, renderApp, router } from './helpers';
import { CURRENCIES, STANDARD } from './priceFixtures';

afterEach(() => {
  vi.unstubAllGlobals();
});

// jsdom has no layout/CSS: contrast and target sizes are covered by the style-guide ratios and browser axe (U10).
const AXE_OPTIONS = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  rules: { 'color-contrast': { enabled: false } },
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const offline = () => Promise.reject(new TypeError('Failed to fetch'));
const never = () => new Promise<Response>(() => {});

/** `list_price` as the API stores it: 4 decimals, no leading zeros, never -0 (enough for these tests). */
function stored(text: string): string {
  const [int = '', frac = ''] = text.replace('-', '').split('.');
  return `${int.replace(/^0+(?=[0-9])/, '')}.${frac.padEnd(4, '0')}`;
}

interface Options {
  onPatch?: (id: number, listPrice: string) => Response | Promise<Response>;
  /** GET of one price; undefined = the stored one. */
  onPrice?: (id: number) => Response | Promise<Response> | undefined;
  onBook?: () => Response | undefined;
  /** GET of the book's prices; undefined = the stored ones. */
  onPrices?: () => Promise<Response> | undefined;
}

/** A stateful API of book 1: a PATCH shows up in the next reads. */
function mockApi({ onPatch, onPrice, onBook, onPrices }: Options = {}) {
  let prices: Price[] = STANDARD.items.map((p) => ({ ...p }));
  const patches: Array<{ url: string; body: unknown }> = [];
  const gets: string[] = [];
  const set = (id: number, listPrice: string) => {
    prices = prices.map((p) => (p.id === id ? { ...p, list_price: listPrice } : p));
    return prices.find((p) => p.id === id);
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as { list_price: string };
        patches.push({ url, body });
        const id = Number(url.split('/').at(-1));
        return onPatch ? onPatch(id, body.list_price) : json(set(id, stored(body.list_price)));
      }
      gets.push(url);
      if (url === '/api/currencies') return json(CURRENCIES);
      if (url === '/api/price-books') return json(priceBookList());
      if (url.startsWith('/api/products')) return json(productList());
      const match = /^\/api\/price-books\/([0-9]+)(?:\/prices(?:\/([0-9]+))?)?$/.exec(url);
      const bookId = Number(match?.[1]);
      const book = PRICE_BOOKS.find((b) => b.id === bookId);
      if (match?.[2] !== undefined) {
        const id = Number(match[2]);
        const answer = onPrice?.(id);
        if (answer) return answer;
        if (!book) return textDetail(404, `Price book ${bookId} not found`);
        const price = prices.find((p) => p.id === id && p.price_book_id === bookId);
        return price ? json(price) : textDetail(404, `Price ${id} not found in price book ${bookId}`);
      }
      const answer = url.endsWith('/prices') ? await onPrices?.() : onBook?.();
      if (answer) return answer;
      if (!book) return textDetail(404, `Price book ${bookId} not found`);
      const items = prices.filter((p) => p.price_book_id === bookId);
      return json(url.endsWith('/prices') ? { items, total: items.length } : book);
    }),
  );
  return { patches, gets, set };
}

type User = ReturnType<typeof userEvent.setup>;
const panel = () => screen.queryByRole('region', { name: 'Edit price' });
const priceInput = () => screen.getByRole('textbox', { name: 'List price' });
const save = () => screen.getByRole('button', { name: 'Save' });
const row = (id: number) => screen.getByTestId(`price-row-${id}`);
const current = () => screen.getByTestId('price-table').querySelectorAll('[aria-current="true"]');
const shown = (id: number) => {
  const cell = screen.getByTestId(`price-cell-${id}-list-price`);
  return (within(cell).queryByTestId('precision-value') ?? within(cell).getByTestId('money')).textContent;
};
const sku = (id: number) => screen.getByTestId(`price-cell-${id}-sku`);

async function table() {
  return screen.findByTestId('price-table');
}

async function open(user: User, id: number, value: string) {
  await user.click(sku(id));
  await waitFor(() => expect(priceInput()).toHaveValue(value));
  await waitFor(() => expect(priceInput()).toHaveFocus());
}

async function retype(user: User, text: string) {
  await user.clear(priceInput());
  if (text !== '') await user.paste(text);
}

/** The panel of price 5, opened by URL and loaded. */
async function direct() {
  renderApp('/price-books/1/prices/5/edit');
  await table();
  await waitFor(() => expect(priceInput()).toHaveValue('1250.0000'));
}

describe('open from the table (AC7)', () => {
  it('a row click opens the panel with fixed product and currency, the exact price, the badge and Save disabled', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await table();
    await open(user, 5, '1250.0000');
    expect(router.url).toBe('/price-books/1/prices/5/edit');
    expect(screen.getByRole('heading', { level: 2, name: 'Edit price' })).toBeInTheDocument();
    expect(screen.getByTestId('price-product')).toHaveTextContent('SRV-R740-01 — Rack Server R740, 2x Xeon Silver, 128 GB');
    await waitFor(() => expect(screen.getByTestId('price-currency')).toHaveTextContent('USD — US dollar'));
    expect(screen.queryByRole('textbox', { name: /Product|Currency/ })).toBeNull();
    expect(screen.getByTestId('field-list-price-currency')).toHaveTextContent('USD');
    expect(within(screen.getByTestId('price-status')).getByTestId('status-badge')).toHaveTextContent('Active');
    expect(save()).toBeDisabled();
    expect(current()).toHaveLength(1);
    expect(row(5)).toHaveAttribute('aria-current', 'true');
    expect(row(11)).not.toHaveAttribute('aria-current'); // the same product in EUR
  });

  it('arrow keys and Enter open a row', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await table();
    row(1).focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(row(2)).toHaveFocus());
    await user.keyboard('{Enter}');
    await waitFor(() => expect(priceInput()).toHaveValue('899.0000'));
    expect(router.url).toBe('/price-books/1/prices/2/edit');
  });

  it.each(['precision-trigger', 'precision-value'])('a click on a %s opens the row once; hover still shows the tooltip', async (target) => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await table();
    const trigger = within(row(6)).getByTestId('precision-trigger');
    await user.click(screen.getByTestId('price-book-title')); // pointer modality: RAC opens on hover only for a pointer
    await user.hover(trigger);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('3,150.4950 EUR exact');
    await user.click(within(row(6)).getByTestId(target));
    await waitFor(() => expect(priceInput()).toHaveValue('3150.4950'));
    expect(router.url).toBe('/price-books/1/prices/6/edit');
    router.navigate?.(-1); // one history entry only
    await waitFor(() => expect(router.url).toBe('/price-books/1'));
  });

  it.each(['a virtual (screen reader) click', 'a press from the digits released on the padding'])('%s opens the row once', async (how) => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await table();
    const trigger = within(row(6)).getByTestId('precision-trigger');
    if (how.startsWith('a virtual')) fireEvent.click(trigger); // detail 0, no pointer events
    else {
      const digits = within(trigger).getByTestId('precision-value');
      await user.pointer([{ keys: '[MouseLeft>]', target: digits }, { target: trigger }, { keys: '[/MouseLeft]' }]);
    }
    await waitFor(() => expect(priceInput()).toHaveValue('3150.4950'));
    router.navigate?.(-1);
    await waitFor(() => expect(router.url).toBe('/price-books/1'));
  });

  it('Enter on a focused precision value opens the row, and arrows still reach it', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await table();
    row(6).focus();
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
    const trigger = within(row(6)).getByTestId('precision-trigger');
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(await screen.findByRole('tooltip')).toHaveTextContent('3,150.4950 EUR exact');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(priceInput()).toHaveValue('3150.4950'));
    expect(router.url).toBe('/price-books/1/prices/6/edit');
  });

  it('shows the Inactive badge, and switching rows resets the form to the new price', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await table();
    await open(user, 5, '1250.0000');
    await retype(user, '12.34567');
    await user.tab();
    await waitFor(() => expect(screen.getByTestId('field-list-price-error')).toBeInTheDocument());
    await open(user, 11, '1150.0000');
    expect(screen.queryByTestId('field-list-price-error')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull(); // no "unsaved changes" question (out of scope)
    expect(within(screen.getByTestId('price-status')).getByTestId('status-badge')).toHaveTextContent('Inactive');
    expect(current()).toHaveLength(1);
    expect(row(11)).toHaveAttribute('aria-current', 'true');
    await open(user, 5, '1250.0000');
    expect(api.patches).toEqual([]);
  });

  it('a click on the row being edited keeps what is typed', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await table();
    await open(user, 5, '1250.0000');
    await retype(user, '7');
    await user.click(sku(5));
    expect(priceInput()).toHaveValue('7');
  });

  it('"+ Add price" replaces the edit panel, and a row click replaces the add panel', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await table();
    await open(user, 5, '1250.0000');
    await user.click(screen.getByTestId('add-price'));
    await screen.findByRole('region', { name: 'Add price' });
    expect(panel()).toBeNull();
    expect(current()).toHaveLength(0);
    await user.click(priceInput());
    await user.paste('5');
    await open(user, 7, '499.0000');
    expect(screen.queryByRole('region', { name: 'Add price' })).toBeNull();
  });
});

describe('save (AC8, AC4)', () => {
  it('sends only the typed text, shows the banner and the stored value, and refreshes the row', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    await direct();
    await retype(user, '1299.995');
    expect(save()).toBeEnabled();
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('saved-banner')).toHaveTextContent('Price for SRV-R740-01 in USD updated'));
    expect(api.patches).toEqual([{ url: '/api/price-books/1/prices/5', body: { list_price: '1299.995' } }]);
    expect(priceInput()).toHaveValue('1299.9950');
    expect(save()).toBeDisabled();
    await waitFor(() => expect(priceInput()).toHaveFocus());
    await waitFor(() => expect(shown(5)).toBe('1,300.00'));
    await user.hover(within(row(5)).getByTestId('precision-trigger'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('1,299.9950 USD exact');
    expect(row(5)).toHaveAttribute('aria-current', 'true');
  });

  it('Save follows the text, not the amount; an equal value still ends "updated" with the canonical text', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    await direct();
    await retype(user, '1250');
    expect(save()).toBeEnabled();
    await retype(user, '1250.0000');
    expect(save()).toBeDisabled();
    await retype(user, '01250');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByTestId('saved-banner')).toBeInTheDocument());
    expect(priceInput()).toHaveValue('1250.0000');
    expect(save()).toBeDisabled();
    expect(api.patches).toHaveLength(1);
    await user.type(priceInput(), '1');
    expect(screen.queryByTestId('saved-banner')).toBeNull();
  });

  it('last save wins: a change made elsewhere since loading is overwritten without a conflict (AC11)', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    await direct();
    api.set(5, '1790.0000'); // another tab
    await retype(user, '1795');
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('saved-banner')).toBeInTheDocument());
    expect(api.patches.map((p) => p.body)).toEqual([{ list_price: '1795' }]); // no version or old value sent
    expect(priceInput()).toHaveValue('1795.0000');
  });

  it('a double submit sends one PATCH, and nothing can be left while it runs', async () => {
    const api = mockApi({ onPatch: never });
    const user = userEvent.setup();
    await direct();
    await retype(user, '2');
    await user.keyboard('{Enter}{Enter}');
    await user.click(save());
    expect(api.patches).toHaveLength(1);
    expect(priceInput()).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await user.keyboard('{Escape}');
    await user.click(sku(7));
    expect(router.url).toBe('/price-books/1/prices/5/edit');
  });

  it('"+ Add price" is ignored while a save runs, so a failure is still seen', async () => {
    let fail: (r: Response) => void = () => {};
    mockApi({ onPatch: () => new Promise<Response>((resolve) => (fail = resolve)) });
    const user = userEvent.setup();
    await direct();
    await retype(user, '2');
    await user.click(save());
    await user.click(screen.getByTestId('add-price'));
    expect(router.url).toBe('/price-books/1/prices/5/edit');
    expect(screen.getByTestId('add-price')).toHaveFocus();
    fail(textDetail(500, 'boom'));
    expect(await screen.findByTestId('error-banner-message')).toHaveTextContent('boom');
    await user.click(screen.getByTestId('add-price')); // works again once settled
    expect(router.url).toBe('/price-books/1/prices/new');
  });

  it('the row shows the saved price even when the list cannot be read again', async () => {
    let down = false;
    mockApi({ onPrices: () => (down ? offline() : undefined) });
    const user = userEvent.setup();
    await direct();
    down = true;
    await retype(user, '1400');
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('saved-banner')).toBeInTheDocument());
    await waitFor(() => expect(shown(5)).toBe('1,400.00'));
    expect(shown(11)).toBe('1,150.00');
  });

  it('typing the stored text back after a failed save clears the banner', async () => {
    mockApi({ onPatch: offline });
    const user = userEvent.setup();
    await direct();
    await retype(user, '3');
    await user.click(save());
    await screen.findByTestId('error-banner-message');
    await retype(user, '1250.0000');
    expect(save()).toBeDisabled();
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('a late answer for the previous price does not reach the new panel', async () => {
    let answer: (r: Response) => void = () => {};
    const api = mockApi({ onPatch: () => new Promise<Response>((resolve) => (answer = resolve)) });
    const user = userEvent.setup();
    await direct();
    await retype(user, '2');
    await user.click(save());
    // Rows are ignored while saving; Back / Forward or a typed address can still switch.
    router.navigate?.('/price-books/1/prices/7/edit');
    await waitFor(() => expect(priceInput()).toHaveValue('499.0000'));
    answer(json(api.set(5, '2.0000')));
    await waitFor(() => expect(shown(5)).toBe('2.00'));
    expect(priceInput()).toHaveValue('499.0000');
    expect(screen.queryByTestId('saved-banner')).toBeNull();
    await open(user, 1, '129.9000'); // the finished save no longer blocks row clicks
  });

  it('a re-read updates an untouched field', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    await direct();
    api.set(5, '1100.0000');
    // Reopening shows the cached price first, then the one read again.
    await user.click(screen.getByTestId('add-price'));
    await user.click(sku(5));
    await waitFor(() => expect(priceInput()).toHaveValue('1100.0000'));
    expect(save()).toBeDisabled();
  });

  it('a read after a failed save does not overwrite the typed text, and Save compares with the new value', async () => {
    const api = mockApi({
      onPatch: (id) => {
        api.set(id, '1300.0000'); // someone else saved in the meantime
        return offline();
      },
    });
    const user = userEvent.setup();
    await direct();
    await retype(user, '1300');
    await user.click(save());
    expect(await screen.findByTestId('error-banner')).toHaveTextContent('Could not save the price. The API is not reachable.');
    await waitFor(() => expect(shown(5)).toBe('1,300.00'));
    expect(priceInput()).toHaveValue('1300');
    expect(save()).toBeEnabled();
  });
});

describe('errors in the form (AC9)', () => {
  it('a bad price shows after blur and Save sends nothing', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    await direct();
    await retype(user, '1299.99500');
    expect(screen.queryByTestId('field-list-price-error')).toBeNull();
    await user.tab();
    await waitFor(() => expect(screen.getByTestId('field-list-price-error')).toHaveTextContent('At most 4 decimal places'));
    await user.click(save());
    expect(await screen.findByTestId('error-banner')).toHaveTextContent('1 field needs fixing');
    await waitFor(() => expect(priceInput()).toHaveFocus());
    expect(api.patches).toEqual([]);
  });

  it('an empty field and Save says "Price is required" and focuses the field', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    await direct();
    await retype(user, '');
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('field-list-price-error')).toHaveTextContent('Price is required'));
    expect(screen.getByTestId('error-banner')).toHaveTextContent('1 field needs fixing');
    await waitFor(() => expect(priceInput()).toHaveFocus());
    expect(priceInput()).toHaveAttribute('aria-invalid', 'true');
    expect(api.patches).toEqual([]);
  });

  it('a 422 goes under the field until it is edited', async () => {
    mockApi({ onPatch: () => detail(422, issue('list_price', 'Price cannot be negative')) });
    const user = userEvent.setup();
    await direct();
    await retype(user, '3');
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('field-list-price-error')).toHaveTextContent('Price cannot be negative'));
    expect(screen.getByTestId('error-banner')).toHaveTextContent('1 field needs fixing');
    await waitFor(() => expect(priceInput()).toHaveFocus());
    expect(priceInput()).toHaveValue('3');
    await user.type(priceInput(), '1');
    expect(screen.queryByTestId('field-list-price-error')).toBeNull();
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it.each([
    ['a 422 of another field', () => detail(422, issue('currency', 'Extra inputs are not permitted')), 'currency: Extra inputs are not permitted'],
    ['a 404', () => textDetail(404, 'Price 5 not found in price book 1'), 'Price 5 not found in price book 1'],
    ['a 500', () => textDetail(500, 'boom'), 'boom'],
    ['no network', offline, 'Could not save the price. The API is not reachable.'],
  ])('%s is shown in the banner and the typed text stays', async (_name, onPatch, message) => {
    mockApi({ onPatch });
    const user = userEvent.setup();
    await direct();
    await retype(user, '3');
    await user.click(save());
    expect(await screen.findByTestId('error-banner-message')).toHaveTextContent(message);
    expect(panel()).not.toBeNull();
    expect(priceInput()).toHaveValue('3');
    await waitFor(() => expect(save()).toBeEnabled());
  });

  it('after a 404 nothing is read again, so the typed text and the message stay', async () => {
    const api = mockApi({ onPatch: () => textDetail(404, 'Price 5 not found in price book 1') });
    const user = userEvent.setup();
    await direct();
    await retype(user, '3');
    const reads = api.gets.length;
    await user.click(save());
    await screen.findByTestId('error-banner');
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(api.gets).toHaveLength(reads);
  });
});

describe('not found and loading (AC10)', () => {
  it.each([
    ['1', '999', true],
    ['2', '5', true],
    ['1', '0', false],
    ['1', 'abc', false],
  ])('book %s price "%s": "Price not found", the table stays, Back returns to the book', async (book, price, asks) => {
    const api = mockApi();
    const user = userEvent.setup();
    renderApp(`/price-books/${book}/prices/${price}/edit`);
    expect(await screen.findByTestId('price-not-found')).toHaveTextContent('Price not found');
    expect(await table()).toBeInTheDocument();
    expect(api.gets.includes(`/api/price-books/${book}/prices/${price}`)).toBe(asks);
    await user.click(screen.getByRole('button', { name: 'Back to price book' }));
    expect(router.url).toBe(`/price-books/${book}`);
    expect(screen.queryByTestId('price-not-found')).toBeNull();
  });

  it('an unknown book says only that the book was not found', async () => {
    const api = mockApi();
    renderApp('/price-books/99/prices/5/edit');
    expect(await screen.findByText('Price book not found')).toBeInTheDocument();
    expect(screen.queryByTestId('price-not-found')).toBeNull();
    expect(panel()).toBeNull();
    expect(api.gets).not.toContain('/api/price-books/99/prices/5');
  });

  it('shows skeleton fields while the price loads', async () => {
    mockApi({ onPrice: never });
    renderApp('/price-books/1/prices/5/edit');
    expect(await screen.findByTestId('price-form-loading')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('price-form-loading-status')).toHaveTextContent('Loading price…');
    expect(screen.getByTestId('price-form-skeleton-list-price')).toBeInTheDocument();
  });

  it('a failed load offers Retry and Close', async () => {
    let down = true;
    mockApi({ onPrice: () => (down ? offline() : undefined) });
    const user = userEvent.setup();
    renderApp('/price-books/1/prices/5/edit');
    expect(await screen.findByTestId('price-form-error-state')).toHaveTextContent('Could not load the price');
    expect(screen.getByTestId('price-form-close')).toBeInTheDocument();
    down = false;
    await user.click(screen.getByTestId('price-form-retry'));
    await waitFor(() => expect(priceInput()).toHaveValue('1250.0000'));
  });
});

describe('closing, ids and accessibility (AC12)', () => {
  it.each(['Cancel', 'Escape'])('%s returns to the book with focus on the row, without a request', async (how) => {
    const api = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await table();
    await open(user, 5, '1250.0000');
    await retype(user, '1');
    if (how === 'Cancel') await user.click(screen.getByRole('button', { name: 'Cancel' }));
    else await user.keyboard('{Escape}');
    expect(router.url).toBe('/price-books/1');
    expect(panel()).toBeNull();
    await waitFor(() => expect(row(5)).toHaveFocus());
    expect(current()).toHaveLength(0);
    expect(api.patches).toEqual([]);
    await open(user, 5, '1250.0000'); // nothing typed before is kept
  });

  it('has the main test ids of the Edit price panel', async () => {
    mockApi();
    await direct();
    for (const id of [
      'price-form',
      'price-form-title',
      'price-form-body',
      'price-values',
      'price-product',
      'price-product-label',
      'price-currency',
      'price-currency-label',
      'field-list-price',
      'field-list-price-input',
      'field-list-price-currency',
      'price-status',
      'price-status-label',
      'form-actions',
      'form-cancel',
      'form-save',
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });

  it.each(['dark', 'light'] as const)('has no axe violations with the panel open and with errors (%s)', async (theme) => {
    mockOsTheme(theme);
    mockApi();
    const user = userEvent.setup();
    await direct();
    expect(document.documentElement.dataset.theme).toBe(theme);
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();
    await retype(user, '');
    await user.click(save());
    await screen.findByTestId('error-banner');
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('has no axe violations on "Price not found"', async () => {
    mockApi();
    renderApp('/price-books/1/prices/999/edit');
    await screen.findByTestId('price-not-found');
    await table();
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();
  });
});
