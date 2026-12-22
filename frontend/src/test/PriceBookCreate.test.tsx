import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { PriceBook, PriceBookInput } from '../api/priceBooks';
import { isIsoDate } from '../components/form/dateRules';
import { detail, issue } from './catalogApi';
import { PRICE_BOOKS, isPriceBooksUrl, priceBookList, priceBooksResponse, productList, renderApp, router } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

const AXE_OPTIONS = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  rules: { 'color-contrast': { enabled: false } },
};

const ORDER = 'Valid to must be on or after valid from';
const FORMAT = 'Enter a date as YYYY-MM-DD';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

interface Options {
  books?: readonly PriceBook[];
  /** Overrides the POST answer. */
  onPost?: (body: PriceBookInput) => Response | Promise<Response>;
  /** Overrides a list request; undefined falls through to the stored books. */
  onList?: () => Promise<Response> | undefined;
}

/** A stateful price-book API: a successful POST shows up in the next list (ordered by name). */
function mockApi({ books = PRICE_BOOKS, onPost, onList }: Options = {}) {
  let stored = [...books];
  const posts: PriceBookInput[] = [];
  const add = (body: PriceBookInput) => {
    const book: PriceBook = {
      ...body,
      id: 7 + posts.length - 1,
      validity: 'upcoming',
      is_active: true,
      created_at: '2026-12-21T09:00:00Z',
      updated_at: '2026-12-21T09:00:00Z',
      deactivated_at: null,
      price_count: 0,
    };
    stored = [...stored, book].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
    return json(book, 201);
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!isPriceBooksUrl(input)) return json(productList());
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as PriceBookInput;
        posts.push(body);
        return onPost ? onPost(body) : add(body);
      }
      return onList?.() ?? priceBooksResponse(priceBookList(stored));
    }),
  );
  return { posts, add };
}

type User = ReturnType<typeof userEvent.setup>;
const nameInput = () => screen.getByRole('textbox', { name: 'Name' });
const fromInput = () => screen.getByRole('textbox', { name: 'Valid from' });
const toInput = () => screen.getByRole('textbox', { name: 'Valid to' });
const save = () => screen.getByRole('button', { name: 'Save' });
const newButton = () => screen.getByTestId('new-price-book');
const panel = () => screen.queryByRole('region', { name: 'New price book' });
const errorOf = (field: string) => screen.queryByTestId(`field-${field}-error`);
const names = () => screen.getAllByTestId(/^price-book-row-/).map((r) => within(r).getByRole('rowheader').textContent);

async function openForm(user: User) {
  await screen.findByTestId('price-book-table');
  await user.click(newButton());
  await screen.findByRole('region', { name: 'New price book' });
  await waitFor(() => expect(nameInput()).toHaveFocus());
}

/** Empty strings leave the field alone. */
async function fill(user: User, name: string, from: string, to = '') {
  if (name !== '') await user.type(nameInput(), name);
  if (from !== '') await user.type(fromInput(), from);
  if (to !== '') await user.type(toInput(), to);
}

describe('opening and closing the form (AC7, AC10)', () => {
  it('opens at /price-books/new with three empty labelled fields and focus in Name', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    expect(router.url).toBe('/price-books/new');
    expect(screen.getByRole('heading', { level: 2, name: 'New price book' })).toBeInTheDocument();
    expect(screen.getByTestId('field-name-hint')).toHaveTextContent('Up to 60 characters');
    for (const input of [fromInput(), toInput()]) {
      expect(input).toHaveAttribute('type', 'text');
      expect(input).toHaveAttribute('inputmode', 'numeric');
      expect(input).toHaveAttribute('placeholder', 'YYYY-MM-DD');
      expect(input).toHaveValue('');
    }
    expect(nameInput()).toHaveValue('');
    expect(toInput()).toHaveAccessibleDescription('Leave empty for no end date');
    expect(screen.getByTestId('step-price-books')).toHaveAttribute('aria-current', 'step');
    await user.tab();
    await waitFor(() => expect(fromInput()).toHaveFocus());
    await user.tab();
    await waitFor(() => expect(toInput()).toHaveFocus());
  });

  it('"+ New price book" with the panel already open focuses Name again', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    await user.click(newButton());
    await waitFor(() => expect(nameInput()).toHaveFocus());
  });

  it.each(['Cancel', 'Escape'])('%s closes without a request and focuses "+ New price book"', async (how) => {
    const { posts } = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    await user.type(nameInput(), 'QA Cancel');
    if (how === 'Cancel') await user.click(screen.getByTestId('form-cancel'));
    else await user.keyboard('{Escape}');
    await waitFor(() => expect(panel()).toBeNull());
    expect(router.url).toBe('/price-books');
    await waitFor(() => expect(newButton()).toHaveFocus());
    expect(posts).toHaveLength(0);
  });

  it.each([
    ['loading', () => new Promise<Response>(() => {}), 'loading'],
    ['failed', () => Promise.reject(new TypeError('Failed to fetch')), 'error-state'],
  ])('opens straight from the URL while the list is %s, and Escape closes it', async (_, onList, testId) => {
    mockApi({ onList });
    const user = userEvent.setup();
    renderApp('/price-books/new');
    expect(await screen.findByTestId(testId)).toBeInTheDocument();
    await waitFor(() => expect(nameInput()).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(panel()).toBeNull());
    expect(router.url).toBe('/price-books');
    await waitFor(() => expect(newButton()).toHaveFocus());
  });

  it('the empty state button opens the same form (AC11)', async () => {
    mockApi({ books: [] });
    const user = userEvent.setup();
    renderApp('/price-books');
    const empty = await screen.findByTestId('empty-state');
    const cta = within(empty).getByRole('button', { name: '+ New price book' });
    await user.click(cta);
    expect(await screen.findByRole('region', { name: 'New price book' })).toBeInTheDocument();
    expect(router.url).toBe('/price-books/new');
    await waitFor(() => expect(nameInput()).toHaveFocus());
    await user.click(within(screen.getByTestId('empty-state')).getByRole('button', { name: '+ New price book' }));
    await waitFor(() => expect(nameInput()).toHaveFocus());
  });
});

