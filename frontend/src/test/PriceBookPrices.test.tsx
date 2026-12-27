import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderApp, router } from './helpers';
import { jsonResponse, mockPriceApi, STANDARD } from './priceFixtures';

afterEach(() => {
  vi.unstubAllGlobals();
});

// jsdom has no layout/CSS: colour contrast and target sizes are covered by the style-guide ratios and browser axe (U14).
const AXE_OPTIONS = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  rules: { 'color-contrast': { enabled: false } },
};

const table = () => screen.findByRole('grid', { name: 'Prices' });
const rows = () => screen.getAllByTestId(/^price-row-/);
const cell = (id: number, column: string) => screen.getByTestId(`price-cell-${id}-${column}`);
/** What is on screen in the LIST PRICE cell (without the visually-hidden exact value). */
const shown = (id: number) => {
  const node = cell(id, 'list-price');
  return (within(node).queryByTestId('precision-value') ?? within(node).getByTestId('money')).textContent;
};
const ids = () => rows().map((r) => Number(r.getAttribute('data-testid')?.replace('price-row-', '')));

describe('opening a book from the list (AC5, AC6)', () => {
  it('the list has a PRICES column and a click on a row opens the book', async () => {
    mockPriceApi();
    const user = userEvent.setup();
    renderApp('/price-books');
    await screen.findByRole('grid', { name: 'Price books' });
    expect(screen.getByRole('columnheader', { name: 'Prices' })).toBeInTheDocument();
    expect([6, 2, 3, 4, 5, 1].map((id) => screen.getByTestId(`price-book-cell-${id}-prices`).textContent)).toEqual(['0', '2', '1', '1', '5', '11']);
    await user.click(screen.getByTestId('price-book-cell-1-name'));
    expect(router.url).toBe('/price-books/1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Standard' })).toBeInTheDocument();
  });

  it('arrow keys and Enter open a row from the keyboard', async () => {
    mockPriceApi();
    const user = userEvent.setup();
    renderApp('/price-books');
    const grid = await screen.findByRole('grid', { name: 'Price books' });
    for (let i = 0; i < 7; i += 1) await user.tab();
    await waitFor(() => expect(grid.contains(document.activeElement)).toBe(true));
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(screen.getByTestId('price-book-row-2')).toHaveFocus());
    await user.keyboard('{Enter}');
    await waitFor(() => expect(router.url).toBe('/price-books/2'));
    // The focused row is gone: focus moves to the title instead of being lost.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'List 2025' })).toHaveFocus());
  });

  it('a direct load leaves focus alone', async () => {
    mockPriceApi();
    renderApp('/price-books/1');
    await table();
    expect(document.body).toHaveFocus();
  });

  it('shows the header, the columns and the 11 rows in API order, with stepper 02 current', async () => {
    mockPriceApi();
    renderApp('/price-books/1');
    const grid = await table();
    expect(screen.getByRole('link', { name: '← Price books' })).toHaveAttribute('href', '/price-books');
    expect(screen.getByRole('heading', { level: 1, name: 'Standard' })).toBeInTheDocument();
    expect(screen.getByTestId('price-book-status')).toHaveTextContent('Active');
    expect(screen.getByTestId('validity-line')).toHaveTextContent('Valid 2026-01-01 → open-ended · Current');
    expect(screen.getByTestId('price-count')).toHaveTextContent('11 prices');
    const headers = within(grid).getAllByRole('columnheader');
    expect(headers.map((h) => h.textContent?.replace('↑', ''))).toEqual(['SKU', 'Product', 'List price', 'Cur', 'Status']);
    await waitFor(() => expect(headers[0]).toHaveAttribute('aria-sort', 'ascending'));
    expect(ids()).toEqual(STANDARD.items.map((p) => p.id));
    expect(within(rows()[0] as HTMLElement).getByRole('rowheader')).toHaveTextContent('CAB-CAT6A-50');
    expect(screen.getByTestId('step-price-books')).toHaveAttribute('aria-current', 'step');
  });

  it.each([
    [2, 'Valid 2025-01-01 → 2025-12-31 · Expired', 'Active'],
    [3, 'Valid 2030-01-01 → open-ended · Upcoming', 'Active'],
    [4, 'Valid 2024-01-01 → open-ended · Current', 'Inactive'],
  ])('book %i reads "%s" and is %s', async (id, line, status) => {
    mockPriceApi();
    renderApp(`/price-books/${id}`);
    await waitFor(() => expect(screen.getByTestId('validity-line')).toHaveTextContent(line));
    expect(screen.getByTestId('price-book-status')).toHaveTextContent(status);
  });

  it('the back link returns to the list', async () => {
    mockPriceApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await table();
    await user.click(screen.getByTestId('back-to-price-books'));
    expect(router.url).toBe('/price-books');
    expect(await screen.findByRole('grid', { name: 'Price books' })).toBeInTheDocument();
  });
});

