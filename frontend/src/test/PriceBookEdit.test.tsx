import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { PriceBook, PriceBookUpdate } from '../api/priceBooks';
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

const ORDER = 'Valid to must be on or after valid from';
const ORDER_FROM = 'Valid from must be on or before valid to';
const FORMAT = 'Enter a date as YYYY-MM-DD';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const offline = () => Promise.reject(new TypeError('Failed to fetch'));
const never = () => new Promise<Response>(() => {});

/** A response that waits until the test releases it. */
function deferred() {
  let release: (res: Response) => void = () => {};
  const response = new Promise<Response>((resolve) => {
    release = resolve;
  });
  return { response, release: (res: Response) => act(async () => release(res)) };
}

interface Options {
  onPatch?: (id: number, body: PriceBookUpdate) => Response | Promise<Response>;
  /** GET of one book / of the list; undefined = the stored ones. */
  onBook?: (id: number) => Response | Promise<Response> | undefined;
  onList?: () => Promise<Response> | undefined;
  /** POST of a price. */
  onPost?: () => Promise<Response>;
}

/** A stateful price-book API: a PATCH shows up in the next reads, the list ordered by name. */
function mockApi({ onPatch, onBook, onList, onPost }: Options = {}) {
  let books: PriceBook[] = PRICE_BOOKS.map((b) => ({ ...b }));
  const patches: Array<{ url: string; body: PriceBookUpdate }> = [];
  const gets: string[] = [];
  const set = (id: number, change: Partial<PriceBook>) => {
    books = books.map((b) => (b.id === id ? { ...b, ...change } : b)).sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1));
    return books.find((b) => b.id === id) as PriceBook;
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as PriceBookUpdate;
        patches.push({ url, body });
        const id = Number(url.split('/').at(-1));
        return onPatch ? onPatch(id, body) : json(set(id, body));
      }
      if (init?.method === 'POST') return onPost ? onPost() : never();
      gets.push(url);
      if (url === '/api/currencies') return json(CURRENCIES);
      if (url.startsWith('/api/products')) return json(productList());
      if (url === '/api/price-books') return (await onList?.()) ?? json(priceBookList(books));
      const match = /^\/api\/price-books\/([0-9]+)(\/prices(?:\/([0-9]+))?)?$/.exec(url);
      const id = Number(match?.[1]);
      const book = books.find((b) => b.id === id);
      if (match?.[3] !== undefined) return json(STANDARD.items.find((p) => p.id === Number(match[3])));
      if (match?.[2] !== undefined) {
        const items = id === 1 ? STANDARD.items : [];
        return book ? json({ items, total: items.length }) : textDetail(404, `Price book ${id} not found`);
      }
      return (await onBook?.(id)) ?? (book ? json(book) : textDetail(404, `Price book ${id} not found`));
    }),
  );
  return { patches, gets, set };
}

type User = ReturnType<typeof userEvent.setup>;
const panel = () => screen.queryByRole('region', { name: 'Edit price book' });
const nameInput = () => screen.getByRole('textbox', { name: 'Name' });
const fromInput = () => screen.getByRole('textbox', { name: 'Valid from' });
const toInput = () => screen.getByRole('textbox', { name: 'Valid to' });
const save = () => screen.getByRole('button', { name: 'Save' });
const editButton = () => screen.getByRole('button', { name: 'Edit details' });
const errorOf = (field: string) => screen.queryByTestId(`field-${field}-error`);
const banner = () => screen.queryByTestId('error-banner');
const h1 = () => screen.getByRole('heading', { level: 1 });
const validity = () => screen.getByTestId('validity-line');

async function retype(user: User, input: () => HTMLElement, text: string) {
  await user.clear(input());
  if (text !== '') await user.type(input(), text);
}

/** The panel, opened with the button of the loaded page. */
async function open(id = 6) {
  const user = userEvent.setup();
  renderApp(`/price-books/${id}`);
  await user.click(await screen.findByRole('button', { name: 'Edit details' }));
  await waitFor(() => expect(nameInput()).toHaveFocus());
  return user;
}

