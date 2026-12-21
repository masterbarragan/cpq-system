import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { isPriceBooksUrl, mockFetchOk, PRICE_BOOKS, priceBookList, priceBooksResponse, productList, renderApp } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

// jsdom has no layout/CSS: colour contrast cannot be computed here (covered by style-guide ratios + browser axe, U11).
const AXE_OPTIONS = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  rules: { 'color-contrast': { enabled: false } },
};

/** Products always answer; the price-book request is answered by `books`. */
function mockBooks(books: () => Response | Promise<Response>) {
  const fn = vi.fn(async (input: RequestInfo | URL) =>
    isPriceBooksUrl(input) ? books() : new Response(JSON.stringify(productList()), { status: 200, headers: { 'Content-Type': 'application/json' } }),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

const unreachable = () => Promise.reject(new TypeError('Failed to fetch'));
const table = () => screen.findByRole('grid', { name: 'Price books' });
const rows = () => screen.getAllByTestId(/^price-book-row-/);
const sub = () => screen.getByTestId('step-price-books-sub');

describe('price book list (AC4, AC5)', () => {
  it('shows the H1, the count, the five columns and the 6 rows in API order', async () => {
    mockFetchOk();
    renderApp('/price-books');
    expect(screen.getByRole('heading', { level: 1, name: 'Price books' })).toBeInTheDocument();
    const grid = await table();
    expect(screen.getByTestId('price-book-count')).toHaveTextContent('6 price books');
    const headers = within(grid).getAllByRole('columnheader');
    expect(headers.map((h) => h.textContent?.replace('↑', ''))).toEqual(['Name', 'Valid from', 'Valid to', 'Validity', 'Status']);
    await waitFor(() => expect(headers[0]).toHaveAttribute('aria-sort', 'ascending'));
    expect(rows().map((r) => within(r).getByRole('rowheader').textContent)).toEqual([
      'Distributor',
      'List 2025',
      'List 2030',
      'Partner (retired)',
      'QA display cases',
      'Standard',
    ]);
  });

  it('shows dates as sent, "Open-ended" for no end date, and validity as plain text from the API', async () => {
    mockFetchOk();
    renderApp('/price-books');
    await table();
    const cells = (id: number) => within(screen.getByTestId(`price-book-row-${id}`)).getAllByRole('gridcell').map((c) => c.textContent);
    expect(cells(6)).toEqual(['2026-01-01', 'Open-ended', 'Current', 'Active']);
    expect(cells(2)).toEqual(['2025-01-01', '2025-12-31', 'Expired', 'Active']);
    expect(cells(3)).toEqual(['2030-01-01', 'Open-ended', 'Upcoming', 'Active']);
    expect(screen.getByTestId('price-book-cell-2-validity').childElementCount).toBe(0); // no badge
  });

  it('does not sort or compute validity in the browser', async () => {
    const odd = [...PRICE_BOOKS].reverse().map((b) => ({ ...b, validity: 'expired' as const }));
    mockBooks(() => priceBooksResponse(priceBookList(odd)));
    renderApp('/price-books');
    await table();
    expect(rows().map((r) => r.getAttribute('data-testid'))).toEqual(odd.map((b) => `price-book-row-${b.id}`));
    expect(screen.getAllByText('Expired')).toHaveLength(6);
  });

  it('badges Partner (retired) "Inactive" and the other 5 "Active"', async () => {
    mockFetchOk();
    renderApp('/price-books');
    await table();
    const labels = rows().map((r) => within(r).getByTestId('status-badge').textContent);
    expect(labels).toEqual(['Active', 'Active', 'Active', 'Inactive', 'Active', 'Active']);
  });

  it('rows are not actionable: a click keeps the route, selects nothing and there is no link', async () => {
    mockFetchOk();
    const user = userEvent.setup();
    renderApp('/price-books');
    const grid = await table();
    await user.click(screen.getByTestId('price-book-cell-1-name'));
    expect(screen.getByTestId('step-price-books')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByTestId('price-book-row-1')).not.toHaveAttribute('aria-selected');
    expect(within(grid).queryByRole('link')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('stepper sub-label (AC6)', () => {
  it.each(['/price-books', '/catalog', '/pricing'])('reads "6 price books" on %s', async (path) => {
    mockFetchOk();
    renderApp(path);
    await waitFor(() => expect(sub()).toHaveTextContent('6 price books'));
    const current = screen.getByTestId('step-price-books').getAttribute('aria-current');
    expect(current).toBe(path === '/price-books' ? 'step' : null);
    expect(screen.getByTestId('step-pricing-sub')).toHaveTextContent('Not available yet');
  });

  it('is singular for one book', async () => {
    mockBooks(() => priceBooksResponse(priceBookList(PRICE_BOOKS.slice(0, 1))));
    renderApp('/price-books');
    await waitFor(() => expect(sub()).toHaveTextContent(/^1 price book$/));
    expect(screen.getByTestId('price-book-count')).toHaveTextContent(/^1 price book$/);
  });

  it('reads "Loading…" while pending and "Unavailable" after a failure, like step 01', async () => {
    mockBooks(() => new Promise<Response>(() => {}));
    const first = renderApp('/catalog');
    expect(sub()).toHaveTextContent('Loading…');
    first.unmount();
    mockBooks(unreachable);
    renderApp('/catalog');
    await waitFor(() => expect(sub()).toHaveTextContent('Unavailable'));
  });
});

describe('empty, loading and error states (AC7, AC8)', () => {
  it('shows the empty state with a "+ New price book" button, "0 price books" in the count and the stepper', async () => {
    mockBooks(() => priceBooksResponse(priceBookList([])));
    renderApp('/price-books');
    const empty = await screen.findByTestId('empty-state');
    expect(within(empty).getByText('No price books yet')).toBeInTheDocument();
    expect(within(empty).getByText('Price books you create will appear here.')).toBeInTheDocument();
    expect(within(empty).getByRole('button', { name: '+ New price book' })).toBeInTheDocument();
    expect(screen.getByTestId('price-book-count')).toHaveTextContent('0 price books');
    await waitFor(() => expect(sub()).toHaveTextContent('0 price books'));
  });

  it('shows aria-busy skeleton rows while loading', () => {
    mockBooks(() => new Promise<Response>(() => {}));
    renderApp('/price-books');
    const loading = screen.getByTestId('loading');
    expect(loading).toHaveAttribute('aria-busy', 'true');
    expect(within(loading).getByRole('status')).toHaveTextContent('Loading price books');
    expect(screen.queryByTestId('price-book-table')).toBeNull();
    expect(screen.queryByTestId('price-book-count')).toBeNull();
  });

  it('shows the error state with role=alert and Retry loads the 6 rows', async () => {
    let down = true;
    mockBooks(() => (down ? unreachable() : priceBooksResponse()));
    const user = userEvent.setup();
    renderApp('/price-books');
    const error = await screen.findByTestId('error-state');
    expect(error).toHaveAttribute('role', 'alert');
    expect(within(error).getByText('Could not load price books')).toBeInTheDocument();
    down = false;
    await user.click(within(error).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.getAllByTestId(/^price-book-row-/)).toHaveLength(6));
    expect(screen.queryByTestId('error-state')).toBeNull();
    await waitFor(() => expect(sub()).toHaveTextContent('6 price books'));
  });
});

describe('accessibility (AC10)', () => {
  it.each([
    ['dark', 'compact'],
    ['dark', 'comfortable'],
    ['light', 'compact'],
    ['light', 'comfortable'],
  ] as const)('has no axe violations in %s / %s', async (theme, density) => {
    mockFetchOk();
    window.localStorage.setItem('cpq.theme', theme);
    window.localStorage.setItem('cpq.density', density);
    const { container } = renderApp('/price-books');
    await table();
    await waitFor(() => expect(sub()).toHaveTextContent('6 price books'));
    expect(document.documentElement.dataset.theme).toBe(theme);
    expect(document.documentElement.dataset.density).toBe(density);
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('empty state has no axe violations', async () => {
    mockBooks(() => priceBooksResponse(priceBookList([])));
    const { container } = renderApp('/price-books');
    await screen.findByTestId('empty-state');
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('Tab reaches the 3 steps, the 2 toggles, the toolbar button and the table as one stop; arrows move inside', async () => {
    mockFetchOk();
    const user = userEvent.setup();
    renderApp('/price-books');
    const grid = await table();
    for (const id of ['step-catalog', 'step-price-books', 'step-pricing', 'toggle-theme', 'toggle-density', 'new-price-book']) {
      await user.tab();
      await waitFor(() => expect(screen.getByTestId(id)).toHaveFocus());
    }
    await user.tab();
    await waitFor(() => expect(grid.contains(document.activeElement)).toBe(true));
    const first = document.activeElement;
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(document.activeElement).not.toBe(first));
    expect(grid.contains(document.activeElement)).toBe(true);
    await user.tab();
    await waitFor(() => expect(grid.contains(document.activeElement)).toBe(false));
  });
});
