import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetchFail, mockFetchOk, mockOsTheme, productList, renderApp, SEED } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

async function catalogLoaded() {
  await screen.findByTestId('product-table');
}

// jsdom has no layout/CSS: colour contrast cannot be computed here (covered by style-guide ratios + browser axe, U18).
const AXE_OPTIONS = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  rules: { 'color-contrast': { enabled: false } },
};

describe('catalog screen (AC2, AC3)', () => {
  it('redirects / to /catalog and renders 10 rows in API order', async () => {
    mockFetchOk();
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Catalog' })).toBeInTheDocument();
    expect(await screen.findByTestId('product-count')).toHaveTextContent('10 products');
    const table = screen.getByRole('grid', { name: 'Products' });
    expect(within(table).getAllByRole('columnheader').map((c) => c.textContent?.replace('↑', ''))).toEqual(['SKU', 'Name', 'Category', 'Status']);
    const rows = screen.getAllByTestId(/^product-row-/);
    expect(rows).toHaveLength(10);
    expect(rows[0]).toHaveTextContent('CAB-CAT6A-50');
    expect(rows[9]).toHaveTextContent('UPS-3KVA-RM');
    expect(rows.map((r) => within(r).getAllByRole('rowheader')[0]?.textContent)).toEqual(SEED.map((s) => s[0]));
  });

  it('gives truncated names a native title', async () => {
    mockFetchOk();
    renderApp();
    await catalogLoaded();
    expect(screen.getByTitle('ERP Suite Enterprise License (per named user, annual)')).toBeInTheDocument();
  });

  it('shows Inactive for SRV-EDGE-02 and UPS-3KVA-RM and Active for the other 8', async () => {
    mockFetchOk();
    renderApp();
    await catalogLoaded();
    const rows = screen.getAllByTestId(/^product-row-/);
    const labels = rows.map((r) => within(r).getByTestId('status-badge').textContent);
    expect(labels.filter((l) => l === 'Inactive')).toHaveLength(2);
    expect(labels.filter((l) => l === 'Active')).toHaveLength(8);
    SEED.forEach(([sku, , , active], i) => {
      expect(rows[i]).toHaveTextContent(sku);
      expect(labels[i]).toBe(active ? 'Active' : 'Inactive');
    });
  });
});