describe('leaving the New price book panel by a row click', () => {
  async function typeAndClickRow(text: string) {
    mockPriceApi();
    const user = userEvent.setup();
    renderApp('/price-books/new');
    await screen.findByRole('grid', { name: 'Price books' });
    const name = screen.getByRole('textbox', { name: 'Name' });
    await waitFor(() => expect(name).toHaveFocus());
    if (text !== '') await user.type(name, text);
    await user.click(screen.getByTestId('price-book-cell-1-name'));
    return user;
  }

  it('opens the book at once when nothing is typed', async () => {
    await typeAndClickRow('');
    expect(router.url).toBe('/price-books/1');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('asks first with unsaved input: "Keep editing" keeps it, "Discard" opens the book', async () => {
    const user = await typeAndClickRow('QA');
    expect(screen.getByRole('alertdialog', { name: 'Discard the new price book?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(router.url).toBe('/price-books/new');
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('QA');
    await user.click(screen.getByTestId('price-book-cell-1-name'));
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(router.url).toBe('/price-books/1'));
  });
});

describe('money display (AC7, AC8)', () => {
  it('shows the Standard prices as in table 1, with one marker and the hint', async () => {
    const api = mockPriceApi();
    renderApp('/price-books/1');
    await table();
    expect(ids().map((id) => `${shown(id)} ${cell(id, 'currency').textContent}`)).toEqual([
      '129.90 USD',
      '899.00 GBP',
      '2,399.99 USD',
      '745.25 EUR',
      '1,150.00 EUR',
      '1,250.00 USD',
      '3,150.50 EUR',
      '499.00 USD',
      '150,000 JPY',
      '1,890.00 USD',
      '1,249.99 USD',
    ]);
    const triggers = screen.getAllByTestId('precision-trigger');
    expect(triggers).toHaveLength(1);
    expect(cell(6, 'list-price')).toContainElement(triggers[0] as HTMLElement);
    // Visually hidden text for screen readers, without waiting for the tooltip.
    expect(triggers[0]).toHaveAccessibleName('3,150.50, exact value 3,150.4950 EUR');
    expect(screen.getByTestId('precision-hint')).toHaveTextContent('Dotted underline: hover or focus for the exact value');
    expect(api.mock.calls.filter((c) => String(c[0]) === '/api/currencies')).toHaveLength(1);
  });

  it('opens the tooltip on hover', async () => {
    mockPriceApi();
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await table();
    expect(screen.queryByRole('tooltip')).toBeNull();
    await user.hover(screen.getByTestId('precision-trigger'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('3,150.4950 EUR exact');
  });

  it('shows the QA display cases as in table 2, each tooltip on hover', async () => {
    mockPriceApi();
    renderApp('/price-books/5');
    await table();
    expect(ids().map((id) => `${shown(id)} ${cell(id, 'currency').textContent}`)).toEqual([
      '0.01 USD',
      '0.00 USD',
      '1,235 JPY',
      '100,000,000,000,000.00 USD',
      '0.00 GBP',
    ]);
    expect(within(cell(16, 'list-price')).queryByTestId('precision-trigger')).toBeNull();
    const user = userEvent.setup();
    const expected = ['0.0050 USD exact', '0.0049 USD exact', '1,234.5000 JPY exact', '99,999,999,999,999.9999 USD exact'];
    const triggers = screen.getAllByTestId('precision-trigger');
    expect(triggers).toHaveLength(4);
    for (const [i, trigger] of triggers.entries()) {
      await user.hover(trigger);
      await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent(expected[i] ?? ''));
      await user.unhover(trigger);
    }
  });

  it('the table is one Tab stop; arrow keys reach the precision value, Escape closes, Tab leaves', async () => {
    mockPriceApi();
    const user = userEvent.setup();
    renderApp('/price-books/5');
    const grid = await table();
    for (const id of ['step-catalog', 'step-price-books', 'step-pricing', 'toggle-theme', 'toggle-density', 'back-to-price-books', 'edit-price-book', 'add-price']) {
      await user.tab();
      await waitFor(() => expect(screen.getByTestId(id)).toHaveFocus());
    }
    await user.tab();
    await waitFor(() => expect(grid.contains(document.activeElement)).toBe(true));
    // Row, then SKU, product, list price.
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
    const first = within(cell(12, 'list-price')).getByTestId('precision-trigger');
    await waitFor(() => expect(first).toHaveFocus());
    expect(await screen.findByRole('tooltip')).toHaveTextContent('0.0050 USD exact');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    for (const [priceId, text] of [
      [13, '0.0049 USD exact'],
      [14, '1,234.5000 JPY exact'],
      [15, '99,999,999,999,999.9999 USD exact'],
    ] as const) {
      await user.keyboard('{ArrowDown}');
      await waitFor(() => expect(within(cell(priceId, 'list-price')).getByTestId('precision-trigger')).toHaveFocus());
      await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent(text));
    }
    await user.tab();
    await waitFor(() => expect(grid.contains(document.activeElement)).toBe(false));
  });

  it('shows the exact value, unmarked, for a currency the list does not have (never guesses decimals)', async () => {
    mockPriceApi((r) => (r === 'currencies' ? jsonResponse({ items: [], total: 0 }) : undefined));
    renderApp('/price-books/1');
    await table();
    expect(shown(6)).toBe('3,150.4950');
    expect(shown(8)).toBe('150,000.0000');
    expect(screen.queryByTestId('precision-trigger')).toBeNull();
    expect(screen.queryByTestId('precision-hint')).toBeNull();
  });

  it('reads an empty currency list again on the next visit, but keeps a filled one', async () => {
    let seeded = false;
    const fetchMock = mockPriceApi((r) => (r === 'currencies' && !seeded ? jsonResponse({ items: [], total: 0 }) : undefined));
    const reads = () => fetchMock.mock.calls.filter(([url]) => String(url) === '/api/currencies').length;
    const user = userEvent.setup();
    renderApp('/price-books/1');
    await table();
    expect(shown(6)).toBe('3,150.4950');
    seeded = true;
    for (let visit = 0; visit < 2; visit += 1) {
      await user.click(screen.getByTestId('back-to-price-books'));
      await user.click(await screen.findByTestId('price-book-cell-1-name'));
      await table();
      await waitFor(() => expect(shown(6)).toBe('3,150.50'));
    }
    expect(reads()).toBe(2);
  });
});

describe('inactive product and price (AC9)', () => {
  it('marks inactive products in text and inactive prices with the badge', async () => {
    mockPriceApi();
    renderApp('/price-books/1');
    await table();
    for (const id of [4, 10]) expect(cell(id, 'product')).toHaveTextContent(/· inactive product$/);
    expect(cell(5, 'product')).not.toHaveTextContent('inactive product');
    expect(ids().filter((id) => cell(id, 'status').textContent === 'Inactive')).toEqual([11]);
    expect(ids().filter((id) => cell(id, 'status').textContent === 'Active')).toHaveLength(10);
  });
});

describe('loading, empty, not found and error states (AC10, AC11)', () => {
  it('shows the empty state of book 6 with "+ Add price" and no hint', async () => {
    mockPriceApi();
    renderApp('/price-books/6');
    const empty = await screen.findByTestId('empty-state');
    expect(screen.getByRole('heading', { level: 1, name: 'Distributor' })).toBeInTheDocument();
    expect(screen.getByTestId('price-count')).toHaveTextContent('0 prices');
    expect(within(empty).getByText('No prices yet')).toBeInTheDocument();
    expect(within(empty).getByText('Prices you add to this price book will appear here.')).toBeInTheDocument();
    expect(within(empty).getByRole('button', { name: '+ Add price' })).toBeInTheDocument();
    expect(screen.queryByTestId('precision-hint')).toBeNull();
  });

  it.each(['prices', 'currencies'] as const)('shows the skeleton and no money while the %s request is pending', async (pending) => {
    mockPriceApi((r) => (r === pending ? new Promise<Response>(() => {}) : undefined));
    renderApp('/price-books/1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Standard' })).toBeInTheDocument();
    expect(within(screen.getByTestId('loading')).getByRole('status')).toHaveTextContent('Loading prices');
    expect(screen.queryByTestId('price-table')).toBeNull();
    expect(screen.queryByTestId('money')).toBeNull();
  });

  it.each(['99', 'abc', '1.5', '-1', '0'])('/price-books/%s is "Price book not found" and leads back', async (id) => {
    const api = mockPriceApi();
    const user = userEvent.setup();
    renderApp(`/price-books/${id}`);
    expect(await screen.findByText('Price book not found')).toBeInTheDocument();
    if (id !== '99') expect(api.mock.calls.map((c) => String(c[0])).filter((u) => u.startsWith('/api/price-books/'))).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Back to price books' }));
    expect(router.url).toBe('/price-books');
  });

  it.each(['book', 'prices', 'currencies'] as const)('shows "Could not load prices" when the %s request fails; Retry recovers', async (broken) => {
    let down = true;
    mockPriceApi((r) => (down && r === broken ? Promise.reject(new TypeError('Failed to fetch')) : undefined));
    const user = userEvent.setup();
    renderApp('/price-books/1');
    const error = await screen.findByRole('alert');
    expect(within(error).getByText('Could not load prices')).toBeInTheDocument();
    expect(screen.queryByTestId('price-table')).toBeNull();
    expect(screen.queryByTestId('money')).toBeNull();
    down = false;
    await user.click(within(error).getByRole('button', { name: 'Retry' }));
    await table();
    expect(rows()).toHaveLength(11);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('test ids', () => {
  it('has the main ids of the price book screen', async () => {
    mockPriceApi();
    renderApp('/price-books/1');
    await table();
    for (const id of [
      'price-book-page',
      'back-to-price-books',
      'price-book-head',
      'price-book-title',
      'price-book-status',
      'validity-line',
      'price-count',
      'precision-hint',
      'price-table',
      'price-col-sku',
      'price-col-product',
      'price-col-list-price',
      'price-col-currency',
      'price-col-status',
      'price-row-6',
      'price-cell-6-sku',
      'price-cell-6-product',
      'price-cell-6-list-price',
      'price-cell-6-currency',
      'price-cell-6-status',
      'precision-trigger',
      'price-product-inactive-4',
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });
});

describe('accessibility (AC13)', () => {
  it.each([
    ['dark', 'compact'],
    ['dark', 'comfortable'],
    ['light', 'compact'],
    ['light', 'comfortable'],
  ] as const)('has no axe violations on books 1 and 5 in %s / %s', async (theme, density) => {
    mockPriceApi();
    window.localStorage.setItem('cpq.theme', theme);
    window.localStorage.setItem('cpq.density', density);
    for (const id of [1, 5]) {
      const view = renderApp(`/price-books/${id}`);
      await table();
      expect(document.documentElement.dataset.theme).toBe(theme);
      expect(document.documentElement.dataset.density).toBe(density);
      expect(await axe(view.container, AXE_OPTIONS)).toHaveNoViolations();
      view.unmount();
    }
  });

  it('has no axe violations on the empty book, with a tooltip open, and on the not-found state', async () => {
    mockPriceApi();
    const empty = renderApp('/price-books/6');
    await screen.findByTestId('empty-state');
    expect(await axe(empty.container, AXE_OPTIONS)).toHaveNoViolations();
    empty.unmount();
    const missing = renderApp('/price-books/99');
    await screen.findByText('Price book not found');
    expect(await axe(missing.container, AXE_OPTIONS)).toHaveNoViolations();
    missing.unmount();
    const open = renderApp('/price-books/1');
    await table();
    await userEvent.setup().hover(screen.getByTestId('precision-trigger'));
    await screen.findByRole('tooltip');
    expect(await axe(open.container, AXE_OPTIONS)).toHaveNoViolations();
  });
});
