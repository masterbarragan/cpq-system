import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { PriceBook, PriceBookUpdate } from '../api/priceBooks';
import { textDetail } from './catalogApi';
import { PRICE_BOOKS, mockOsTheme, priceBookList, productList, renderApp, router } from './helpers';
import { CURRENCIES, STANDARD } from './priceFixtures';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

// jsdom has no layout/CSS: contrast and target sizes are covered by the style-guide ratios and browser axe (U10).
const AXE_OPTIONS = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  rules: { 'color-contrast': { enabled: false } },
};

const TEXT = 'Its prices will no longer be used for pricing. You can reactivate it at any time.';
const ORDER = 'Valid to must be on or after valid from';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const offline = () => Promise.reject(new TypeError('Failed to fetch'));
const never = () => new Promise<Response>(() => {});

/** A response that the test settles when it wants to. */
function deferred() {
  let release: (res: Response) => void = () => {};
  const response = new Promise<Response>((resolve) => (release = resolve));
  return { response, release: (res: Response) => act(async () => release(res)) };
}

interface Options {
  /** Answer of a deactivate / reactivate; undefined = change the stored book. */
  onStatus?: (id: number, active: boolean) => Response | Promise<Response> | undefined;
  onPatch?: () => Response | Promise<Response>;
  /** GET of one book or of the list; undefined = the stored ones. */
  onRead?: () => Promise<Response> | undefined;
}

/** A stateful price-book API: a write shows up in the next reads. */
function mockApi({ onStatus, onPatch, onRead }: Options = {}) {
  let books: PriceBook[] = PRICE_BOOKS.map((b) => ({ ...b }));
  const posts: Array<{ url: string; body: unknown }> = [];
  const patches: PriceBookUpdate[] = [];
  const gets: string[] = [];
  const set = (id: number, change: Partial<PriceBook>) => {
    books = books.map((b) => (b.id === id ? { ...b, ...change } : b));
    return books.find((b) => b.id === id) as PriceBook;
  };
  const setActive = (id: number, active: boolean) => set(id, { is_active: active, deactivated_at: active ? null : '2026-12-26T09:00:00Z' });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as PriceBookUpdate;
        patches.push(body);
        return onPatch ? onPatch() : json(set(Number(url.split('/').at(-1)), body));
      }
      if (init?.method === 'POST') {
        posts.push({ url, body: init.body });
        const [, id = '', action] = /^\/api\/price-books\/([0-9]+)\/(deactivate|reactivate)$/.exec(url) ?? [];
        const active = action === 'reactivate';
        return (await onStatus?.(Number(id), active)) ?? json(setActive(Number(id), active));
      }
      gets.push(url);
      if (url === '/api/currencies') return json(CURRENCIES);
      if (url.startsWith('/api/products')) return json(productList());
      if (url === '/api/price-books') return (await onRead?.()) ?? json(priceBookList(books));
      const match = /^\/api\/price-books\/([0-9]+)(\/prices(?:\/([0-9]+))?)?$/.exec(url);
      const id = Number(match?.[1]);
      const book = books.find((b) => b.id === id);
      if (match?.[3] !== undefined) return json(STANDARD.items.find((p) => p.id === Number(match[3])));
      if (match?.[2] !== undefined) {
        const items = id === 1 ? STANDARD.items : [];
        return json({ items, total: items.length });
      }
      return (await onRead?.()) ?? (book ? json(book) : textDetail(404, `Price book ${id} not found`));
    }),
  );
  return { posts, patches, gets, set, setActive };
}

type User = ReturnType<typeof userEvent.setup>;
const panel = () => screen.queryByRole('region', { name: 'Edit price book' });
const input = (name: 'Name' | 'Valid from' | 'Valid to') => screen.getByRole('textbox', { name });
const nameInput = () => input('Name');
const button = (name: string) => screen.getByRole('button', { name });
const dialog = () => screen.getByRole('alertdialog');
const confirm = () => within(dialog()).getByRole('button', { name: 'Deactivate' });
const panelBadge = () => within(screen.getByTestId('price-book-form-status')).getByTestId('status-badge');
const headBadge = () => within(screen.getByTestId('price-book-status')).getByTestId('status-badge');
const banner = () => screen.getByTestId('saved-banner-text');
const errorMessage = () => screen.getByTestId('error-banner-message');
const h1 = () => screen.getByRole('heading', { level: 1 });

