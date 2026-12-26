import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { Price } from '../api/priceBooks';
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

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const offline = () => Promise.reject(new TypeError('Failed to fetch'));

/** A response that the test settles when it wants to. */
function deferred() {
  let answer: (r: Response) => void = () => {};
  const promise = new Promise<Response>((resolve) => (answer = resolve));
  return { promise, answer: (r: Response) => answer(r) };
}

interface Options {
  /** Answer of a deactivate / reactivate; undefined = change the stored price. */
  onStatus?: (id: number, active: boolean) => Response | Promise<Response> | undefined;
  onPatch?: () => Response | Promise<Response>;
  /** GET of the book's prices or of one price; undefined = the stored ones. */
  onRead?: () => Promise<Response> | undefined;
}

/** A stateful API of book 1: a write shows up in the next reads. */
function mockApi({ onStatus, onPatch, onRead }: Options = {}) {
  let prices: Price[] = STANDARD.items.map((p) => ({ ...p }));
  const posts: Array<{ url: string; body: unknown }> = [];
  const patches: unknown[] = [];
  const gets: string[] = [];
  const set = (id: number, change: Partial<Price>) => {
    prices = prices.map((p) => (p.id === id ? { ...p, ...change } : p));
    return prices.find((p) => p.id === id) as Price;
  };
  const setActive = (id: number, active: boolean) => set(id, { is_active: active, deactivated_at: active ? null : '2026-12-26T09:00:00Z' });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'PATCH') {
        patches.push(JSON.parse(String(init.body)));
        return onPatch ? onPatch() : json(set(Number(url.split('/').at(-1)), {}));
      }
      if (init?.method === 'POST') {
        posts.push({ url, body: init.body });
        const [, id = '', action] = /\/prices\/([0-9]+)\/(deactivate|reactivate)$/.exec(url) ?? [];
        const active = action === 'reactivate';
        return (await onStatus?.(Number(id), active)) ?? json(setActive(Number(id), active));
      }
      gets.push(url);
      if (url === '/api/currencies') return json(CURRENCIES);
      if (url === '/api/price-books') return json(priceBookList());
      if (url.startsWith('/api/products')) return json(productList());
      const match = /^\/api\/price-books\/([0-9]+)(\/prices(?:\/([0-9]+))?)?$/.exec(url);
      const book = PRICE_BOOKS.find((b) => b.id === Number(match?.[1]));
      if (!book) return textDetail(404, 'Price book not found');
      if (match?.[2] === undefined) return json(book);
      const answer = await onRead?.();
      if (answer) return answer;
      const items = prices.filter((p) => p.price_book_id === book.id);
      if (match[3] === undefined) return json({ items, total: items.length });
      const price = items.find((p) => p.id === Number(match[3]));
      return price ? json(price) : textDetail(404, `Price ${match[3]} not found in price book ${book.id}`);
    }),
  );
  return { posts, patches, gets, set, setActive };
}

type User = ReturnType<typeof userEvent.setup>;
const priceInput = () => screen.getByRole('textbox', { name: 'List price' });
const button = (name: string) => screen.getByRole('button', { name });
const dialog = () => screen.getByRole('alertdialog');
const confirm = () => within(dialog()).getByRole('button', { name: 'Deactivate' });
const panelBadge = () => within(screen.getByTestId('price-status')).getByTestId('status-badge');
const rowBadge = (id: number) => within(screen.getByTestId(`price-row-${id}`)).getByTestId('status-badge');
const banner = () => screen.getByTestId('saved-banner-text');
const errorMessage = () => screen.getByTestId('error-banner-message');

async function openPanel(id: number, value: string) {
  renderApp(`/price-books/1/prices/${id}/edit`);
  await screen.findByTestId('price-table');
  await waitFor(() => expect(priceInput()).toHaveValue(value));
  await waitFor(() => expect(priceInput()).toHaveFocus());
}

const open5 = () => openPanel(5, '1250.0000');
const open11 = () => openPanel(11, '1150.0000');

async function retype(user: User, text: string) {
  await user.clear(priceInput());
  await user.paste(text);
}

async function deactivate(user: User) {
  await user.click(button('Deactivate'));
  await user.click(confirm());
}