describe('the panel (AC7)', () => {
  it('"Edit details" opens it at /price-books/6/edit with the stored values, the badge and Save disabled', async () => {
    mockApi();
    await open();
    expect(router.url).toBe('/price-books/6/edit');
    expect(screen.getByRole('heading', { level: 2, name: 'Edit price book' })).toBeInTheDocument();
    expect(nameInput()).toHaveValue('Distributor');
    expect(fromInput()).toHaveValue('2026-01-01');
    expect(toInput()).toHaveValue('');
    expect(toInput()).toHaveAccessibleDescription('Leave empty for no end date');
    expect(within(screen.getByTestId('price-book-form-status')).getByTestId('status-badge')).toHaveTextContent('Active');
    expect(save()).toBeDisabled();
    expect(screen.getByTestId('price-table')).toBeInTheDocument();
  });

  it('opens by URL with focus in Name, and shows an inactive book as Inactive', async () => {
    mockApi();
    renderApp('/price-books/4/edit');
    await screen.findByRole('region', { name: 'Edit price book' });
    await waitFor(() => expect(nameInput()).toHaveFocus());
    expect(nameInput()).toHaveValue('Partner (retired)');
    expect(within(screen.getByTestId('price-book-form-status')).getByTestId('status-badge')).toHaveTextContent('Inactive');
  });

  it('Save follows the difference from the stored values; spaces around the name are no difference', async () => {
    const api = mockApi();
    const user = await open();
    await retype(user, nameInput, 'X');
    expect(save()).toBeEnabled();
    await retype(user, nameInput, 'Distributor');
    expect(save()).toBeDisabled();
    await retype(user, nameInput, '  Distributor ');
    expect(nameInput()).toHaveValue('  Distributor ');
    expect(save()).toBeDisabled();
    await user.keyboard('{Enter}');
    await retype(user, toInput, '2029-12-31');
    expect(save()).toBeEnabled();
    await user.clear(toInput());
    expect(save()).toBeDisabled();
    expect(api.patches).toEqual([]);
  });

  it('sends only the changed fields, trimmed', async () => {
    const api = mockApi();
    const user = await open();
    await retype(user, fromInput, '2026-02-01');
    await user.click(save());
    await screen.findByTestId('saved-banner');
    await retype(user, nameInput, '  Distributor EU ');
    await user.click(save());
    await waitFor(() => expect(api.patches).toHaveLength(2));
    expect(api.patches.map((p) => p.body)).toEqual([{ valid_from: '2026-02-01' }, { name: 'Distributor EU' }]);
    expect(api.patches[0]?.url).toBe('/api/price-books/6');
  });

  it('clearing Valid to sends null', async () => {
    const api = mockApi();
    const user = await open(2);
    await user.clear(toInput());
    await user.click(save());
    await screen.findByTestId('saved-banner');
    expect(api.patches[0]?.body).toEqual({ valid_to: null });
    expect(validity()).toHaveTextContent('Valid 2025-01-01 → open-ended');
  });
});