describe('workflow stepper (AC4)', () => {
  it('has three links with hrefs, aria-current=step on the current route and the product count sub-label', async () => {
    mockFetchOk();
    renderApp('/catalog');
    await catalogLoaded();
    const nav = screen.getByRole('navigation', { name: 'CPQ workflow' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/catalog', '/price-books', '/pricing']);
    expect(links[0]).toHaveTextContent('01');
    expect(links[0]).toHaveTextContent('Catalog');
    expect(links[0]).toHaveTextContent('10 products');
    expect(links[0]).toHaveAttribute('aria-current', 'step');
    expect(links[1]).not.toHaveAttribute('aria-current');
    expect(links[2]).not.toHaveAttribute('aria-current');
    // its own request: it can arrive after the products table
    await waitFor(() => expect(screen.getByTestId('step-price-books-sub')).toHaveTextContent('6 price books'));
    expect(screen.getByTestId('step-pricing')).toHaveTextContent('Not available yet');
  });

  it('navigates between the steps and moves aria-current', async () => {
    mockFetchOk();
    const user = userEvent.setup();
    renderApp('/catalog');
    await catalogLoaded();
    await user.click(screen.getByTestId('step-price-books'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Price books' })).toBeInTheDocument();
    expect(await screen.findByRole('grid', { name: 'Price books' })).toBeInTheDocument();
    expect(screen.getByTestId('step-price-books')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByTestId('step-catalog')).not.toHaveAttribute('aria-current');
    await user.click(screen.getByTestId('step-pricing'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Pricing' })).toBeInTheDocument();
    expect(screen.getByTestId('step-pricing')).toHaveAttribute('aria-current', 'step');
    await user.click(screen.getByTestId('step-catalog'));
    await catalogLoaded();
    expect(screen.getByTestId('step-catalog')).toHaveAttribute('aria-current', 'step');
  });

  it('uses the "next" look for steps before the current one', async () => {
    mockFetchOk();
    renderApp('/pricing');
    expect(await screen.findByRole('heading', { level: 1, name: 'Pricing' })).toBeInTheDocument();
    expect(screen.getByTestId('step-catalog')).toHaveAttribute('data-state', 'next');
    expect(screen.getByTestId('step-price-books')).toHaveAttribute('data-state', 'next');
    expect(screen.getByTestId('step-pricing')).toHaveAttribute('data-state', 'current');
  });
});

describe('theme (AC5a, AC5b)', () => {
  it.each([
    ['dark', 'Dark'],
    ['light', 'Light'],
  ] as const)('follows the OS (%s) with no stored theme and writes nothing', async (os, label) => {
    mockFetchOk();
    mockOsTheme(os);
    renderApp();
    await catalogLoaded();
    expect(document.documentElement.dataset.theme).toBe(os);
    expect(screen.getByTestId('toggle-theme')).toHaveTextContent(label);
    expect(window.localStorage.getItem('cpq.theme')).toBeNull();
  });

  it('follows live OS changes until the user presses the chip, then the stored choice wins', async () => {
    mockFetchOk();
    const setOs = mockOsTheme('light');
    const user = userEvent.setup();
    renderApp();
    await catalogLoaded();
    expect(document.documentElement.dataset.theme).toBe('light');
    act(() => setOs('dark'));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByTestId('toggle-theme')).toHaveTextContent('Dark');
    expect(window.localStorage.getItem('cpq.theme')).toBeNull();
    act(() => setOs('light'));
    expect(document.documentElement.dataset.theme).toBe('light');

    await user.click(screen.getByTestId('toggle-theme'));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByTestId('toggle-theme')).toHaveTextContent('Dark');
    expect(window.localStorage.getItem('cpq.theme')).toBe('dark');
    act(() => setOs('dark'));
    act(() => setOs('light'));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('keeps a stored choice on load even when the OS disagrees', async () => {
    mockFetchOk();
    mockOsTheme('light');
    window.localStorage.setItem('cpq.theme', 'dark');
    renderApp();
    await catalogLoaded();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByTestId('toggle-theme')).toHaveTextContent('Dark');
  });
});

describe('density (AC5c)', () => {
  it('defaults to compact, toggles to comfortable, persists, and is restored on load', async () => {
    mockFetchOk();
    mockOsTheme('dark');
    const user = userEvent.setup();
    const { unmount } = renderApp();
    await catalogLoaded();
    expect(document.documentElement.dataset.density).toBe('compact');
    expect(screen.getByTestId('toggle-density')).toHaveTextContent('Compact');
    expect(window.localStorage.getItem('cpq.density')).toBeNull();
    await user.click(screen.getByTestId('toggle-density'));
    expect(document.documentElement.dataset.density).toBe('comfortable');
    expect(screen.getByTestId('toggle-density')).toHaveTextContent('Comfortable');
    expect(window.localStorage.getItem('cpq.density')).toBe('comfortable');
    unmount();
    renderApp();
    await catalogLoaded();
    expect(document.documentElement.dataset.density).toBe('comfortable');
  });

  it('does not follow any OS setting', async () => {
    mockFetchOk();
    mockOsTheme('light');
    renderApp();
    await catalogLoaded();
    expect(document.documentElement.dataset.density).toBe('compact');
  });
});

describe('empty, loading and error states (AC6, AC7)', () => {
  it('shows the empty state with its "+ New product" button (slice 004, AC11) and a "0 products" sub-label', async () => {
    mockFetchOk(productList([]));
    renderApp();
    const empty = await screen.findByTestId('empty-state');
    expect(within(empty).getByText('No products yet')).toBeInTheDocument();
    expect(within(empty).getByText('Products you add to the catalog will appear here.')).toBeInTheDocument();
    expect(within(empty).getByRole('button', { name: '+ New product' })).toBeInTheDocument();
    expect(screen.getByTestId('step-catalog')).toHaveTextContent('0 products');
    expect(screen.queryAllByTestId(/^product-row-/)).toHaveLength(0);
  });

  it('shows aria-busy skeleton rows while the request is in flight', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    renderApp();
    const loading = screen.getByTestId('loading');
    expect(loading).toHaveAttribute('aria-busy', 'true');
    expect(within(loading).getByRole('status')).toHaveTextContent('Loading products');
    expect(screen.queryByTestId('product-table')).toBeNull();
  });

  it('shows the error state with role=alert and Retry reloads the 10 rows', async () => {
    const user = userEvent.setup();
    mockFetchFail();
    renderApp();
    const err = await screen.findByTestId('error-state');
    expect(err).toHaveAttribute('role', 'alert');
    expect(within(err).getByText('Could not load products')).toBeInTheDocument();
    mockFetchOk();
    await user.click(screen.getByTestId('retry'));
    await waitFor(() => expect(screen.getAllByTestId(/^product-row-/)).toHaveLength(10));
    expect(screen.queryByTestId('error-state')).toBeNull();
  });

  it('Retry shows the aria-busy skeleton while the second request is pending', async () => {
    const user = userEvent.setup();
    mockFetchFail();
    renderApp();
    await screen.findByTestId('error-state');
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    await user.click(screen.getByTestId('retry'));
    const loading = await screen.findByTestId('loading');
    expect(loading).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByTestId('error-state')).toBeNull();
  });

  it('treats a non-2xx answer as an error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })));
    renderApp();
    expect(await screen.findByTestId('error-state')).toHaveTextContent('status 500');
  });
});

describe('accessibility (AC9, axe)', () => {
  const combos = [
    ['dark', 'compact'],
    ['dark', 'comfortable'],
    ['light', 'compact'],
    ['light', 'comfortable'],
  ] as const;

  // These four runs check structure only: jsdom has no CSS, so color-contrast is disabled in AXE_OPTIONS.
  // Contrast is covered by the manual axe DevTools check (UAT U18).
  it.each(combos)('catalog has no axe violations in %s / %s', async (theme, density) => {
    mockFetchOk();
    window.localStorage.setItem('cpq.theme', theme);
    window.localStorage.setItem('cpq.density', density);
    const { container } = renderApp();
    await catalogLoaded();
    expect(document.documentElement.dataset.theme).toBe(theme);
    expect(document.documentElement.dataset.density).toBe(density);
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('empty state has no axe violations', async () => {
    mockFetchOk(productList([]));
    const { container } = renderApp();
    await screen.findByTestId('empty-state');
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('loading state has no axe violations', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    const { container } = renderApp();
    expect(screen.getByTestId('loading')).toBeInTheDocument();
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('error state has no axe violations', async () => {
    mockFetchFail();
    const { container } = renderApp();
    await screen.findByTestId('error-state');
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('the stepper links, toggles, section nav, search and status group are tab stops, the table is one stop', async () => {
    mockFetchOk();
    const user = userEvent.setup();
    renderApp();
    await catalogLoaded();
    await user.tab();
    expect(screen.getByTestId('step-catalog')).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId('step-price-books')).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId('step-pricing')).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId('toggle-theme')).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId('toggle-density')).toHaveFocus();
    await user.tab(); // slice 007: the section nav sits above the H1, before the toolbar
    expect(screen.getByTestId('nav-products')).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId('nav-categories')).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId('search-input')).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId('status-all')).toHaveFocus(); // the chip group is one tab stop (arrows move inside)
    await user.tab();
    expect(screen.getByTestId('new-product')).toHaveFocus(); // slice 004: primary toolbar button after the chips
    await user.tab();
    expect(screen.getByRole('grid', { name: 'Products' }).contains(document.activeElement)).toBe(true);
    await user.tab();
    expect(screen.getByRole('grid', { name: 'Products' }).contains(document.activeElement)).toBe(false);
  });
});