describe('AC8 confirmation before deactivating', () => {
  it('has "Deactivate" left of Cancel / Save, and opens an alertdialog with the texts, Cancel focused, no request', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    await open5();
    const footer = screen.getByTestId('form-actions');
    expect(footer.firstElementChild).toBe(screen.getByTestId('deactivate'));
    expect(footer.lastElementChild).toBe(screen.getByTestId('form-actions-main'));
    expect(screen.getByTestId('form-actions-main')).toContainElement(screen.getByTestId('form-save'));
    expect(screen.queryByTestId('reactivate')).toBeNull();
    await user.click(button('Deactivate'));
    expect(dialog()).toHaveAttribute('data-testid', 'confirm-dialog');
    expect(dialog()).toHaveAccessibleName('Deactivate the USD price of SRV-R740-01?');
    expect(dialog()).toHaveAccessibleDescription('It will no longer be used for pricing from this price book. You can reactivate it at any time.');
    expect(within(dialog()).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(confirm()).toHaveAttribute('data-testid', 'confirm-ok');
    expect(api.posts).toEqual([]);
  });

  it('a double Enter on "Deactivate" opens and cancels: nothing is sent', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    await open5();
    button('Deactivate').focus();
    await user.keyboard('{Enter}{Enter}');
    expect(api.posts).toEqual([]);
  });

  it('opening it does not validate what is typed, and a field error does not block it', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    await open5();
    await retype(user, '1.234567');
    await user.click(button('Deactivate'));
    await screen.findByRole('alertdialog');
    await new Promise((r) => setTimeout(r, 20)); // deferred blurs run in a timeout
    expect(screen.queryByTestId('field-list-price-error')).toBeNull();
    await user.click(screen.getByTestId('confirm-cancel'));

    // With an error on screen (and its "needs fixing" line) the status change still works.
    await user.click(priceInput());
    await user.keyboard('{Enter}');
    await screen.findByTestId('error-banner-count');
    await deactivate(user);
    await waitFor(() => expect(banner()).toHaveTextContent('deactivated'));
    expect(screen.queryByTestId('error-banner')).toBeNull();
    expect(screen.getByTestId('field-list-price-error')).toHaveTextContent('At most 4 decimal places');
    expect(priceInput()).toHaveValue('1.234567');
    expect(api.patches).toEqual([]);
  });
});

describe('AC9 cancel does nothing', () => {
  it.each(['Cancel', 'Escape'])('%s closes the dialog; no request; "Active" stays; focus returns to "Deactivate"', async (how) => {
    const api = mockApi();
    const user = userEvent.setup();
    await open5();
    await user.click(button('Deactivate'));
    if (how === 'Cancel') await user.click(screen.getByTestId('confirm-cancel'));
    else await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(api.posts).toEqual([]);
    expect(router.url).toBe('/price-books/1/prices/5/edit');
    expect(panelBadge()).toHaveTextContent('Active');
    expect(rowBadge(5)).toHaveTextContent('Active');
    await waitFor(() => expect(button('Deactivate')).toHaveFocus());
  });

  it('Back while the dialog is open removes it, and the page stays usable', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await screen.findByTestId('price-table');
    await user.click(screen.getByTestId('price-cell-5-sku'));
    await waitFor(() => expect(priceInput()).toHaveValue('1250.0000'));
    await user.click(button('Deactivate'));
    router.navigate?.(-1);
    await waitFor(() => expect(router.url).toBe('/price-books/1'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByTestId('confirm-overlay')).toBeNull();
    expect(document.querySelector('[inert]')).toBeNull();
    await user.click(screen.getByTestId('price-cell-7-sku'));
    await waitFor(() => expect(priceInput()).toHaveValue('499.0000'));
    expect(api.posts).toEqual([]);
  });
});

