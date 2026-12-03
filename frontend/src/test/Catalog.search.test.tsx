import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetchOk, mockProductsApi, renderApp, requestedUrls, router } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

const AXE_OPTIONS = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  rules: { 'color-contrast': { enabled: false } },
};

const skus = () => screen.getAllByTestId(/^product-row-/).map((r) => within(r).getAllByRole('rowheader')[0]?.textContent);
const sortAttr = () => ['sku', 'name', 'category', 'status'].map((c) => screen.getByTestId(`col-${c}`).getAttribute('aria-sort'));

async function ready() {
  await screen.findByTestId('product-table');
}

describe('search (AC1, AC3, AC7)', () => {
  it('debounces typing: one request for the settled text, none for intermediate keystrokes', async () => {
    const fetchMock = mockProductsApi();
    const user = userEvent.setup();
    renderApp();
    await ready();
    await user.type(screen.getByRole('searchbox', { name: 'Search products' }), 'lic');
    expect(requestedUrls(fetchMock)).toEqual(['/api/products']); // still waiting for the 250 ms pause
    await waitFor(() => expect(requestedUrls(fetchMock)).toEqual(['/api/products', '/api/products?q=lic']));
    await waitFor(() => expect(skus()).toEqual(['LIC-VPN-100', 'SW-ERP-ENT']));
    expect(screen.getByTestId('product-count')).toHaveTextContent('2 products');
    expect(router.url).toBe('/catalog?q=lic');
    expect(screen.getByTestId('step-catalog')).toHaveTextContent('10 products');
  });

  it('trims the text before sending it and keeps it out of the URL when blank', async () => {
    const fetchMock = mockProductsApi();
    const user = userEvent.setup();
    renderApp();
    await ready();
    await user.type(screen.getByTestId('search-input'), '  srv  ');
    await waitFor(() => expect(requestedUrls(fetchMock)).toContain('/api/products?q=srv'));
    expect(router.url).toBe('/catalog?q=srv');
  });

  it('Escape clears the search at once and restores all rows', async () => {
    const fetchMock = mockProductsApi();
    const user = userEvent.setup();
    renderApp('/catalog?q=lic');
    await waitFor(() => expect(skus()).toEqual(['LIC-VPN-100', 'SW-ERP-ENT']));
    const box = screen.getByTestId('search-input');
    expect(box).toHaveValue('lic');
    await user.click(box);
    await user.keyboard('{Escape}');
    expect(box).toHaveValue('');
    await waitFor(() => expect(skus()).toHaveLength(10));
    expect(router.url).toBe('/catalog');
    expect(requestedUrls(fetchMock).at(-1)).toBe('/api/products');
  });

  it('shows the "no search results" state, then Clear search resets q and status (AC3)', async () => {
    mockProductsApi();
    const user = userEvent.setup();
    renderApp('/catalog?q=xyz&status=active');
    const empty = await screen.findByTestId('empty-state');
    expect(within(empty).getByText('No products match "xyz"')).toBeInTheDocument();
    expect(within(empty).getByText('Check the spelling or search by SKU, name or category.')).toBeInTheDocument();
    expect(screen.getByTestId('product-count')).toHaveTextContent('0 products');
    await user.click(screen.getByTestId('clear-search'));
    await waitFor(() => expect(skus()).toHaveLength(10));
    expect(screen.getByTestId('search-input')).toHaveValue('');
    expect(screen.getByTestId('status-all')).toHaveAttribute('aria-checked', 'true');
    expect(router.url).toBe('/catalog');
  });

  it('uses the filters wording when only the status filter is set, and keeps the catalog-empty state otherwise', async () => {
    mockFetchOk({ items: [], total: 0 });
    const { unmount } = renderApp('/catalog?status=inactive');
    expect(await screen.findByText('No products match these filters')).toBeInTheDocument();
    unmount();
    renderApp('/catalog');
    const empty = await screen.findByTestId('empty-state');
    expect(within(empty).getByText('No products yet')).toBeInTheDocument();
    // no-data state offers "+ New product" (slice 004), not "Clear search"
    expect(within(empty).getByRole('button', { name: '+ New product' })).toBeInTheDocument();
    expect(within(empty).queryByTestId('clear-search')).toBeNull();
  });

  it('uses the singular for one product', async () => {
    mockProductsApi();
    renderApp('/catalog?q=server');
    await waitFor(() => expect(screen.getByTestId('product-count')).toHaveTextContent('1 product'));
    expect(screen.getByTestId('product-count')).not.toHaveTextContent('1 products');
  });
});