describe('save (AC8)', () => {
  it('updates banner, H1, validity line and the list in its sorted place; the panel keeps the saved values', async () => {
    const api = mockApi();
    const user = await open();
    await retype(user, nameInput, 'Zulu 2026');
    await retype(user, toInput, '2029-12-31');
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('saved-banner')).toHaveTextContent('Price book Zulu 2026 updated'));
    expect(screen.getByTestId('saved-status')).toHaveAttribute('role', 'status');
    expect(api.patches[0]?.body).toEqual({ name: 'Zulu 2026', valid_to: '2029-12-31' });
    expect(h1()).toHaveTextContent('Zulu 2026');
    expect(validity()).toHaveTextContent('Valid 2026-01-01 → 2029-12-31 · Current');
    expect(panel()).toBeInTheDocument();
    expect(router.url).toBe('/price-books/6/edit');
    expect(nameInput()).toHaveValue('Zulu 2026');
    expect(toInput()).toHaveValue('2029-12-31');
    expect(save()).toBeDisabled();
    await waitFor(() => expect(nameInput()).toHaveFocus());
    await user.click(screen.getByTestId('back-to-price-books'));
    const rows = await screen.findAllByTestId(/^price-book-row-/);
    expect(rows.at(-1)).toHaveAttribute('data-testid', 'price-book-row-6');
    expect(screen.getByTestId('step-price-books-sub')).toHaveTextContent('6 price books');
  });

  it('is right from the answer alone when the re-reads fail', async () => {
    let written = false;
    const fail = () => (written ? Promise.resolve(new Response('boom', { status: 500 })) : undefined);
    const api = mockApi({
      onBook: fail,
      onList: fail,
      onPatch: (id, body) => {
        written = true;
        return json(api.set(id, body));
      },
    });
    const user = await open();
    await retype(user, nameInput, 'Zulu');
    await user.click(save());
    await screen.findByTestId('saved-banner');
    await waitFor(() => expect(api.gets.filter((u) => u === '/api/price-books/6').length).toBeGreaterThan(1));
    expect(h1()).toHaveTextContent('Zulu');
    expect(nameInput()).toHaveValue('Zulu');
    await user.click(screen.getByTestId('back-to-price-books'));
    const rows = await screen.findAllByTestId(/^price-book-row-/);
    expect(rows.map((r) => r.getAttribute('data-testid')).at(-1)).toBe('price-book-row-6');
  });

  it('a double submit sends one PATCH; while it runs, Cancel, Escape, rows and header buttons do nothing', async () => {
    const reply = deferred();
    const api = mockApi({ onPatch: () => reply.response });
    const user = await open(1);
    await retype(user, nameInput, 'Standard 2');
    await user.keyboard('{Enter}{Enter}');
    expect(api.patches).toHaveLength(1);
    await waitFor(() => expect(nameInput()).toHaveAttribute('readonly'));
    await user.keyboard('{Escape}');
    await user.click(screen.getByTestId('price-cell-5-sku'));
    await user.click(screen.getByRole('button', { name: '+ Add price' }));
    await user.click(editButton());
    expect(router.url).toBe('/price-books/1/edit');
    expect(nameInput()).toHaveValue('Standard 2');
    await reply.release(json(api.set(1, { name: 'Standard 2' })));
    await screen.findByTestId('saved-banner');
    // Released: the buttons answer again.
    await user.click(screen.getByRole('button', { name: '+ Add price' }));
    expect(router.url).toBe('/price-books/1/prices/new');
  });

  it('the buttons are ignored from the moment of the request, before anything has re-rendered', async () => {
    mockApi({ onPatch: never });
    const user = await open(1);
    await retype(user, nameInput, 'Standard 2');
    const form = screen.getByTestId('price-book-form-body') as HTMLFormElement;
    const add = screen.getByRole('button', { name: '+ Add price' });
    act(() => {
      form.requestSubmit();
      add.click();
    });
    expect(router.url).toBe('/price-books/1/edit');
  });

  it('two submits before anything has re-rendered send one PATCH', async () => {
    const api = mockApi({ onPatch: never });
    const user = await open();
    await retype(user, nameInput, 'Zulu');
    const form = screen.getByTestId('price-book-form-body') as HTMLFormElement;
    act(() => {
      form.requestSubmit();
      form.requestSubmit();
    });
    await waitFor(() => expect(nameInput()).toHaveAttribute('readonly'));
    expect(api.patches).toHaveLength(1);
  });

  it('"Edit details" is ignored while "Add price" is saving', async () => {
    mockApi({ onPost: never });
    const user = userEvent.setup();
    renderApp('/price-books/1/prices/new');
    await user.click(await screen.findByTestId('field-product-trigger'));
    await user.click(await screen.findByTestId('field-product-option-SRV-R740-01'));
    await user.click(screen.getByTestId('field-currency-trigger'));
    await user.click(await screen.findByTestId('field-currency-option-GBP'));
    await user.type(screen.getByRole('textbox', { name: 'List price' }), '10');
    await user.click(save());
    await user.click(editButton());
    expect(router.url).toBe('/price-books/1/prices/new');
  });

  it('a late answer does not reach the panel of another book', async () => {
    const reply = deferred();
    const api = mockApi({ onPatch: () => reply.response });
    // Book 2 is visited first, so it is cached and its page never passes through a loading state.
    const user = await open(2);
    act(() => void router.navigate?.('/price-books/6/edit'));
    await waitFor(() => expect(nameInput()).toHaveValue('Distributor'));
    await retype(user, nameInput, 'Zulu');
    await user.click(save());
    act(() => void router.navigate?.('/price-books/2/edit'));
    await waitFor(() => expect(nameInput()).toHaveValue('List 2025'));
    await reply.release(json(api.set(6, { name: 'Zulu' })));
    expect(nameInput()).toHaveValue('List 2025');
    expect(h1()).toHaveTextContent('List 2025');
    expect(screen.queryByTestId('saved-banner')).toBeNull();
  });

  it('leaving during a save unlocks the page for the next book', async () => {
    mockApi({ onPatch: () => deferred().response }); // never answers
    const user = await open(2);
    act(() => void router.navigate?.('/price-books/6/edit'));
    await waitFor(() => expect(nameInput()).toHaveValue('Distributor'));
    await retype(user, nameInput, 'Zulu');
    await user.click(save());
    act(() => void router.navigate?.('/price-books/2/edit'));
    await waitFor(() => expect(nameInput()).toHaveValue('List 2025'));
    await user.click(screen.getByTestId('add-price'));
    expect(router.url).toBe('/price-books/2/prices/new');
  });

  it('a re-read updates untouched fields only, and they do not count as changes', async () => {
    let second = false;
    const gate = deferred();
    mockApi({ onBook: () => (second ? gate.response : undefined) });
    const user = userEvent.setup();
    renderApp('/price-books/6');
    await screen.findByTestId('price-table');
    // Visit again: the cached book is shown while it is read anew.
    await user.click(screen.getByTestId('back-to-price-books'));
    second = true;
    await user.click(await screen.findByTestId('price-book-row-6'));
    await user.click(await screen.findByRole('button', { name: 'Edit details' }));
    await retype(user, nameInput, 'Typed');
    await gate.release(json({ ...PRICE_BOOKS[0], name: 'Theirs', valid_from: '2026-03-01' }));
    await waitFor(() => expect(fromInput()).toHaveValue('2026-03-01'));
    expect(nameInput()).toHaveValue('Typed');
    await retype(user, nameInput, 'Theirs');
    expect(save()).toBeDisabled();
  });

  it('a field typed back to the stored text is untouched again: a later re-read does not make it a change', async () => {
    let second = false;
    const gate = deferred();
    mockApi({ onBook: () => (second ? gate.response : undefined) });
    const user = userEvent.setup();
    renderApp('/price-books/6');
    await screen.findByTestId('price-table');
    await user.click(screen.getByTestId('back-to-price-books'));
    second = true;
    await user.click(await screen.findByTestId('price-book-row-6'));
    await user.click(await screen.findByRole('button', { name: 'Edit details' }));
    await retype(user, nameInput, 'X');
    await retype(user, nameInput, 'Distributor');
    await gate.release(json({ ...PRICE_BOOKS[0], name: 'Theirs' }));
    await waitFor(() => expect(nameInput()).toHaveValue('Theirs'));
    expect(save()).toBeDisabled();
  });
});