async function open(id = 1) {
  renderApp(`/price-books/${id}/edit`);
  await screen.findByRole('region', { name: 'Edit price book' });
  await screen.findByTestId(id === 1 ? 'price-table' : 'price-book-head');
  await waitFor(() => expect(nameInput()).toHaveFocus());
  return userEvent.setup();
}

async function retype(user: User, field: () => HTMLElement, text: string) {
  await user.clear(field());
  if (text !== '') await user.type(field(), text);
}

async function deactivate(user: User) {
  await user.click(button('Deactivate'));
  await user.click(confirm());
}

/** Two DOM events in one tick: nothing re-renders between them. */
const rawClick = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

describe('AC7 confirmation before deactivating', () => {
  it('has "Deactivate" left of Cancel / Save and opens an alertdialog with the stored name, Cancel focused, no request', async () => {
    const api = mockApi();
    const user = await open();
    const footer = screen.getByTestId('form-actions');
    expect(footer.firstElementChild).toBe(screen.getByTestId('deactivate'));
    expect(footer.lastElementChild).toBe(screen.getByTestId('form-actions-main'));
    expect(screen.getByTestId('form-actions-main')).toContainElement(screen.getByTestId('form-cancel'));
    expect(screen.getByTestId('form-actions-main')).toContainElement(screen.getByTestId('form-save'));
    expect(screen.queryByTestId('reactivate')).toBeNull();
    await retype(user, nameInput, 'Typed');
    await user.click(button('Deactivate'));
    expect(dialog()).toHaveAccessibleName('Deactivate price book Standard?');
    expect(dialog()).toHaveAccessibleDescription(TEXT);
    expect(within(dialog()).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(api.posts).toEqual([]);
  });

  it('opening it does not validate what is typed', async () => {
    mockApi();
    const user = await open();
    await user.clear(nameInput());
    await user.click(button('Deactivate'));
    await screen.findByRole('alertdialog');
    await act(() => new Promise((r) => setTimeout(r, 20))); // deferred blurs run in a timeout
    expect(screen.queryByTestId('field-name-error')).toBeNull();
  });
});

describe('AC8 cancel does nothing', () => {
  it.each(['Cancel', 'Escape'])('%s closes only the dialog: no request, still Active, focus on "Deactivate"', async (how) => {
    const api = mockApi();
    const user = await open();
    await user.click(button('Deactivate'));
    await user.click(screen.getByTestId('confirm-overlay')); // the scrim does nothing
    expect(dialog()).toBeInTheDocument();
    // The click blurs the button; RAC gives the focus back one animation frame later, and Escape needs it inside.
    await waitFor(() => expect(screen.getByTestId('confirm-cancel')).toHaveFocus());
    if (how === 'Cancel') await user.click(screen.getByTestId('confirm-cancel'));
    else await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(panel()).toBeInTheDocument();
    expect(router.url).toBe('/price-books/1/edit');
    expect(api.posts).toEqual([]);
    expect(panelBadge()).toHaveTextContent('Active');
    expect(headBadge()).toHaveTextContent('Active');
    await waitFor(() => expect(button('Deactivate')).toHaveFocus());
  });
});

describe('AC9 confirm deactivates', () => {
  it('one POST without a body; banner, "Inactive" badges, focus on "Reactivate", and the list row', async () => {
    const api = mockApi();
    const user = await open();
    await deactivate(user);
    await waitFor(() => expect(banner()).toHaveTextContent('Price book Standard deactivated'));
    expect(api.posts).toEqual([{ url: '/api/price-books/1/deactivate', body: undefined }]);
    expect(panelBadge()).toHaveTextContent('Inactive');
    expect(headBadge()).toHaveTextContent('Inactive');
    expect(screen.queryByTestId('deactivate')).toBeNull();
    await waitFor(() => expect(button('Reactivate')).toHaveFocus());
    expect(screen.queryByTestId('error-banner')).toBeNull();
    expect(screen.getByTestId('price-count')).toHaveTextContent('11 prices');
    // The book is read again after the write.
    await waitFor(() => expect(api.gets.filter((u) => u === '/api/price-books/1').length).toBeGreaterThan(1));
    await user.click(screen.getByTestId('back-to-price-books'));
    const row = await screen.findByTestId('price-book-row-1');
    expect(within(row).getByTestId('status-badge')).toHaveTextContent('Inactive');
    expect(screen.getByTestId('step-price-books-sub')).toHaveTextContent('6 price books');
  });

  it('page and list are right from the answer alone when the re-reads fail', async () => {
    let down = false;
    mockApi({ onRead: () => (down ? offline() : undefined) });
    const user = await open();
    await screen.findByText('6 price books');
    down = true;
    await deactivate(user);
    await waitFor(() => expect(headBadge()).toHaveTextContent('Inactive'));
    expect(panelBadge()).toHaveTextContent('Inactive');
    await user.click(screen.getByTestId('back-to-price-books'));
    const row = await screen.findByTestId('price-book-row-1');
    expect(within(row).getByTestId('status-badge')).toHaveTextContent('Inactive');
  });
});

describe('AC10 reactivate, and failures', () => {
  it('reactivates at once: banner, "Active" badges, "Deactivate" with focus', async () => {
    const api = mockApi();
    const user = await open(4);
    await user.click(button('Reactivate'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => expect(banner()).toHaveTextContent('Price book Partner (retired) reactivated'));
    expect(api.posts).toEqual([{ url: '/api/price-books/4/reactivate', body: undefined }]);
    expect(panelBadge()).toHaveTextContent('Active');
    expect(headBadge()).toHaveTextContent('Active');
    await waitFor(() => expect(button('Deactivate')).toHaveFocus());
  });

  it('takes focus after the request, during which a browser drops it from the disabled button', async () => {
    const reply = deferred();
    const api = mockApi({ onStatus: () => reply.response });
    const user = await open(4);
    await user.click(button('Reactivate'));
    const control = screen.getByTestId('reactivate');
    await waitFor(() => expect(control).toBeDisabled());
    control.blur(); // jsdom, unlike browsers, would leave the focus there
    (document.activeElement as HTMLElement | null)?.blur();
    await reply.release(json(api.setActive(4, true)));
    await waitFor(() => expect(button('Deactivate')).toHaveFocus());
  });

  it.each([
    [5, 'Deactivate', false, 'Price book QA display cases is already inactive', 'Inactive', 'Reactivate'],
    [4, 'Reactivate', true, 'Price book Partner (retired) is already active', 'Active', 'Deactivate'],
  ] as const)('409 on book %i (%s): message, and the badges and button show the real state', async (id, action, real, message, badge, next) => {
    const api = mockApi({ onStatus: () => textDetail(409, message) });
    const user = await open(id);
    api.setActive(id, real); // changed elsewhere
    await user.click(button(action));
    if (action === 'Deactivate') await user.click(confirm());
    await waitFor(() => expect(panelBadge()).toHaveTextContent(badge));
    expect(headBadge()).toHaveTextContent(badge);
    expect(errorMessage()).toHaveTextContent(message);
    expect(screen.queryByTestId('saved-banner')).toBeNull();
    await waitFor(() => expect(button(next)).toHaveFocus());
  });

  it.each([
    ['a 404', () => textDetail(404, 'Price book 1 not found'), 'Price book 1 not found'],
    ['a 500', () => textDetail(500, 'boom'), 'boom'],
    ['no network', offline, 'Could not deactivate the price book. The API is not reachable.'],
  ])('%s shows in the banner, the panel stays and the page is unlocked', async (name, onStatus, message) => {
    const api = mockApi({ onStatus });
    const user = await open();
    const reads = api.gets.length;
    await deactivate(user);
    await waitFor(() => expect(errorMessage()).toHaveTextContent(message));
    expect(panelBadge()).toHaveTextContent('Active');
    await waitFor(() => expect(button('Deactivate')).toHaveFocus());
    if (name === 'a 404') {
      await act(() => new Promise((r) => setTimeout(r, 30)));
      expect(api.gets).toHaveLength(reads); // nothing is read again, so the page does not turn into "not found"
    }
    await user.click(screen.getByTestId('price-cell-5-sku'));
    expect(router.url).toBe('/price-books/1/prices/5/edit');
  });

  it('a re-read while the dialog is open does not turn "Deactivate" into a reactivation', async () => {
    const api = mockApi();
    const user = await open();
    await user.click(button('Deactivate'));
    api.setActive(1, false);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000); // past staleTime
    act(() => {
      onlineManager.setOnline(false);
      onlineManager.setOnline(true); // React Query re-reads on reconnect
    });
    await waitFor(() => expect(panelBadge()).toHaveTextContent('Inactive'));
    await user.click(confirm());
    await waitFor(() => expect(api.posts.map((p) => p.url)).toEqual(['/api/price-books/1/deactivate']));
  });
});

describe('AC11 unsaved edits, field errors and banners', () => {
  it('keeps the typed name and date through both changes and their re-reads; Save then sends only those', async () => {
    const api = mockApi();
    const user = await open(5);
    await retype(user, nameInput, 'QA display cases X');
    await retype(user, () => input('Valid to'), '2029-12-31');
    const reads = () => api.gets.filter((u) => u === '/api/price-books/5').length;
    let before = reads();
    await deactivate(user);
    await waitFor(() => expect(banner()).toHaveTextContent('Price book QA display cases deactivated'));
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
    expect(nameInput()).toHaveValue('QA display cases X');
    expect(input('Valid to')).toHaveValue('2029-12-31');
    expect(h1()).toHaveTextContent('QA display cases');
    expect(h1()).not.toHaveTextContent('QA display cases X');
    expect(button('Save')).toBeEnabled();
    before = reads();
    await user.click(button('Reactivate'));
    await waitFor(() => expect(banner()).toHaveTextContent('Price book QA display cases reactivated'));
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
    expect(nameInput()).toHaveValue('QA display cases X');
    expect(api.patches).toEqual([]);
    await user.click(button('Save'));
    await waitFor(() => expect(banner()).toHaveTextContent('updated'));
    expect(api.patches).toEqual([{ name: 'QA display cases X', valid_to: '2029-12-31' }]);
  });

  it('keeps field messages, the date-order one included, and drops only the "needs fixing" line', async () => {
    mockApi();
    const user = await open(2); // valid to 2025-12-31
    await user.clear(nameInput());
    await retype(user, () => input('Valid from'), '2026-06-01');
    await user.click(button('Save'));
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('2 fields need fixing');
    await deactivate(user);
    await waitFor(() => expect(banner()).toHaveTextContent('Price book List 2025 deactivated'));
    expect(screen.queryByTestId('error-banner')).toBeNull();
    expect(screen.getByTestId('field-name-error')).toHaveTextContent('Name is required');
    expect(screen.getByTestId('field-valid-to-error')).toHaveTextContent(ORDER);
  });

  it('a status success replaces an old save error', async () => {
    mockApi({ onPatch: offline });
    const user = await open();
    await retype(user, nameInput, 'X');
    await user.click(button('Save'));
    await screen.findByTestId('error-banner');
    await deactivate(user);
    await waitFor(() => expect(banner()).toHaveTextContent('deactivated'));
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('a status error replaces an old success banner', async () => {
    let fail = false;
    mockApi({ onStatus: () => (fail ? textDetail(500, 'boom') : undefined) });
    const user = await open();
    await deactivate(user);
    await waitFor(() => expect(banner()).toHaveTextContent('deactivated'));
    fail = true;
    await user.click(button('Reactivate'));
    await waitFor(() => expect(errorMessage()).toHaveTextContent('boom'));
    expect(screen.queryByTestId('saved-banner')).toBeNull();
  });

  it('typing the stored name back ends a save error but not a status error; Save clears the latter', async () => {
    mockApi({ onStatus: () => textDetail(500, 'boom') });
    const user = await open();
    await deactivate(user);
    await waitFor(() => expect(errorMessage()).toHaveTextContent('boom'));
    await retype(user, nameInput, 'X');
    await retype(user, nameInput, 'Standard');
    expect(errorMessage()).toHaveTextContent('boom');
    await retype(user, nameInput, 'Standard 2');
    await user.click(button('Save'));
    await waitFor(() => expect(banner()).toHaveTextContent('updated'));
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });
});

describe('one request at a time', () => {
  it('a double confirm in one tick sends one POST', async () => {
    const api = mockApi({ onStatus: never });
    const user = await open();
    await user.click(button('Deactivate'));
    const ok = confirm();
    act(() => {
      rawClick(ok);
      rawClick(ok);
    });
    await waitFor(() => expect(nameInput()).toHaveAttribute('readonly'));
    expect(api.posts).toHaveLength(1);
  });

  it('everything is blocked while it runs, and released afterwards', async () => {
    const reply = deferred();
    const api = mockApi({ onStatus: () => reply.response });
    const user = await open();
    await retype(user, nameInput, 'Typed');
    await deactivate(user);
    await waitFor(() => expect(nameInput()).toHaveAttribute('readonly'));
    for (const id of ['deactivate', 'form-cancel', 'form-save']) expect(screen.getByTestId(id)).toBeDisabled();
    fireEvent.submit(screen.getByTestId('price-book-form-body'));
    fireEvent.keyDown(nameInput(), { key: 'Escape' });
    await user.click(screen.getByTestId('price-cell-5-sku'));
    await user.click(button('+ Add price'));
    await user.click(button('Edit details'));
    expect(router.url).toBe('/price-books/1/edit');
    expect(api.patches).toEqual([]);
    expect(api.posts).toHaveLength(1);
    await reply.release(json(api.setActive(1, false)));
    await waitFor(() => expect(screen.getByTestId('reactivate')).toBeEnabled());
    await user.click(button('+ Add price'));
    expect(router.url).toBe('/price-books/1/prices/new');
  });

  it.each(['row', '+ Add price', 'Escape', 'Save', 'Reactivate'])('%s is blocked in the same instant as the request', async (what) => {
    // Book 1, inactive, so that the request starts without a dialog.
    const api = mockApi({ onStatus: never });
    api.setActive(1, false);
    const user = await open();
    await retype(user, nameInput, 'Typed');
    const reactivate = screen.getByTestId('reactivate');
    const row = screen.getByTestId('price-cell-5-sku');
    const add = screen.getByTestId('add-price');
    const name = nameInput();
    const form = screen.getByTestId('price-book-form-body');
    act(() => {
      rawClick(reactivate);
      if (what === 'Escape') name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      else if (what === 'Save') form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      else rawClick({ row, '+ Add price': add }[what] ?? reactivate);
    });
    await waitFor(() => expect(api.posts.length).toBeGreaterThan(0));
    await act(() => new Promise((r) => setTimeout(r, 30))); // a navigation or second request would have shown by now
    expect(api.posts).toHaveLength(1);
    expect(api.patches).toEqual([]);
    expect(router.url).toBe('/price-books/1/edit');
  });

  it('no status change while a save runs', async () => {
    const api = mockApi({ onPatch: never });
    const user = await open();
    await retype(user, nameInput, 'X');
    const control = screen.getByTestId('deactivate');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(control).toBeDisabled());
    await user.click(control);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.posts).toEqual([]);
  });

  it('a late answer does not land in another book’s panel, and that page is not locked', async () => {
    const reply = deferred();
    const api = mockApi({ onStatus: () => reply.response });
    // Book 5 is visited first, so it is cached and its page never passes through a loading state.
    const user = await open(5);
    act(() => void router.navigate?.('/price-books/1/edit'));
    await waitFor(() => expect(nameInput()).toHaveValue('Standard'));
    await deactivate(user);
    act(() => void router.navigate?.('/price-books/5/edit'));
    await waitFor(() => expect(nameInput()).toHaveValue('QA display cases'));
    await reply.release(json(api.setActive(1, false)));
    expect(panelBadge()).toHaveTextContent('Active');
    expect(headBadge()).toHaveTextContent('Active');
    expect(screen.queryByTestId('saved-banner')).toBeNull();
    await user.click(screen.getByTestId('add-price'));
    expect(router.url).toBe('/price-books/5/prices/new');
  });
});

describe('AC12 accessibility', () => {
  it.each([
    ['dark', 'compact'],
    ['dark', 'comfortable'],
    ['light', 'compact'],
    ['light', 'comfortable'],
  ] as const)('no axe violations with the dialog open (%s, %s); focus trapped and restored', async (theme, density) => {
    mockOsTheme(theme);
    mockApi();
    const user = await open();
    if (density === 'comfortable') await user.click(screen.getByTestId('toggle-density'));
    expect(document.documentElement.dataset.theme).toBe(theme);
    expect(document.documentElement.dataset.density).toBe(density);
    await user.click(button('Deactivate'));
    await screen.findByRole('alertdialog');
    await waitFor(() => expect(screen.getByTestId('confirm-cancel')).toHaveFocus());
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();
    for (let i = 0; i < 3; i += 1) {
      await user.tab();
      expect(dialog()).toContainElement(document.activeElement as HTMLElement);
    }
    await user.keyboard('{Escape}');
    await waitFor(() => expect(button('Deactivate')).toHaveFocus());
  });

  it('keeps the new test ids', async () => {
    mockApi();
    const user = await open();
    for (const id of ['form-actions', 'deactivate', 'form-actions-main', 'form-cancel', 'form-save']) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    await user.click(button('Deactivate'));
    for (const id of ['confirm-overlay', 'confirm-dialog', 'confirm-title', 'confirm-text', 'confirm-actions', 'confirm-cancel', 'confirm-ok']) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    await user.click(screen.getByTestId('confirm-ok'));
    expect(await screen.findByTestId('reactivate')).toBeInTheDocument();
  });
});