describe('AC10 confirm deactivates', () => {
  it('sends one POST without a body; banner, "Inactive" in panel and table, focus on "Reactivate"', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    await open5();
    await deactivate(user);
    await waitFor(() => expect(banner()).toHaveTextContent('Price for SRV-R740-01 in USD deactivated'));
    expect(api.posts).toEqual([{ url: '/api/price-books/1/prices/5/deactivate', body: undefined }]);
    expect(panelBadge()).toHaveTextContent('Inactive');
    await waitFor(() => expect(rowBadge(5)).toHaveTextContent('Inactive'));
    expect(screen.queryByTestId('deactivate')).toBeNull();
    await waitFor(() => expect(button('Reactivate')).toHaveFocus());
    expect(screen.queryByTestId('error-banner')).toBeNull();
    expect(screen.queryByTestId('field-list-price-error')).toBeNull();
    expect(screen.getByTestId('price-count')).toHaveTextContent('11 prices');
    // Books, the book and its prices are read again, as after a save.
    await waitFor(() => expect(api.gets.filter((u) => u === '/api/price-books/1/prices').length).toBeGreaterThan(1));
  });

  it('panel and row show the answer even when the re-read fails', async () => {
    let down = false;
    mockApi({ onRead: () => (down ? offline() : undefined) });
    const user = userEvent.setup();
    await open5();
    down = true;
    await deactivate(user);
    await waitFor(() => expect(rowBadge(5)).toHaveTextContent('Inactive'));
    expect(panelBadge()).toHaveTextContent('Inactive');
    expect(rowBadge(1)).toHaveTextContent('Active');
  });
});

describe('AC11 reactivate without confirmation', () => {
  it('acts at once: banner, "Active" badges, "Deactivate" with focus', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    await open11();
    await user.click(button('Reactivate'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => expect(banner()).toHaveTextContent('Price for SRV-R740-01 in EUR reactivated'));
    expect(api.posts).toEqual([{ url: '/api/price-books/1/prices/11/reactivate', body: undefined }]);
    expect(panelBadge()).toHaveTextContent('Active');
    await waitFor(() => expect(rowBadge(11)).toHaveTextContent('Active'));
    await waitFor(() => expect(button('Deactivate')).toHaveFocus());
  });

  it('takes focus back after the request, during which a browser drops it from the disabled button', async () => {
    const reply = deferred();
    const api = mockApi({ onStatus: () => reply.promise });
    const user = userEvent.setup();
    await open11();
    await user.click(button('Reactivate'));
    const control = screen.getByTestId('reactivate');
    await waitFor(() => expect(control).toBeDisabled());
    control.blur(); // jsdom, unlike browsers, would leave the focus there
    (document.activeElement as HTMLElement | null)?.blur();
    reply.answer(json(api.setActive(11, true)));
    await waitFor(() => expect(button('Deactivate')).toHaveFocus());
  });

  it('a 409 for an inactive product keeps its message and the typed text', async () => {
    mockApi({ onStatus: () => textDetail(409, 'Product SRV-R740-01 is inactive') });
    const user = userEvent.setup();
    await open11();
    await retype(user, '12');
    await user.click(button('Reactivate'));
    await waitFor(() => expect(errorMessage()).toHaveTextContent('Product SRV-R740-01 is inactive'));
    expect(screen.queryByTestId('saved-banner')).toBeNull();
    expect(panelBadge()).toHaveTextContent('Inactive');
    await waitFor(() => expect(button('Reactivate')).toHaveFocus());
    // Typing the stored text back ends a save error, not this one.
    await retype(user, '1150.0000');
    expect(errorMessage()).toHaveTextContent('Product SRV-R740-01 is inactive');
  });

  it('changed elsewhere: the 409 text shows, the panel and row are read again and the message survives', async () => {
    const api = mockApi({ onStatus: () => textDetail(409, 'Price for SRV-R740-01 in USD is already inactive') });
    const user = userEvent.setup();
    await open5();
    await retype(user, '7');
    api.setActive(5, false); // another tab
    await deactivate(user);
    await waitFor(() => expect(panelBadge()).toHaveTextContent('Inactive'));
    await waitFor(() => expect(rowBadge(5)).toHaveTextContent('Inactive'));
    expect(errorMessage()).toHaveTextContent('Price for SRV-R740-01 in USD is already inactive');
    expect(screen.queryByTestId('saved-banner')).toBeNull();
    expect(priceInput()).toHaveValue('7');
    await waitFor(() => expect(button('Reactivate')).toHaveFocus());
  });

  it('a re-read while the dialog is open does not turn "Deactivate" into a reactivation', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    await open5();
    await user.click(button('Deactivate'));
    api.setActive(5, false);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000); // past staleTime
    act(() => {
      onlineManager.setOnline(false);
      onlineManager.setOnline(true); // React Query re-reads on reconnect
    });
    await waitFor(() => expect(panelBadge()).toHaveTextContent('Inactive'));
    await user.click(confirm());
    await waitFor(() => expect(api.posts.map((p) => p.url)).toEqual(['/api/price-books/1/prices/5/deactivate']));
  });

  it('after a 404 nothing is read again, so the message is not swapped for "Price not found"', async () => {
    const api = mockApi({ onStatus: () => textDetail(404, 'Price 5 not found in price book 1') });
    const user = userEvent.setup();
    await open5();
    const reads = api.gets.length;
    await deactivate(user);
    await screen.findByTestId('error-banner');
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(api.gets).toHaveLength(reads);
  });

  it.each([
    ['a 404', () => textDetail(404, 'Price 5 not found in price book 1'), 'Price 5 not found in price book 1'],
    ['a 500', () => textDetail(500, 'boom'), 'boom'],
    ['no network', offline, 'Could not deactivate the price. The API is not reachable.'],
  ])('%s is shown in the banner and the panel stays', async (_name, onStatus, message) => {
    mockApi({ onStatus });
    const user = userEvent.setup();
    await open5();
    await deactivate(user);
    await waitFor(() => expect(errorMessage()).toHaveTextContent(message));
    expect(panelBadge()).toHaveTextContent('Active');
    await waitFor(() => expect(button('Deactivate')).toHaveFocus());
    await user.click(screen.getByTestId('price-row-1')); // the page is unlocked again
    expect(router.url).toBe('/price-books/1/prices/1/edit');
  });
});