describe('errors in the form (AC9)', () => {
  it('the order error shows under Valid to after blur and blocks Save; correcting either date clears it', async () => {
    const api = mockApi();
    const user = await open();
    await retype(user, toInput, '2025-12-31');
    expect(errorOf('valid-to')).toBeNull();
    await user.tab();
    expect(errorOf('valid-to')).toHaveTextContent(ORDER);
    await user.click(save());
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    expect(toInput()).toHaveFocus();
    expect(api.patches).toEqual([]);
    await retype(user, fromInput, '2025-01-01');
    expect(errorOf('valid-to')).toBeNull();
    expect(banner()).toBeNull();
    await retype(user, fromInput, '2026-01-01');
    expect(errorOf('valid-to')).toHaveTextContent(ORDER);
    await retype(user, toInput, '2026-01-01');
    expect(errorOf('valid-to')).toBeNull();
  });

  it('checks the fields in the browser and focuses the first invalid one', async () => {
    const api = mockApi();
    const user = await open();
    await user.clear(nameInput());
    await retype(user, fromInput, '2027-02-29');
    await user.click(save());
    expect(errorOf('name')).toHaveTextContent('Name is required');
    expect(errorOf('valid-from')).toHaveTextContent(FORMAT);
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('2 fields need fixing');
    expect(nameInput()).toHaveFocus();
    expect(api.patches).toEqual([]);
  });

  it('a duplicate name shows under Name with the banner and focus', async () => {
    const api = mockApi({ onPatch: () => detail(409, issue('name', 'Price book Standard already exists', 'duplicate')) });
    const user = await open();
    await retype(user, nameInput, 'standard');
    await user.click(save());
    await waitFor(() => expect(errorOf('name')).toHaveTextContent('Price book Standard already exists'));
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    await waitFor(() => expect(nameInput()).toHaveFocus());
    expect(api.patches).toHaveLength(1);
    expect(h1()).toHaveTextContent('Distributor');
    await retype(user, nameInput, 'Distributor');
    expect(banner()).toBeNull();
    expect(errorOf('name')).toBeNull();
  });

  it.each([
    ['Valid from', 'valid_from', ORDER_FROM],
    ['Valid to', 'valid_to', ORDER],
  ] as const)('a server order error shows under %s and goes when the other date is edited', async (label, field, message) => {
    mockApi({ onPatch: () => detail(422, issue(field, message)) });
    const user = await open();
    const own = () => screen.getByRole('textbox', { name: label });
    const other = field === 'valid_from' ? toInput : fromInput;
    await retype(user, own, '2027-01-01');
    await user.click(save());
    const id = field.replace('_', '-');
    await waitFor(() => expect(errorOf(id)).toHaveTextContent(message));
    await waitFor(() => expect(own()).toHaveFocus());
    await retype(user, other, field === 'valid_from' ? '2030-01-01' : '2026-02-01');
    expect(errorOf(id)).toBeNull();
    expect(banner()).toBeNull();
  });

  it('a conflict with a changed stored end date is one error, under Valid from', async () => {
    const api = mockApi({
      onPatch: (id) => {
        api.set(id, { valid_to: '2026-06-30' }); // someone else ended the book meanwhile
        return detail(422, issue('valid_from', ORDER_FROM));
      },
    });
    const user = await open();
    await retype(user, fromInput, '2026-07-01');
    await user.click(save());
    await waitFor(() => expect(toInput()).toHaveValue('2026-06-30'));
    expect(errorOf('valid-from')).toHaveTextContent(ORDER_FROM);
    expect(errorOf('valid-to')).toBeNull();
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
  });

  it.each([
    ['offline', offline, 'Could not save the price book. The API is not reachable.'],
    ['404', () => textDetail(404, 'Price book 6 not found'), 'Price book 6 not found'],
  ] as const)('a failed save (%s) keeps the form; returning to the stored values clears the banner', async (kind, answer, message) => {
    const api = mockApi({ onPatch: answer });
    const user = await open();
    await retype(user, nameInput, 'Zulu');
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('error-banner-message')).toHaveTextContent(message));
    expect(nameInput()).toHaveValue('Zulu');
    await waitFor(() => expect(save()).toHaveFocus());
    if (kind === '404') expect(api.gets.filter((u) => u === '/api/price-books/6')).toHaveLength(1);
    await retype(user, nameInput, 'Distributor');
    expect(banner()).toBeNull();
  });
});