describe('client validation (AC8)', () => {
  it('an empty Save sends nothing, shows both messages and the banner, and focuses Name', async () => {
    const { posts } = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('error-banner')).toHaveTextContent('2 fields need fixing'));
    expect(errorOf('name')).toHaveTextContent('Name is required');
    expect(errorOf('valid-from')).toHaveTextContent('Valid from is required');
    expect(errorOf('valid-to')).toBeNull();
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true');
    expect(fromInput()).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(nameInput()).toHaveFocus());
    expect(posts).toHaveLength(0);
  });

  it('shows each error after its field loses focus, not before', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    // Pasted: 61 single keystrokes are slow on CI.
    await user.click(nameInput());
    await user.paste('x'.repeat(61));
    expect(errorOf('name')).toBeNull();
    await user.tab();
    await waitFor(() => expect(errorOf('name')).toHaveTextContent('At most 60 characters'));
    await user.type(fromInput(), '2027-02-30');
    expect(errorOf('valid-from')).toBeNull();
    await user.tab();
    await waitFor(() => expect(errorOf('valid-from')).toHaveTextContent(FORMAT));
    await user.type(toInput(), '1/2/2027');
    await user.tab();
    await waitFor(() => expect(errorOf('valid-to')).toHaveTextContent(FORMAT));
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('the date order error waits for Valid to to be left, and follows Valid from', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    await fill(user, '', '2027-06-01', '2027-05-31');
    expect(errorOf('valid-to')).toBeNull();
    await user.tab();
    await waitFor(() => expect(errorOf('valid-to')).toHaveTextContent(ORDER));
    expect(errorOf('valid-from')).toBeNull();

    // Corrected from Valid from.
    await user.clear(fromInput());
    await user.type(fromInput(), '2027-05-01');
    await waitFor(() => expect(errorOf('valid-to')).toBeNull());
    // Broken again from Valid from.
    await user.clear(fromInput());
    await user.type(fromInput(), '2027-07-01');
    await waitFor(() => expect(errorOf('valid-to')).toHaveTextContent(ORDER));
  });

  it('the date order error gives way to an invalid Valid from, and clears when Valid to is corrected', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    await fill(user, '', '2027-07-01', '2027-05-31');
    await user.tab();
    await waitFor(() => expect(errorOf('valid-to')).toHaveTextContent(ORDER));
    // An invalid Valid from leaves only its own error.
    await user.type(fromInput(), 'x');
    await user.tab();
    await waitFor(() => expect(errorOf('valid-from')).toHaveTextContent(FORMAT));
    expect(errorOf('valid-to')).toBeNull();
    // Corrected from Valid to.
    await user.clear(fromInput());
    await user.type(fromInput(), '2027-07-01');
    await waitFor(() => expect(errorOf('valid-to')).toHaveTextContent(ORDER));
    await user.clear(toInput());
    await user.type(toInput(), '2027-07-01');
    await user.tab();
    await waitFor(() => expect(errorOf('valid-to')).toBeNull());
  });

  it('a Save with a name error and reversed dates shows both and sends nothing', async () => {
    const { posts } = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    await fill(user, '', '2027-06-01', '2027-05-31');
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('error-banner')).toHaveTextContent('2 fields need fixing'));
    expect(errorOf('name')).toHaveTextContent('Name is required');
    expect(errorOf('valid-to')).toHaveTextContent(ORDER);
    await waitFor(() => expect(nameInput()).toHaveFocus());
    expect(posts).toHaveLength(0);
  });

  it('focuses Valid to when the date order is the only error', async () => {
    const { posts } = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    await fill(user, 'Backwards', '2027-06-01', '2027-05-31');
    await user.click(save());
    await waitFor(() => expect(toInput()).toHaveFocus());
    expect(screen.getByTestId('error-banner')).toHaveTextContent('1 field needs fixing');
    expect(posts).toHaveLength(0);
  });

  it.each(['0001-01-01', '9999-12-31', '2028-02-29', '2000-02-29', '0096-02-29', '2027-04-30'])('%s is a date', (value) => {
    expect(isIsoDate(value)).toBe(true);
  });

  it.each([
    '0000-01-01',
    '2027-02-29',
    '1900-02-29',
    '2027-02-30',
    '2027-04-31',
    '2027-13-01',
    '2027-00-10',
    '2027-01-00',
    '2027-1-1',
    '01/02/2027',
    '2027-01-01T00:00:00',
    '2027-01-01\n',
    '２０２７-01-01',
    '٢٠٢٧-01-01',
    '',
  ])('%j is not a date', (value) => {
    expect(isIsoDate(value)).toBe(false);
  });
});