describe('AC12 unsaved edits, and banners', () => {
  it('keeps the typed price through deactivate and reactivate; Save still compares with the stored text', async () => {
    const api = mockApi();
    const user = userEvent.setup();
    await open5();
    await retype(user, '450');
    await deactivate(user);
    await waitFor(() => expect(banner()).toHaveTextContent('deactivated'));
    expect(priceInput()).toHaveValue('450');
    expect(button('Save')).toBeEnabled();
    await user.click(button('Reactivate'));
    await waitFor(() => expect(banner()).toHaveTextContent('reactivated'));
    expect(priceInput()).toHaveValue('450');
    expect(rowBadge(5)).toHaveTextContent('Active');
    expect(api.patches).toEqual([]);
    await retype(user, '1250.0000'); // editing clears the banner, as in 006
    expect(screen.queryByTestId('saved-banner')).toBeNull();
    expect(button('Save')).toBeDisabled();
  });

  it('a status success clears an old save error', async () => {
    mockApi({ onPatch: offline });
    const user = userEvent.setup();
    await open5();
    await retype(user, '3');
    await user.click(button('Save'));
    await screen.findByTestId('error-banner');
    await deactivate(user);
    await waitFor(() => expect(banner()).toHaveTextContent('deactivated'));
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('Save after a status error clears it', async () => {
    mockApi({ onStatus: () => textDetail(500, 'boom') });
    const user = userEvent.setup();
    await open5();
    await deactivate(user);
    await waitFor(() => expect(errorMessage()).toHaveTextContent('boom'));
    await retype(user, '1300');
    await user.click(button('Save'));
    await waitFor(() => expect(banner()).toHaveTextContent('updated'));
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });
});

describe('one request at a time', () => {
  it('a double submit of Reactivate sends one POST; everything else is blocked until it settles', async () => {
    const reply = deferred();
    const api = mockApi({ onStatus: () => reply.promise });
    const user = userEvent.setup();
    await open11();
    await retype(user, '2');
    button('Reactivate').focus();
    await user.keyboard('{Enter}{Enter}');
    await user.dblClick(screen.getByTestId('reactivate'));
    expect(api.posts).toHaveLength(1);
    expect(priceInput()).toHaveAttribute('readonly');
    for (const id of ['reactivate', 'form-cancel', 'form-save']) expect(screen.getByTestId(id)).toBeDisabled();
    fireEvent.submit(screen.getByTestId('price-form-body'));
    fireEvent.keyDown(priceInput(), { key: 'Escape' });
    await user.click(screen.getByTestId('price-cell-7-sku'));
    await user.click(screen.getByTestId('add-price'));
    expect(router.url).toBe('/price-books/1/prices/11/edit');
    expect(api.patches).toEqual([]);
    reply.answer(json(api.setActive(11, true)));
    await waitFor(() => expect(screen.getByTestId('deactivate')).toBeEnabled());
    await user.click(screen.getByTestId('add-price')); // works again
    expect(router.url).toBe('/price-books/1/prices/new');
  });

  it.each(['row', '+ Add price', 'Escape', 'Save', 'Reactivate'])('%s is blocked in the same instant as the request, before it renders', async (what) => {
    const api = mockApi({ onStatus: () => new Promise<Response>(() => {}) });
    const user = userEvent.setup();
    await open11();
    await retype(user, '2');
    const target = {
      row: () => screen.getByTestId('price-cell-7-sku'),
      '+ Add price': () => screen.getByTestId('add-price'),
      Escape: () => priceInput(),
      Save: () => screen.getByTestId('price-form-body'),
      Reactivate: () => screen.getByTestId('reactivate'),
    }[what];
    if (!target) throw new Error(what);
    const element = target();
    // Raw DOM events in one tick: nothing has re-rendered between the two.
    const reactivate = screen.getByTestId('reactivate');
    const press = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    press(reactivate);
    if (what === 'Escape') element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    else if (what === 'Save') element.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    else press(element);
    await waitFor(() => expect(api.posts.length).toBeGreaterThan(0));
    await act(() => new Promise((r) => setTimeout(r, 30))); // a navigation or second request would have shown by now
    expect(api.posts).toHaveLength(1);
    expect(router.url).toBe('/price-books/1/prices/11/edit');
    expect(api.patches).toEqual([]);
  });

  it('no status change while a save runs', async () => {
    const api = mockApi({ onPatch: () => new Promise<Response>(() => {}) });
    const user = userEvent.setup();
    await open5();
    await retype(user, '2');
    const deactivateButton = screen.getByTestId('deactivate');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(deactivateButton).toBeDisabled());
    await user.click(deactivateButton);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.posts).toEqual([]);
  });

  it('a late answer for the previous price does not reach the new panel', async () => {
    const reply = deferred();
    const api = mockApi({ onStatus: () => reply.promise });
    const user = userEvent.setup();
    await open5();
    await deactivate(user);
    router.navigate?.('/price-books/1/prices/7/edit'); // Back / Forward or a typed address
    await waitFor(() => expect(priceInput()).toHaveValue('499.0000'));
    reply.answer(json(api.setActive(5, false)));
    await waitFor(() => expect(rowBadge(5)).toHaveTextContent('Inactive'));
    expect(panelBadge()).toHaveTextContent('Active');
    expect(screen.queryByTestId('saved-banner')).toBeNull();
    await user.click(screen.getByTestId('price-cell-1-sku')); // no longer blocked
    expect(router.url).toBe('/price-books/1/prices/1/edit');
  });
});

describe('AC13 accessibility', () => {
  it.each([
    ['dark', 'compact'],
    ['dark', 'comfortable'],
    ['light', 'compact'],
    ['light', 'comfortable'],
  ] as const)('no axe violations with the dialog open (%s, %s); focus trapped and restored', async (theme, density) => {
    mockOsTheme(theme);
    mockApi();
    const user = userEvent.setup();
    await open5();
    if (density === 'comfortable') await user.click(screen.getByTestId('toggle-density'));
    expect(document.documentElement.dataset.theme).toBe(theme);
    expect(document.documentElement.dataset.density).toBe(density);
    await user.click(button('Deactivate'));
    await screen.findByRole('alertdialog');
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();
    for (let i = 0; i < 3; i += 1) {
      await user.tab();
      expect(dialog()).toContainElement(document.activeElement as HTMLElement);
    }
    await user.keyboard('{Escape}');
    await waitFor(() => expect(button('Deactivate')).toHaveFocus());
  });
});