describe('not found (AC10)', () => {
  it('/price-books/99/edit shows only the page state', async () => {
    mockApi();
    renderApp('/price-books/99/edit');
    expect(await screen.findByTestId('not-found')).toHaveTextContent('Price book not found');
    expect(screen.getByRole('button', { name: 'Back to price books' })).toBeInTheDocument();
    expect(panel()).toBeNull();
    expect(screen.queryByTestId('edit-price-book')).toBeNull();
  });
});

describe('closing and switching panels (AC12)', () => {
  it.each(['Escape', 'Cancel'])('%s closes to /price-books/6 with focus on "Edit details"; reopening starts clean', async (how) => {
    mockApi();
    const user = await open();
    await retype(user, nameInput, 'Typed');
    if (how === 'Escape') await user.keyboard('{Escape}');
    else await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(panel()).toBeNull();
    expect(router.url).toBe('/price-books/6');
    await waitFor(() => expect(editButton()).toHaveFocus());
    await user.keyboard('{Enter}');
    await waitFor(() => expect(nameInput()).toHaveFocus());
    expect(nameInput()).toHaveValue('Distributor');
  });

  it('by URL, closing puts focus on "Edit details", not on the title', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/6/edit');
    await waitFor(() => expect(nameInput()).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(editButton()).toHaveFocus());
  });

  it('"Edit details" while open keeps the typed text and focuses Name', async () => {
    mockApi();
    const user = await open();
    await retype(user, nameInput, 'Typed');
    await user.click(editButton());
    expect(nameInput()).toHaveValue('Typed');
    await waitFor(() => expect(nameInput()).toHaveFocus());
  });

  it('switching between the three panels drops unsaved input and marks rows only for "Edit price"', async () => {
    mockApi();
    const user = await open(1);
    const marked = () => screen.getByTestId('price-table').querySelectorAll('[aria-current="true"]');
    await retype(user, nameInput, 'Typed');
    await user.click(screen.getByTestId('price-cell-5-sku'));
    await screen.findByRole('region', { name: 'Edit price' });
    expect(panel()).toBeNull();
    expect(marked()).toHaveLength(1);
    await user.click(editButton());
    await waitFor(() => expect(nameInput()).toHaveFocus());
    expect(nameInput()).toHaveValue('Standard');
    expect(screen.queryByRole('region', { name: 'Edit price' })).toBeNull();
    expect(marked()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: '+ Add price' }));
    expect(panel()).toBeNull();
    expect(screen.getByRole('region', { name: 'Add price' })).toBeInTheDocument();
    await user.click(editButton());
    expect(screen.queryByRole('region', { name: 'Add price' })).toBeNull();
    expect(panel()).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it.each(['dark', 'light'] as const)('has no axe violations with the panel open and with errors (%s)', async (theme) => {
    mockOsTheme(theme);
    mockApi();
    const user = await open();
    expect(document.documentElement.dataset.theme).toBe(theme);
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();
    await user.clear(nameInput());
    await retype(user, toInput, '2025-12-31');
    await user.click(save());
    await screen.findByTestId('error-banner');
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('keeps its test ids', async () => {
    mockApi();
    await open();
    for (const id of [
      'edit-price-book',
      'price-book-form',
      'price-book-form-title',
      'price-book-form-body',
      'field-name-input',
      'field-valid-from-input',
      'field-valid-to-input',
      'field-valid-to-hint',
      'price-book-form-status',
      'price-book-form-status-label',
      'form-cancel',
      'form-save',
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });
});