describe('saving (AC9, AC10)', () => {
  it('adds the row, updates both counts, announces it and resets the form', async () => {
    const { posts } = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    await fill(user, '  Partner 2027  ', ' 2027-01-01 ', '2027-12-31');
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('saved-status')).toHaveTextContent('Price book Partner 2027 created'));
    expect(screen.getByTestId('saved-status')).toHaveAttribute('role', 'status');
    expect(posts).toEqual([{ name: 'Partner 2027', valid_from: '2027-01-01', valid_to: '2027-12-31' }]);
    await waitFor(() =>
      expect(names()).toEqual(['Distributor', 'List 2025', 'List 2030', 'Partner (retired)', 'Partner 2027', 'QA display cases', 'Standard']),
    );
    const cells = within(screen.getByTestId('price-book-row-7')).getAllByRole('gridcell').map((c) => c.textContent);
    expect(cells).toEqual(['2027-01-01', '2027-12-31', 'Upcoming', 'Active', '0']);
    expect(screen.getByTestId('price-book-count')).toHaveTextContent('7 price books');
    await waitFor(() => expect(screen.getByTestId('step-price-books-sub')).toHaveTextContent('7 price books'));
    for (const input of [nameInput(), fromInput(), toInput()]) expect(input).toHaveValue('');
    await waitFor(() => expect(nameInput()).toHaveFocus());
    expect(screen.queryByTestId('field-name-error')).toBeNull();
    expect(screen.queryByTestId('error-banner')).toBeNull();
    await user.type(nameInput(), 'N');
    expect(screen.queryByTestId('saved-banner')).toBeNull();
  });

  it('sends an empty Valid to as null, on Enter', async () => {
    const { posts } = mockApi();
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    await fill(user, 'Distributor 2027', '2027-01-01', '   ');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(posts).toEqual([{ name: 'Distributor 2027', valid_from: '2027-01-01', valid_to: null }]));
    await waitFor(() => expect(screen.getByTestId('saved-status')).toHaveTextContent('Price book Distributor 2027 created'));
    expect(screen.queryByTestId('field-valid-to-error')).toBeNull();
  });

  it('shows the new book even when the first list load was still in flight', async () => {
    let first = true;
    mockApi({
      onList: () => {
        if (!first) return undefined;
        first = false;
        return new Promise<Response>(() => {});
      },
    });
    const user = userEvent.setup();
    renderApp('/price-books/new');
    await waitFor(() => expect(nameInput()).toHaveFocus());
    await fill(user, 'Partner 2027', '2027-01-01');
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('price-book-count')).toHaveTextContent('7 price books'));
  });

  it('posts once while saving, locks the fields and ignores Escape and Cancel', async () => {
    let release: () => void = () => {};
    let answer: (body: PriceBookInput) => Response = () => json({}, 500);
    const api = mockApi({
      onPost: (body) =>
        new Promise<Response>((resolve) => {
          release = () => resolve(answer(body));
        }),
    });
    answer = api.add;
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    await fill(user, 'Partner 2027', '2027-01-01');
    await user.click(save());
    await waitFor(() => expect(save()).toBeDisabled());
    for (const input of [nameInput(), fromInput(), toInput()]) expect(input).toHaveAttribute('readonly');
    expect(screen.getByTestId('form-cancel')).toBeDisabled();
    await user.click(save());
    await user.click(screen.getByTestId('form-cancel'));
    await user.click(nameInput());
    await user.keyboard('x{Enter}{Escape}');
    expect(panel()).not.toBeNull();
    expect(nameInput()).toHaveValue('Partner 2027');
    expect(api.posts).toHaveLength(1);
    release();
    await waitFor(() => expect(screen.getByTestId('saved-status')).toHaveTextContent('Price book Partner 2027 created'));
    expect(api.posts).toHaveLength(1);
  });

  it('maps a duplicate 409 to Name until Name is edited', async () => {
    mockApi({ onPost: () => detail(409, issue('name', 'Price book Standard already exists', 'duplicate')) });
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    await fill(user, 'standard', '2027-01-01');
    await user.click(save());
    await waitFor(() => expect(errorOf('name')).toHaveTextContent('Price book Standard already exists'));
    expect(screen.getByTestId('error-banner')).toHaveTextContent('1 field needs fixing');
    await waitFor(() => expect(nameInput()).toHaveFocus());
    await user.type(fromInput(), '{Backspace}1');
    expect(errorOf('name')).not.toBeNull();
    await user.type(nameInput(), '2');
    await waitFor(() => expect(errorOf('name')).toBeNull());
    expect(screen.queryByTestId('error-banner')).toBeNull();
    expect(names()).toHaveLength(6);
  });

  it('maps several 422 errors at once and focuses the first', async () => {
    mockApi({ onPost: () => detail(422, issue('name', 'Name contains invalid characters'), issue('valid_to', ORDER)) });
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    await fill(user, 'Server says', '2027-01-01', '2027-12-31');
    await user.click(save());
    await waitFor(() => expect(errorOf('valid-to')).toHaveTextContent(ORDER));
    expect(errorOf('name')).toHaveTextContent('Name contains invalid characters');
    expect(screen.getByTestId('error-banner')).toHaveTextContent('2 fields need fixing');
    await waitFor(() => expect(nameInput()).toHaveFocus());
    // The server's order error is about both dates: editing Valid from clears it.
    await user.type(fromInput(), '{Backspace}1');
    await waitFor(() => expect(errorOf('valid-to')).toBeNull());
    expect(errorOf('name')).not.toBeNull();
  });

  it('maps valid_from to its field and focuses it', async () => {
    mockApi({ onPost: () => detail(422, issue('valid_from', FORMAT)) });
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    await fill(user, 'Server says', '2027-01-01');
    await user.click(save());
    await waitFor(() => expect(errorOf('valid-from')).toHaveTextContent(FORMAT));
    await waitFor(() => expect(fromInput()).toHaveFocus());
  });

  it('shows an unreachable API in the banner and keeps what was typed', async () => {
    mockApi({ onPost: () => Promise.reject(new TypeError('Failed to fetch')) });
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    await fill(user, 'Offline', '2027-01-01');
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('error-banner-message')).toHaveTextContent('Could not create the price book. The API is not reachable.'));
    expect(nameInput()).toHaveValue('Offline');
    await waitFor(() => expect(save()).toHaveFocus());
  });
});

describe('accessibility and test ids (AC12)', () => {
  it.each(['dark', 'light'])('has no axe violations with the panel open and with errors, %s', async (theme) => {
    mockApi();
    window.localStorage.setItem('cpq.theme', theme);
    const user = userEvent.setup();
    const { container } = renderApp('/price-books');
    await openForm(user);
    expect(document.documentElement.dataset.theme).toBe(theme);
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
    await fill(user, '', '', '2027-02-30');
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId('error-banner')).toHaveTextContent('3 fields need fixing'));
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('exposes the test ids of the form', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/price-books');
    await openForm(user);
    const ids = [
      'price-books-layout',
      'price-books-table-column',
      'price-books-toolbar',
      'new-price-book',
      'price-book-form',
      'price-book-form-title',
      'price-book-form-body',
      'saved-status',
      ...['name', 'valid-from', 'valid-to'].flatMap((n) => [`field-${n}`, `field-${n}-label`, `field-${n}-input`]),
      'field-name-required',
      'field-name-hint',
      'field-valid-from-required',
      'field-valid-to-hint',
      'form-actions',
      'form-cancel',
      'form-save',
    ];
    for (const id of ids) expect(screen.getByTestId(id)).toBeInTheDocument();
  });
});