describe('sorting (AC5)', () => {
  it('defaults to SKU ascending with aria-sort on every header', async () => {
    mockProductsApi();
    renderApp();
    await ready();
    expect(sortAttr()).toEqual(['ascending', 'none', 'none', 'none']);
    expect(screen.getByTestId('col-sku')).toHaveTextContent('↑');
  });

  it('clicking a header requests sort=name, clicking again flips to desc, and the URL follows', async () => {
    const fetchMock = mockProductsApi();
    const user = userEvent.setup();
    renderApp();
    await ready();
    await user.click(screen.getByTestId('col-name'));
    await waitFor(() => expect(skus()[0]).toBe('NET-SW48-POE'));
    expect(skus().at(-1)).toBe('LIC-VPN-100');
    expect(sortAttr()).toEqual(['none', 'ascending', 'none', 'none']);
    expect(screen.getByTestId('col-name')).toHaveTextContent('↑');
    expect(requestedUrls(fetchMock).at(-1)).toBe('/api/products?sort=name');
    expect(router.url).toBe('/catalog?sort=name');

    await user.click(screen.getByTestId('col-name'));
    await waitFor(() => expect(skus()[0]).toBe('LIC-VPN-100'));
    expect(sortAttr()).toEqual(['none', 'descending', 'none', 'none']);
    expect(screen.getByTestId('col-name')).toHaveTextContent('↓');
    expect(requestedUrls(fetchMock).at(-1)).toBe('/api/products?sort=name&order=desc');
    expect(router.url).toBe('/catalog?sort=name&order=desc');
  });

  it('sorts from the keyboard (Enter on a focused header)', async () => {
    const fetchMock = mockProductsApi();
    const user = userEvent.setup();
    renderApp();
    await ready();
    act(() => screen.getByTestId('col-category').focus());
    await user.keyboard('{Enter}');
    await waitFor(() => expect(requestedUrls(fetchMock).at(-1)).toBe('/api/products?sort=category'));
    await waitFor(() => expect(skus()[0]).toBe('CAB-CAT6A-50'));
    expect(sortAttr()).toEqual(['none', 'none', 'ascending', 'none']);
  });

  it('keeps the previous rows visible and sets aria-busy while a new query loads', async () => {
    mockProductsApi();
    const user = userEvent.setup();
    renderApp();
    await ready();
    let release: (r: Response) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((res) => (release = res))));
    await user.click(screen.getByTestId('col-status'));
    await waitFor(() => expect(screen.getByTestId('product-table')).toHaveAttribute('aria-busy', 'true'));
    expect(screen.getAllByTestId(/^product-row-/)).toHaveLength(10);
    expect(screen.queryByTestId('loading')).toBeNull();
    release(new Response(JSON.stringify({ items: [], total: 0 }), { status: 200 }));
    await waitFor(() => expect(screen.getByTestId('product-table')).toHaveAttribute('aria-busy', 'false'));
  });
});

describe('status filter (AC6, AC8)', () => {
  it('Inactive requests status=inactive, shows 2 rows and leaves the stepper at 10', async () => {
    const fetchMock = mockProductsApi();
    const user = userEvent.setup();
    renderApp();
    await ready();
    await user.click(screen.getByTestId('status-inactive'));
    await waitFor(() => expect(skus()).toEqual(['SRV-EDGE-02', 'UPS-3KVA-RM']));
    expect(requestedUrls(fetchMock).at(-1)).toBe('/api/products?status=inactive');
    expect(screen.getByTestId('product-count')).toHaveTextContent('2 products');
    expect(screen.getByTestId('status-inactive')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('step-catalog')).toHaveTextContent('10 products');
    expect(router.url).toBe('/catalog?status=inactive');
  });

  it('cannot be emptied: pressing the selected chip keeps it selected', async () => {
    mockProductsApi();
    const user = userEvent.setup();
    renderApp();
    await ready();
    await user.click(screen.getByTestId('status-all'));
    expect(screen.getByTestId('status-all')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radiogroup', { name: 'Status' })).toBeInTheDocument();
  });

  it('combines with search: q=soft&status=active', async () => {
    const fetchMock = mockProductsApi();
    const user = userEvent.setup();
    renderApp();
    await ready();
    await user.click(screen.getByTestId('status-active'));
    await user.type(screen.getByTestId('search-input'), 'soft');
    await waitFor(() => expect(skus()).toEqual(['LIC-VPN-100', 'SW-ERP-ENT']));
    expect(requestedUrls(fetchMock).at(-1)).toBe('/api/products?q=soft&status=active');
  });
});

describe('URL state (AC7, U13-U15)', () => {
  it('restores everything from a direct URL', async () => {
    const fetchMock = mockProductsApi();
    renderApp('/catalog?q=lic&sort=name&order=desc&status=active');
    await waitFor(() => expect(skus()).toEqual(['LIC-VPN-100', 'SW-ERP-ENT']));
    expect(screen.getByTestId('search-input')).toHaveValue('lic');
    expect(screen.getByTestId('status-active')).toHaveAttribute('aria-checked', 'true');
    expect(sortAttr()).toEqual(['none', 'descending', 'none', 'none']);
    expect(screen.getByTestId('col-name')).toHaveTextContent('↓');
    expect(requestedUrls(fetchMock)[0]).toBe('/api/products?q=lic&sort=name&order=desc&status=active');
  });

  it('Back restores the previous filter state, including the search box', async () => {
    mockProductsApi();
    const user = userEvent.setup();
    renderApp('/catalog?q=lic&status=active');
    await waitFor(() => expect(skus()).toHaveLength(2));
    await user.click(screen.getByTestId('status-all'));
    await waitFor(() => expect(router.url).toBe('/catalog?q=lic'));
    act(() => void router.navigate?.(-1));
    await waitFor(() => expect(screen.getByTestId('status-active')).toHaveAttribute('aria-checked', 'true'));
    expect(skus()).toEqual(['LIC-VPN-100', 'SW-ERP-ENT']);

    // Back across a search change updates the text box too.
    await user.click(screen.getByTestId('col-name'));
    await waitFor(() => expect(router.url).toContain('sort=name'));
    act(() => void router.navigate?.('/catalog?q=hard'));
    await waitFor(() => expect(screen.getByTestId('search-input')).toHaveValue('hard'));
    act(() => void router.navigate?.(-1));
    await waitFor(() => expect(screen.getByTestId('search-input')).toHaveValue('lic'));
  });

  it('typing pushes one history entry per search: Back leaves the search in one step', async () => {
    mockProductsApi();
    const user = userEvent.setup();
    renderApp();
    await ready();
    const box = screen.getByTestId('search-input');
    await user.type(box, 'lic');
    await waitFor(() => expect(router.url).toBe('/catalog?q=lic'));
    await user.type(box, 'x'); // edit of the same search: replaces the entry
    await waitFor(() => expect(router.url).toBe('/catalog?q=licx'));
    act(() => void router.navigate?.(-1));
    await waitFor(() => expect(router.url).toBe('/catalog'));
    await waitFor(() => expect(box).toHaveValue(''));
  });

  it('ignores unknown values and never sends them to the API (U15)', async () => {
    const fetchMock = mockProductsApi();
    renderApp('/catalog?sort=price&order=up&status=deleted');
    await ready();
    expect(requestedUrls(fetchMock)).toEqual(['/api/products']);
    expect(sortAttr()).toEqual(['ascending', 'none', 'none', 'none']);
    expect(skus()[0]).toBe('CAB-CAT6A-50');
  });

  it('caps an over-long q at 100 characters before calling the API', async () => {
    const fetchMock = mockProductsApi();
    renderApp(`/catalog?q=${'a'.repeat(120)}`);
    await screen.findByTestId('empty-state');
    expect(requestedUrls(fetchMock)[0]).toBe(`/api/products?q=${'a'.repeat(100)}`);
  });
});

describe('accessibility (axe)', () => {
  it('toolbar + table has no violations', async () => {
    mockProductsApi();
    const { container } = renderApp('/catalog?sort=name');
    await ready();
    expect(screen.getByRole('searchbox', { name: 'Search products' })).toBeInTheDocument();
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('toolbar + "no search results" state has no violations', async () => {
    mockProductsApi();
    const { container } = renderApp('/catalog?q=xyz');
    await screen.findByTestId('clear-search');
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });
});
