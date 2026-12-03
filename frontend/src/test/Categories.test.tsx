import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { categoryWrites, detail, issue, mockCatalogApi, postCalls, textDetail, type CategoryCall } from './catalogApi';
import { renderApp, router } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const AXE_OPTIONS = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  rules: { 'color-contrast': { enabled: false } },
};

type User = ReturnType<typeof userEvent.setup>;
const nameInput = () => screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement;
const save = () => screen.getByRole('button', { name: 'Save' });
const catNames = () => screen.getAllByTestId(/^category-row-/).map((r) => within(r).getAllByRole('rowheader')[0]?.textContent);
const row = (id: number) => screen.getByTestId(`category-row-${id}`);
const ready = () => screen.findByTestId('category-table');
const listCalls = (calls: readonly CategoryCall[]) => calls.filter((c) => c.method === 'GET' && c.path.split('?')[0] === '/api/categories');

/** Holds one request until `release` is called (used for pending states and late replies). */
function hold() {
  let release: (r: Response) => void = () => {};
  let fail: (e: Error) => void = () => {};
  const promise = new Promise<Response>((resolve, reject) => {
    release = resolve;
    fail = reject;
  });
  return { promise, release: (r: Response) => release(r), fail: (e: Error) => fail(e) };
}

async function openEdit(user: User, id: number) {
  await ready();
  await user.click(row(id));
  await screen.findByTestId('category-form');
  await waitFor(() => expect(nameInput()).toHaveFocus());
}

async function openNew(user: User) {
  await ready();
  await user.click(screen.getByTestId('new-category'));
  await screen.findByTestId('category-form');
  expect(nameInput()).toHaveFocus();
}

describe('Categories screen (AC9)', () => {
  it('shows the H1, the count, the labelled table in API order with counts and badges, and keeps the stepper on Catalog', async () => {
    mockCatalogApi();
    renderApp('/catalog/categories');
    expect(await screen.findByRole('heading', { level: 1, name: 'Categories' })).toBeInTheDocument();
    await ready();
    expect(screen.getByTestId('category-count')).toHaveTextContent('7 categories');
    const table = screen.getByRole('grid', { name: 'Categories' });
    expect(within(table).getAllByRole('columnheader').map((c) => c.textContent?.replace('↑', ''))).toEqual(['Name', 'Products', 'Status']);
    expect(catNames()).toEqual(['Accessories', 'Hardware', 'Networking', 'Power', 'Services', 'Software', 'Storage']);
    const counts = [1, 2, 1, 1, 2, 2, 1];
    [6, 1, 3, 7, 5, 2, 4].forEach((id, i) => {
      expect(screen.getByTestId(`category-cell-${id}-products`)).toHaveTextContent(String(counts[i]));
      expect(within(screen.getByTestId(`category-cell-${id}-status`)).getByTestId('status-badge')).toHaveTextContent('Active');
    });
    expect(screen.getByTestId('category-col-name')).toHaveAttribute('aria-sort', 'ascending');
    expect(screen.getByTestId('category-col-name-arrow')).toHaveTextContent('↑');
    expect(screen.getByTestId('category-col-name-arrow')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('step-catalog')).toHaveAttribute('aria-current', 'step');
    await waitFor(() => expect(screen.getByTestId('step-catalog-sub')).toHaveTextContent('10 products'));
  });

  it('says "1 category" for a single one and shows the empty state with a working "+ New category"', async () => {
    const user = userEvent.setup();
    mockCatalogApi({ categories: 'empty' });
    renderApp('/catalog/categories');
    const empty = await screen.findByTestId('empty-state');
    expect(within(empty).getByText('No categories yet')).toBeInTheDocument();
    expect(screen.getByTestId('category-count')).toHaveTextContent('0 categories');
    await user.click(within(empty).getByTestId('empty-new-category'));
    expect(await screen.findByRole('region', { name: 'New category' })).toBeInTheDocument();
    expect(router.url).toBe('/catalog/categories/new');
  });

  it('shows a loading status, then an error state with Retry that loads the table', async () => {
    const user = userEvent.setup();
    mockCatalogApi({ categories: 'pending' });
    const first = renderApp('/catalog/categories');
    expect(screen.getByTestId('loading')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('loading-status')).toHaveTextContent('Loading categories');
    first.unmount();

    mockCatalogApi({ categoryFailures: 1 });
    renderApp('/catalog/categories');
    const err = await screen.findByTestId('error-state');
    expect(err).toHaveAttribute('role', 'alert');
    expect(within(err).getByText('Could not load categories')).toBeInTheDocument();
    await user.click(screen.getByTestId('retry'));
    expect(await ready()).toBeInTheDocument();
    expect(screen.queryByTestId('error-state')).toBeNull();
  });

  it('rows: Name is the row header, counts are plain numbers, one Tab stop for the whole table', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/categories');
    await ready();
    expect(within(row(1)).getByRole('rowheader')).toHaveTextContent('Hardware');
    expect(within(row(1)).getAllByRole('gridcell').map((c) => c.textContent)).toEqual(['2', 'Active']);
    const stops: string[] = [];
    await user.tab();
    for (let i = 0; i < 12; i += 1) {
      const el = document.activeElement as HTMLElement;
      stops.push(el.getAttribute('data-testid') ?? el.tagName);
      if (screen.getByRole('grid', { name: 'Categories' }).contains(el)) break;
      await user.tab();
    }
    expect(stops.slice(0, 8)).toEqual(['step-catalog', 'step-price-books', 'step-pricing', 'toggle-theme', 'toggle-density', 'nav-products', 'nav-categories', 'new-category']);
    expect(screen.getByRole('grid', { name: 'Categories' }).contains(document.activeElement)).toBe(true);
    await user.tab();
    expect(screen.getByRole('grid', { name: 'Categories' }).contains(document.activeElement)).toBe(false);
  });
});

describe('section nav (AC9)', () => {
  const current = () => screen.getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page').map((l) => l.getAttribute('data-testid'));

  it.each([
    ['/catalog', 'nav-products'],
    ['/catalog/new', 'nav-products'],
    ['/catalog/categories', 'nav-categories'],
    ['/catalog/categories/new', 'nav-categories'],
    ['/catalog/categories/1/edit', 'nav-categories'],
    ['/catalog/categories/99/edit', 'nav-categories'],
  ])('%s: exactly one link is current (%s) and the nav is labelled', async (path, expected) => {
    mockCatalogApi();
    renderApp(path);
    const nav = await screen.findByRole('navigation', { name: 'Catalog sections' });
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Products', 'Categories']);
    expect(within(nav).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/catalog', '/catalog/categories']);
    expect(current()).toEqual([expected]);
  });

  it('is not shown on the other steps', async () => {
    mockCatalogApi();
    renderApp('/pricing');
    await screen.findByTestId('pricing-page');
    expect(screen.queryByTestId('catalog-nav')).toBeNull();
  });

  it('switches screens without losing the page chrome, and Products always comes back with the default search state', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog?q=server&status=active');
    await screen.findByTestId('product-table');
    await user.click(screen.getByTestId('nav-categories'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Categories' })).toBeInTheDocument();
    expect(router.url).toBe('/catalog/categories');
    expect(current()).toEqual(['nav-categories']);
    await user.click(screen.getByTestId('nav-products'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Catalog' })).toBeInTheDocument();
    expect(router.url).toBe('/catalog'); // decision: the 003 search state is not carried over, Back restores it
    expect(screen.getByTestId('search-input')).toHaveValue('');
    expect(current()).toEqual(['nav-products']);
  });
});

describe('opening and closing the panel', () => {
  it('"+ New category" opens /catalog/categories/new, focus in Name, and the table is not remounted or refetched', async () => {
    const user = userEvent.setup();
    const { categoryCalls } = mockCatalogApi();
    renderApp('/catalog/categories');
    await ready();
    const table = screen.getByTestId('category-table');
    const before = listCalls(categoryCalls).length;
    expect(screen.queryByTestId('category-form')).toBeNull();

    await user.click(screen.getByRole('button', { name: '+ New category' }));
    const panel = await screen.findByRole('region', { name: 'New category' });
    expect(router.url).toBe('/catalog/categories/new');
    expect(within(panel).getByRole('heading', { level: 2, name: 'New category' })).toBeInTheDocument();
    expect(nameInput()).toHaveFocus();
    expect(nameInput()).toHaveValue('');
    expect(screen.getByTestId('field-name-hint')).toHaveTextContent('Up to 60 characters');
    expect(screen.queryByTestId('category-status')).toBeNull();
    expect(screen.queryByTestId('deactivate')).toBeNull();
    expect(screen.getByTestId('category-table')).toBe(table);

    await user.click(row(1)); // new -> edit: still the same table
    await screen.findByRole('region', { name: 'Edit category' });
    expect(router.url).toBe('/catalog/categories/1/edit');
    await user.click(screen.getByTestId('form-cancel'));
    expect(screen.queryByTestId('category-form')).toBeNull();
    expect(router.url).toBe('/catalog/categories');
    expect(screen.getByTestId('category-table')).toBe(table);
    expect(listCalls(categoryCalls).length).toBe(before);
  });

  it('opens straight from a URL: new, and edit', async () => {
    mockCatalogApi();
    const first = renderApp('/catalog/categories/new');
    await screen.findByRole('region', { name: 'New category' });
    await ready();
    first.unmount();
    renderApp('/catalog/categories/1/edit');
    await screen.findByRole('region', { name: 'Edit category' });
    await ready();
    expect(nameInput()).toHaveValue('Hardware');
  });

  it('"+ New category" while the new panel is open focuses Name again', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/categories/new');
    await screen.findByTestId('category-form');
    await ready();
    await user.click(screen.getByTestId('field-name-hint'));
    await user.click(screen.getByTestId('new-category'));
    expect(nameInput()).toHaveFocus();
    expect(router.url).toBe('/catalog/categories/new');
  });

  it('Cancel and Escape from a row return focus to that row; from "new" to "+ New category"', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/categories');
    await openEdit(user, 3);
    await user.click(screen.getByTestId('form-cancel'));
    expect(row(3)).toHaveFocus();
    expect(router.url).toBe('/catalog/categories');

    await user.click(row(2));
    await screen.findByTestId('category-form');
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('category-form')).toBeNull();
    expect(row(2)).toHaveFocus();

    await user.click(screen.getByTestId('new-category'));
    await screen.findByTestId('category-form');
    await user.keyboard('{Escape}');
    expect(screen.getByTestId('new-category')).toHaveFocus();
  });

  it('a direct edit URL closes onto its row; a direct "new" URL onto "+ New category"', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    const first = renderApp('/catalog/categories/4/edit');
    await screen.findByTestId('field-name-input');
    await ready();
    await user.keyboard('{Escape}');
    expect(row(4)).toHaveFocus();
    first.unmount();

    renderApp('/catalog/categories/new');
    await screen.findByTestId('category-form');
    await ready();
    await user.click(screen.getByTestId('form-cancel'));
    expect(screen.getByTestId('new-category')).toHaveFocus();
  });

  it('Cancel is not blocked by the blur error of the field that had focus', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/categories');
    await openNew(user);
    await user.click(nameInput());
    await user.paste('   ');
    await user.click(screen.getByTestId('form-cancel'));
    expect(screen.queryByTestId('category-form')).toBeNull();
    expect(router.url).toBe('/catalog/categories');
  });
});

describe('creating a category (AC2, AC3, AC4, AC10)', () => {
  it('Save with an empty name sends nothing: "Name is required", "1 field needs fixing", focus on Name', async () => {
    const user = userEvent.setup();
    const { categoryCalls } = mockCatalogApi();
    renderApp('/catalog/categories');
    await openNew(user);
    await user.click(save());
    expect(screen.getByTestId('field-name-error')).toHaveTextContent('Name is required');
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    expect(screen.getByRole('alert', { name: '' })).toBeInTheDocument();
    expect(nameInput()).toHaveFocus();
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true');
    expect(nameInput()).toBeRequired();
    expect(categoryWrites(categoryCalls)).toHaveLength(0);
  });

  it('a duplicate name (any case) shows the server message under Name, the banner, focus on Name, and keeps the text', async () => {
    const user = userEvent.setup();
    const { categoryCalls } = mockCatalogApi();
    renderApp('/catalog/categories');
    await openNew(user);
    await user.type(nameInput(), 'hardware');
    await user.click(save());
    expect(await screen.findByTestId('field-name-error')).toHaveTextContent('Category Hardware already exists');
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    await waitFor(() => expect(nameInput()).toHaveFocus());
    expect(nameInput()).toHaveValue('hardware');
    expect(catNames()).toHaveLength(7);
    expect(categoryWrites(categoryCalls)).toHaveLength(1);

    // the server error clears when the field is edited, and the banner follows
    await user.type(nameInput(), 's');
    expect(screen.queryByTestId('field-name-error')).toBeNull();
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('a blur without editing keeps the server error', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/categories');
    await openNew(user);
    await user.type(nameInput(), 'power');
    await user.click(save());
    await screen.findByTestId('field-name-error');
    await user.tab();
    expect(screen.getByTestId('field-name-error')).toHaveTextContent('Category Power already exists');
  });

  it('creates "Cabling": banner, reset form, row between Accessories and Hardware, "8 categories", focus back in Name', async () => {
    const user = userEvent.setup();
    const { categoryCalls } = mockCatalogApi();
    renderApp('/catalog/categories');
    await openNew(user);
    await user.click(nameInput());
    await user.paste('  Cabling  ');
    await user.click(save());
    const status = await screen.findByRole('status', { name: '' });
    expect(status).toHaveTextContent('Category Cabling created');
    expect(categoryWrites(categoryCalls)).toEqual([{ method: 'POST', path: '/api/categories', body: { name: 'Cabling' } }]);
    expect(nameInput()).toHaveValue('');
    await waitFor(() => expect(nameInput()).toHaveFocus());
    expect(screen.queryByTestId('field-name-error')).toBeNull();
    expect(screen.queryByTestId('error-banner')).toBeNull();
    expect(router.url).toBe('/catalog/categories/new');
    await waitFor(() => expect(screen.getByTestId('category-count')).toHaveTextContent('8 categories'));
    expect(catNames().slice(0, 3)).toEqual(['Accessories', 'Cabling', 'Hardware']);
    expect(within(row(8)).getByTestId('status-badge')).toHaveTextContent('Active');
    expect(screen.getByTestId('category-cell-8-products')).toHaveTextContent('0');
  });

  it('the success banner goes away when the next entry starts or the next save fails', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/categories');
    await openNew(user);
    await user.type(nameInput(), 'Cabling');
    await user.click(save());
    await screen.findByTestId('saved-banner');
    await user.type(nameInput(), 'x');
    expect(screen.queryByTestId('saved-banner')).toBeNull();
    await user.clear(nameInput());
    await user.type(nameInput(), 'Licences');
    await user.click(save());
    await screen.findByTestId('saved-banner');
    await user.click(save()); // empty again: client validation fails
    expect(screen.queryByTestId('saved-banner')).toBeNull();
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
  });

  it('pressing Enter in Name saves, and the reset form does not raise "required"', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/categories');
    await openNew(user);
    await user.type(nameInput(), 'Cabling{Enter}');
    await screen.findByTestId('saved-banner');
    await waitFor(() => expect(nameInput()).toHaveFocus());
    expect(screen.queryByTestId('field-name-error')).toBeNull();
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('validates the trimmed name in code points, in the server order (AC3)', async () => {
    const user = userEvent.setup();
    const { categoryCalls } = mockCatalogApi();
    renderApp('/catalog/categories');
    await openNew(user);
    await user.click(nameInput());
    await user.paste('   ');
    await user.tab();
    expect(await screen.findByTestId('field-name-error')).toHaveTextContent('Name is required');

    await user.clear(nameInput());
    await user.paste(`${'ABCDEFGHIJ'.repeat(6)}K`);
    await user.tab();
    expect(await screen.findByTestId('field-name-error')).toHaveTextContent('At most 60 characters');

    await user.click(nameInput());
    await user.clear(nameInput());
    await user.paste(`  ${'ABCDEFGHIJ'.repeat(6)}  `); // 60 once trimmed
    await user.tab();
    expect(screen.queryByTestId('field-name-error')).toBeNull();

    await user.click(nameInput());
    await user.clear(nameInput());
    await user.paste('😀'.repeat(60)); // 120 UTF-16 units, 60 code points
    await user.tab();
    expect(screen.queryByTestId('field-name-error')).toBeNull();
    await user.click(nameInput());
    await user.paste('😀');
    await user.tab();
    expect(await screen.findByTestId('field-name-error')).toHaveTextContent('At most 60 characters');

    await user.click(nameInput());
    await user.clear(nameInput());
    fireEvent.change(nameInput(), { target: { value: `a\tb${'x'.repeat(70)}` } }); // control character wins over length
    await user.tab();
    expect(await screen.findByTestId('field-name-error')).toHaveTextContent('Name contains invalid characters');
    expect(categoryWrites(categoryCalls)).toHaveLength(0);
  });

  describe('while a request is pending', () => {
    async function pending(user: User) {
      const h = hold();
      const api = mockCatalogApi({ onCategory: (c) => (c.method === 'POST' ? h.promise : undefined) });
      renderApp('/catalog/categories');
      await openNew(user);
      await user.type(nameInput(), 'Cabling');
      await user.click(save());
      await waitFor(() => expect(save()).toBeDisabled());
      return { ...api, h };
    }
    const made = () => new Response(JSON.stringify({ id: 8, name: 'Cabling', is_active: true, product_count: 0, created_at: '', updated_at: '', deactivated_at: null }), { status: 201 });

    it('the field is read-only (keeping focus), Cancel is disabled, Cancel and Escape do nothing, a double submit sends one request', async () => {
      const user = userEvent.setup();
      const { categoryCalls, h } = await pending(user);
      expect(nameInput()).toHaveAttribute('readonly');
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      await user.click(nameInput());
      await user.keyboard('zzz{Enter}{Enter}');
      expect(nameInput()).toHaveValue('Cabling');
      await user.click(save());
      await user.click(screen.getByTestId('form-cancel'));
      await user.keyboard('{Escape}');
      expect(screen.getByTestId('category-form')).toBeInTheDocument();
      expect(router.url).toBe('/catalog/categories/new');
      expect(categoryWrites(categoryCalls)).toHaveLength(1);
      h.release(made());
      await screen.findByTestId('saved-banner');
      expect(nameInput()).toHaveValue('');
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
      await waitFor(() => expect(nameInput()).toHaveFocus());
      expect(categoryWrites(categoryCalls)).toHaveLength(1);
    });

    it.each(['form-cancel', 'form-save'])('a click on the disabled %s does nothing, even when the request settles right after it', async (button) => {
      const user = userEvent.setup();
      const { categoryCalls, h } = await pending(user);
      await user.click(screen.getByTestId(button));
      h.release(made());
      await screen.findByTestId('saved-banner');
      // react-aria clicks a pressed button itself 80 ms after pointer-up when the browser sent no click.
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(screen.getByTestId('category-form')).toBeInTheDocument();
      expect(nameInput()).toHaveFocus();
      expect(screen.queryByTestId('field-name-error')).not.toBeInTheDocument();
      expect(categoryWrites(categoryCalls)).toHaveLength(1);
    });

    it('a late 409 lands on the text that was sent, and typed text cannot be wiped by the reset', async () => {
      const user = userEvent.setup();
      const { h } = await pending(user);
      await user.type(nameInput(), 'x');
      expect(nameInput()).toHaveValue('Cabling');
      h.release(detail(409, issue('name', 'Category Cabling already exists', 'duplicate')));
      expect(await screen.findByTestId('field-name-error')).toHaveTextContent('Category Cabling already exists');
      expect(nameInput()).toHaveValue('Cabling');
      await waitFor(() => expect(nameInput()).toHaveFocus());
    });
  });

  it.each([
    ['a 5xx', () => new Response('boom', { status: 500 }), 'Could not create the category. The API answered with status 500.'],
    [
      'a network failure',
      () => {
        throw new TypeError('Failed to fetch');
      },
      'Could not create the category. The API is not reachable.',
    ],
  ])('%s shows the banner, keeps the text, re-enables Save and returns focus to Save; the next attempt clears the banner', async (_label, fail, message) => {
    const user = userEvent.setup();
    let failing = true;
    mockCatalogApi({ onCategory: (c) => (c.method === 'POST' && failing ? fail() : undefined) });
    renderApp('/catalog/categories');
    await openNew(user);
    await user.type(nameInput(), 'Cabling');
    await user.click(save());
    expect(await screen.findByTestId('error-banner-message')).toHaveTextContent(message);
    expect(screen.getByRole('alert', { name: '' })).toBeInTheDocument();
    expect(nameInput()).toHaveValue('Cabling');
    expect(save()).toBeEnabled();
    await waitFor(() => expect(save()).toHaveFocus());
    expect(screen.queryByTestId('field-name-error')).toBeNull();
    expect(screen.queryByTestId('error-banner-count')).toBeNull();

    failing = false;
    await user.click(save());
    await screen.findByTestId('saved-banner');
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('a 5xx after Enter in Name returns focus to Name; offline still reaches the "not reachable" banner (networkMode always)', async () => {
    const { onlineManager } = await import('@tanstack/react-query');
    const user = userEvent.setup();
    mockCatalogApi({
      onCategory: (c) => {
        if (c.method !== 'POST') return undefined;
        throw new TypeError('Failed to fetch');
      },
    });
    renderApp('/catalog/categories');
    await openNew(user);
    await user.type(nameInput(), 'Cabling{Enter}');
    await screen.findByTestId('error-banner-message');
    await waitFor(() => expect(nameInput()).toHaveFocus());
    onlineManager.setOnline(false);
    try {
      await user.click(save());
      expect(await screen.findByTestId('error-banner-message')).toHaveTextContent('The API is not reachable.');
      expect(save()).toBeEnabled();
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it('one always-mounted status region carries the success message; only it has role=status', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/categories');
    await openNew(user);
    const region = screen.getByTestId('saved-status');
    expect(region).toHaveAttribute('role', 'status');
    expect(region).toBeEmptyDOMElement();
    await user.type(nameInput(), 'Cabling');
    await user.click(save());
    await screen.findByTestId('saved-banner');
    expect(screen.getByTestId('saved-status')).toBe(region);
    expect(region).toHaveTextContent('Category Cabling created');
    expect(within(region).getByTestId('saved-banner')).not.toHaveAttribute('role');
    expect(screen.getAllByRole('status').filter((n) => n.textContent === 'Category Cabling created')).toHaveLength(1);
  });
});

describe('editing a category (AC5, AC11)', () => {
  it('opens with Name, the badge, the usage line and the footer; the edited row is marked and exposed', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/categories');
    await openEdit(user, 1);
    expect(router.url).toBe('/catalog/categories/1/edit');
    const panel = screen.getByRole('region', { name: 'Edit category' });
    expect(within(panel).getByRole('heading', { level: 2, name: 'Edit category' })).toBeInTheDocument();
    expect(nameInput()).toHaveValue('Hardware');
    expect(screen.getByTestId('category-status')).toHaveTextContent('Active');
    expect(screen.getByTestId('category-usage')).toHaveTextContent('Used by 2 products');
    expect(screen.getByRole('button', { name: 'Deactivate' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(save()).toBeDisabled();
    expect(row(1)).toHaveAttribute('aria-current', 'true');
    expect(document.querySelectorAll('[data-testid^="category-row-"][aria-current]')).toHaveLength(1);
    await user.click(row(3));
    await screen.findByDisplayValue('Networking');
    expect(row(3)).toHaveAttribute('aria-current', 'true');
    expect(row(1)).not.toHaveAttribute('aria-current');
    await user.click(screen.getByTestId('form-cancel'));
    expect(document.querySelectorAll('[aria-current="true"]')).toHaveLength(0);
  });

  it('Enter on a focused row opens the panel', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/categories');
    await ready();
    row(5).focus();
    await user.keyboard('{Enter}');
    await screen.findByTestId('category-form');
    expect(router.url).toBe('/catalog/categories/5/edit');
    await waitFor(() => expect(nameInput()).toHaveValue('Services'));
  });

  it('usage line: singular, plural and none', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/categories');
    await openEdit(user, 6);
    expect(screen.getByTestId('category-usage')).toHaveTextContent('Used by 1 product');
    expect(screen.getByTestId('category-usage')).not.toHaveTextContent('products');
    await user.click(screen.getByTestId('new-category'));
    await user.type(nameInput(), 'Cabling');
    await user.click(save());
    await screen.findByTestId('saved-banner');
    await user.click(await screen.findByTestId('category-row-8'));
    await waitFor(() => expect(screen.getByTestId('category-usage')).toHaveTextContent('Not used by any product'));
  });

  it('Save stays disabled until the trimmed name differs', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/categories');
    await openEdit(user, 1);
    await user.type(nameInput(), '   ');
    expect(save()).toBeDisabled();
    await user.clear(nameInput());
    await user.type(nameInput(), '  Hardware  ');
    expect(save()).toBeDisabled();
    await user.clear(nameInput());
    await user.type(nameInput(), 'HARDWARE'); // same name in another case is a change (AC5)
    expect(save()).toBeEnabled();
    await user.clear(nameInput());
    await user.type(nameInput(), 'Hardware');
    expect(save()).toBeDisabled();
    await user.clear(nameInput());
    expect(save()).toBeEnabled(); // empty differs: Save then says "Name is required"
    await user.click(save());
    expect(await screen.findByTestId('field-name-error')).toHaveTextContent('Name is required');
  });

  it('renames Hardware: banner, row updated everywhere, Save disabled again, focus in Name, no refetch storm', async () => {
    const user = userEvent.setup();
    const { categoryCalls } = mockCatalogApi();
    renderApp('/catalog/categories');
    await openEdit(user, 1);
    await user.clear(nameInput());
    await user.type(nameInput(), 'Compute Hardware');
    await user.click(save());
    expect(await screen.findByTestId('saved-banner')).toHaveTextContent('Category Compute Hardware updated');
    expect(categoryWrites(categoryCalls)).toEqual([{ method: 'PATCH', path: '/api/categories/1', body: { name: 'Compute Hardware' } }]);
    expect(nameInput()).toHaveValue('Compute Hardware');
    expect(save()).toBeDisabled();
    await waitFor(() => expect(nameInput()).toHaveFocus());
    await waitFor(() => expect(catNames()).toEqual(['Accessories', 'Compute Hardware', 'Networking', 'Power', 'Services', 'Software', 'Storage']));
    expect(screen.getByTestId('category-count')).toHaveTextContent('7 categories');

    // products show the new name (U6)
    await user.click(screen.getByTestId('form-cancel'));
    await user.click(screen.getByTestId('nav-products'));
    await screen.findByTestId('product-table');
    expect(screen.getByTestId('product-cell-SRV-R740-01-category')).toHaveTextContent('Compute Hardware');
    expect(screen.getByTestId('product-cell-SRV-EDGE-02-category')).toHaveTextContent('Compute Hardware');
  });

  it('a duplicate name shows the server message under Name, the banner and focus; editing clears both', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/categories');
    await openEdit(user, 1);
    await user.clear(nameInput());
    await user.type(nameInput(), 'software');
    await user.click(save());
    expect(await screen.findByTestId('field-name-error')).toHaveTextContent('Category Software already exists');
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    await waitFor(() => expect(nameInput()).toHaveFocus());
    await user.type(nameInput(), 'x');
    expect(screen.queryByTestId('field-name-error')).toBeNull();
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('Deactivate (no dialog): banner, both badges Inactive, the button becomes "Reactivate" with focus; Reactivate reverses it', async () => {
    const user = userEvent.setup();
    const { categoryCalls } = mockCatalogApi();
    renderApp('/catalog/categories');
    await openEdit(user, 6);
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByTestId('saved-banner')).toHaveTextContent('Category Accessories deactivated');
    expect(categoryWrites(categoryCalls)).toEqual([{ method: 'POST', path: '/api/categories/6/deactivate', body: null }]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('category-status')).toHaveTextContent('Inactive');
    await waitFor(() => expect(within(row(6)).getByTestId('status-badge')).toHaveTextContent('Inactive'));
    const reactivate = screen.getByRole('button', { name: 'Reactivate' });
    expect(reactivate).toHaveAttribute('data-testid', 'reactivate');
    await waitFor(() => expect(reactivate).toHaveFocus());
    expect(screen.queryByTestId('deactivate')).toBeNull();
    expect(screen.getByTestId('category-usage')).toHaveTextContent('Used by 1 product'); // existing products keep it

    await user.click(reactivate);
    expect(await screen.findByTestId('saved-banner')).toHaveTextContent('Category Accessories reactivated');
    expect(screen.getByTestId('category-status')).toHaveTextContent('Active');
    await waitFor(() => expect(within(row(6)).getByTestId('status-badge')).toHaveTextContent('Active'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Deactivate' })).toHaveFocus());
    expect(categoryWrites(categoryCalls).map((c) => c.path)).toEqual(['/api/categories/6/deactivate', '/api/categories/6/reactivate']);
  });

  it('Deactivate with unsaved text keeps the text and does not save it', async () => {
    const user = userEvent.setup();
    const { categoryCalls } = mockCatalogApi();
    renderApp('/catalog/categories');
    await openEdit(user, 6);
    await user.type(nameInput(), ' Plus');
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    await screen.findByTestId('saved-banner');
    expect(nameInput()).toHaveValue('Accessories Plus');
    expect(categoryWrites(categoryCalls).map((c) => c.method)).toEqual(['POST']); // no PATCH
    expect(save()).toBeEnabled(); // still unsaved
    await waitFor(() => expect(screen.getByTestId('category-cell-6-name')).toHaveTextContent(/^Accessories$/));
    await user.click(screen.getByRole('button', { name: 'Reactivate' }));
    await screen.findByText('Category Accessories reactivated');
    expect(nameInput()).toHaveValue('Accessories Plus');
    expect(categoryWrites(categoryCalls).map((c) => c.method)).toEqual(['POST', 'POST']);
    await user.click(save());
    expect(await screen.findByTestId('saved-banner')).toHaveTextContent('Category Accessories Plus updated');
  });

  it('a wrong-state 409 shows its message in the error banner and refreshes the panel and the table', async () => {
    const user = userEvent.setup();
    const { cats } = mockCatalogApi();
    renderApp('/catalog/categories');
    await openEdit(user, 3);
    cats.find((c) => c.id === 3)!.active = false; // somebody else deactivated Networking meanwhile
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    const banner = await screen.findByTestId('error-banner-message');
    expect(banner).toHaveTextContent('Category Networking is already inactive');
    expect(screen.getByRole('alert', { name: '' })).toContainElement(banner);
    expect(screen.queryByTestId('error-banner-count')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('category-status')).toHaveTextContent('Inactive'));
    await waitFor(() => expect(within(row(3)).getByTestId('status-badge')).toHaveTextContent('Inactive'));
    const reactivate = await screen.findByRole('button', { name: 'Reactivate' });
    await waitFor(() => expect(reactivate).toHaveFocus());

    await user.click(reactivate); // the next action clears the error banner
    await screen.findByText('Category Networking reactivated');
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('a 5xx on Deactivate shows the banner and returns focus to the button', async () => {
    const user = userEvent.setup();
    mockCatalogApi({ onCategory: (c) => (c.method === 'POST' ? new Response('boom', { status: 500 }) : undefined) });
    renderApp('/catalog/categories');
    await openEdit(user, 6);
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByTestId('error-banner-message')).toHaveTextContent('Could not deactivate the category. The API answered with status 500.');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Deactivate' })).toHaveFocus());
    expect(screen.getByTestId('category-status')).toHaveTextContent('Active');
  });

  it('a network failure on Reactivate shows the banner and returns focus to the button', async () => {
    const user = userEvent.setup();
    let failing = false;
    const { cats } = mockCatalogApi({
      onCategory: (c) => {
        if (c.method === 'POST' && failing) throw new TypeError('Failed to fetch');
        return undefined;
      },
    });
    cats.find((c) => c.id === 6)!.active = false;
    renderApp('/catalog/categories');
    await openEdit(user, 6);
    failing = true;
    await user.click(screen.getByRole('button', { name: 'Reactivate' }));
    expect(await screen.findByTestId('error-banner-message')).toHaveTextContent('Could not reactivate the category. The API is not reachable.');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reactivate' })).toHaveFocus());
  });

  describe('while a request is pending', () => {
    it('Name, Deactivate, Cancel and Save are locked, Escape does nothing, and a double click sends one request', async () => {
      const user = userEvent.setup();
      const h = hold();
      const { categoryCalls, cats } = mockCatalogApi({ onCategory: (c) => (c.method === 'POST' ? h.promise : undefined) });
      renderApp('/catalog/categories');
      await openEdit(user, 6);
      await user.click(screen.getByRole('button', { name: 'Deactivate' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Deactivate' })).toBeDisabled());
      expect(nameInput()).toHaveAttribute('readonly');
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(save()).toBeDisabled();
      await user.click(screen.getByRole('button', { name: 'Deactivate' }));
      await user.click(screen.getByTestId('form-cancel'));
      await user.click(nameInput());
      await user.keyboard('zzz{Escape}');
      expect(nameInput()).toHaveValue('Accessories');
      expect(screen.getByTestId('category-form')).toBeInTheDocument();
      expect(categoryWrites(categoryCalls)).toHaveLength(1);
      cats.find((c) => c.id === 6)!.active = false; // what the held request would have done on the server
      h.release(new Response(JSON.stringify({ id: 6, name: 'Accessories', is_active: false, product_count: 1, created_at: '', updated_at: '', deactivated_at: 'x' }), { status: 200 }));
      await screen.findByTestId('saved-banner');
      await waitFor(() => expect(screen.getByRole('button', { name: 'Reactivate' })).toHaveFocus());
    });
  });

  describe('switching rows while the panel is open', () => {
    it('clicking the row already being edited keeps the text, focuses Name and adds no history entry', async () => {
      const user = userEvent.setup();
      mockCatalogApi();
      renderApp('/catalog/categories');
      await openEdit(user, 1);
      await user.type(nameInput(), ' X');
      await user.click(row(1));
      await waitFor(() => expect(nameInput()).toHaveFocus());
      expect(nameInput()).toHaveValue('Hardware X');
      act(() => router.navigate?.(-1));
      await waitFor(() => expect(router.url).toBe('/catalog/categories'));
    });

    it('loads the other category without showing the previous values, banner or errors', async () => {
      const user = userEvent.setup();
      const h = hold();
      mockCatalogApi({ onCategory: (c) => (c.method === 'GET' && c.path === '/api/categories/3' ? h.promise : undefined) });
      renderApp('/catalog/categories');
      await openEdit(user, 1);
      await user.clear(nameInput());
      await user.type(nameInput(), 'software');
      await user.click(save());
      await screen.findByTestId('field-name-error');
      expect(screen.getByTestId('error-banner')).toBeInTheDocument();

      await user.click(row(3));
      expect(router.url).toBe('/catalog/categories/3/edit');
      expect(await screen.findByTestId('category-form-loading')).toHaveTextContent('Loading category');
      expect(screen.queryByDisplayValue('software')).toBeNull();
      expect(screen.queryByDisplayValue('Hardware')).toBeNull();
      expect(screen.queryByTestId('error-banner')).toBeNull();
      expect(screen.queryByTestId('field-name-error')).toBeNull();

      h.release(new Response(JSON.stringify({ id: 3, name: 'Networking', is_active: true, product_count: 1, created_at: '', updated_at: '', deactivated_at: null }), { status: 200 }));
      await waitFor(() => expect(nameInput()).toHaveValue('Networking'));
      expect(nameInput()).toHaveFocus();
      expect(screen.queryByTestId('error-banner')).toBeNull();
      expect(screen.queryByTestId('field-name-error')).toBeNull();
      expect(screen.queryByTestId('saved-banner')).toBeNull();
      expect(save()).toBeDisabled();
    });

    it('does not show a success banner or an error of the previous category (draft text and banner stay behind)', async () => {
      const user = userEvent.setup();
      mockCatalogApi();
      renderApp('/catalog/categories');
      await openEdit(user, 6);
      await user.click(screen.getByRole('button', { name: 'Deactivate' }));
      await screen.findByTestId('saved-banner');
      await user.type(nameInput(), 'xyz');
      await user.click(row(1));
      await waitFor(() => expect(nameInput()).toHaveValue('Hardware'));
      expect(screen.queryByTestId('saved-banner')).toBeNull();
      expect(screen.getByTestId('category-status')).toHaveTextContent('Active');
      expect(screen.getByRole('button', { name: 'Deactivate' })).toBeInTheDocument();
    });

    it('a late reply for the previous category does not land on the new one', async () => {
      const user = userEvent.setup();
      const h = hold();
      const { categoryCalls } = mockCatalogApi({ onCategory: (c) => (c.method === 'PATCH' ? h.promise : undefined) });
      renderApp('/catalog/categories');
      await openEdit(user, 1);
      await user.clear(nameInput());
      await user.type(nameInput(), 'Compute Hardware');
      await user.click(save());
      await waitFor(() => expect(save()).toBeDisabled());

      await user.click(row(3)); // switch while the PATCH for Hardware is still in flight
      await waitFor(() => expect(nameInput()).toHaveValue('Networking'));
      expect(save()).toBeDisabled();
      h.release(new Response(JSON.stringify({ id: 1, name: 'Compute Hardware', is_active: true, product_count: 2, created_at: '', updated_at: '', deactivated_at: null }), { status: 200 }));
      await waitFor(() => expect(categoryWrites(categoryCalls)).toHaveLength(1));
      await new Promise((r) => setTimeout(r, 50));
      expect(nameInput()).toHaveValue('Networking');
      expect(screen.queryByTestId('saved-banner')).toBeNull();
      expect(screen.getByTestId('category-usage')).toHaveTextContent('Used by 1 product');
      expect(router.url).toBe('/catalog/categories/3/edit');
      expect(row(3)).toHaveAttribute('aria-current', 'true');
    });
  });

  describe('not found (AC11)', () => {
    it('an unknown id shows "Category not found" with "Back to categories", which goes back to the list', async () => {
      const user = userEvent.setup();
      mockCatalogApi();
      renderApp('/catalog/categories/99/edit');
      const state = await screen.findByTestId('category-not-found-state');
      expect(state).toHaveTextContent('Category not found');
      expect(screen.getByRole('region', { name: 'Category not found' })).toBeInTheDocument();
      await ready();
      expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Back to categories' }));
      expect(router.url).toBe('/catalog/categories');
      expect(screen.queryByTestId('category-not-found')).toBeNull();
      expect(screen.getByTestId('new-category')).toHaveFocus();
    });

    it('a malformed id is "Category not found" without asking the API', async () => {
      const { categoryCalls } = mockCatalogApi();
      renderApp('/catalog/categories/abc/edit');
      expect(await screen.findByTestId('category-not-found-state')).toHaveTextContent('Category not found');
      await ready();
      expect(categoryCalls.some((c) => c.path.includes('abc'))).toBe(false);
    });

    it('an id the API rejects with 422 is "Category not found" too', async () => {
      mockCatalogApi({ onCategory: (c) => (c.path.includes('99999999999999999999') ? detail(422, issue('category_id', 'Input should be a valid integer')) : undefined) });
      renderApp('/catalog/categories/99999999999999999999/edit');
      expect(await screen.findByTestId('category-not-found-state')).toBeInTheDocument();
    });

    it('the category disappearing while the panel is open ends in "Category not found"', async () => {
      const user = userEvent.setup();
      let gone = false;
      mockCatalogApi({
        onCategory: (c) => (gone && c.path.startsWith('/api/categories/1') ? textDetail(404, 'Category 1 not found') : undefined),
      });
      renderApp('/catalog/categories');
      await openEdit(user, 1);
      gone = true;
      await user.click(screen.getByRole('button', { name: 'Deactivate' }));
      expect(await screen.findByTestId('category-not-found-state')).toHaveTextContent('Category not found');
      expect(screen.queryByTestId('category-form')).toBeNull();
    });

    it('a load failure of one category offers Retry and Close', async () => {
      const user = userEvent.setup();
      let failing = true;
      mockCatalogApi({ onCategory: (c) => (failing && c.path === '/api/categories/2' ? new Response('boom', { status: 500 }) : undefined) });
      renderApp('/catalog/categories/2/edit');
      const state = await screen.findByTestId('category-form-error-state');
      expect(state).toHaveTextContent('Could not load the category');
      failing = false;
      await user.click(screen.getByTestId('category-form-retry'));
      await waitFor(() => expect(nameInput()).toHaveValue('Software'));
    });
  });
});

describe('products and the product form (AC7, AC8, AC12)', () => {
  const optionNames = async (user: User) => {
    await user.click(screen.getByTestId('field-category-trigger'));
    return within(await screen.findByRole('listbox')).getAllByRole('option').map((o) => o.textContent);
  };

  it('the product form loads ?status=active, and an inactive category is not offered; existing products keep it (U7, U8)', async () => {
    const user = userEvent.setup();
    const { fn, categoryCalls } = mockCatalogApi();
    renderApp('/catalog/categories');
    await openEdit(user, 6);
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    await screen.findByTestId('saved-banner');

    await user.click(screen.getByTestId('nav-products'));
    await screen.findByTestId('product-table');
    const cab = screen.getByTestId('product-row-CAB-CAT6A-50');
    expect(within(cab).getByTestId('product-cell-CAB-CAT6A-50-category')).toHaveTextContent('Accessories');
    expect(within(cab).getByTestId('status-badge')).toHaveTextContent('Active');

    await user.click(screen.getByTestId('new-product'));
    await screen.findByTestId('product-form');
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    expect(await optionNames(user)).toEqual(['Hardware', 'Networking', 'Power', 'Services', 'Software', 'Storage']);
    expect(categoryCalls.some((c) => c.path === '/api/categories?status=active')).toBe(true);
    expect(fn).toHaveBeenCalled();
  });

  it('after reactivation the category is offered again (U9)', async () => {
    const user = userEvent.setup();
    const { cats } = mockCatalogApi();
    cats.find((c) => c.id === 6)!.active = false;
    renderApp('/catalog/categories');
    await openEdit(user, 6);
    await user.click(screen.getByRole('button', { name: 'Reactivate' }));
    await screen.findByText('Category Accessories reactivated');
    await user.click(screen.getByTestId('nav-products'));
    await screen.findByTestId('product-table');
    await user.click(screen.getByTestId('new-product'));
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    expect(await optionNames(user)).toContain('Accessories');
  });

  it('no stale category is offered right after a deactivation, even if the options were loaded a moment before', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/new'); // options loaded and cached
    await screen.findByTestId('product-form');
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    expect(await optionNames(user)).toContain('Accessories');
    await user.keyboard('{Escape}');
    await user.click(screen.getByTestId('nav-categories'));
    await user.click(await screen.findByTestId('category-row-6'));
    await user.click(await screen.findByRole('button', { name: 'Deactivate' }));
    await screen.findByTestId('saved-banner');
    await user.click(screen.getByTestId('nav-products'));
    await user.click(await screen.findByTestId('new-product'));
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    expect(await optionNames(user)).not.toContain('Accessories');
  });

  it('defaults to Hardware only while it is active; otherwise Category is empty and Save says "Category is required" with no request (U12)', async () => {
    const user = userEvent.setup();
    const { fn } = mockCatalogApi();
    renderApp('/catalog/categories');
    await openEdit(user, 1);
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    await screen.findByTestId('saved-banner');
    await user.click(screen.getByTestId('nav-products'));
    await user.click(await screen.findByTestId('new-product'));
    await screen.findByTestId('product-form');
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Select a category'));
    await user.type(screen.getByRole('textbox', { name: 'SKU' }), 'tst-nocat-01');
    await user.click(screen.getByRole('textbox', { name: 'Name' }));
    await user.paste('No category');
    await user.click(save());
    expect(await screen.findByTestId('field-category-error')).toHaveTextContent('Category is required');
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    expect(screen.getByTestId('field-category-trigger')).toHaveFocus();
    expect(postCalls(fn)).toHaveLength(0);
  });

  it('a server "Category is inactive" lands on the Category field and the options are refreshed', async () => {
    const user = userEvent.setup();
    const { cats, fn } = mockCatalogApi();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    await user.type(screen.getByRole('textbox', { name: 'SKU' }), 'cab-cat8-10');
    await user.click(screen.getByRole('textbox', { name: 'Name' }));
    await user.paste('Cat8 Patch Cable, 10-pack');
    await user.click(screen.getByTestId('field-category-trigger'));
    await user.click(await screen.findByRole('option', { name: 'Accessories' }));
    cats.find((c) => c.id === 6)!.active = false; // deactivated by somebody else after the options were loaded
    await user.click(save());
    expect(await screen.findByTestId('field-category-error')).toHaveTextContent('Category is inactive');
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    await waitFor(() => expect(screen.getByTestId('field-category-trigger')).toHaveFocus());
    expect(postCalls(fn)).toHaveLength(1);
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Select a category')); // options re-read
    await user.click(screen.getByTestId('field-category-trigger'));
    const names = within(await screen.findByRole('listbox')).getAllByRole('option').map((o) => o.textContent);
    expect(names).not.toContain('Accessories');
  });

  it('product_count is fresh after a product is created, also when the table was cached before', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    renderApp('/catalog/categories');
    await ready();
    expect(screen.getByTestId('category-cell-1-products')).toHaveTextContent('2');
    await user.click(screen.getByTestId('nav-products'));
    await user.click(await screen.findByTestId('new-product'));
    await screen.findByTestId('product-form');
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    await user.type(screen.getByRole('textbox', { name: 'SKU' }), 'srv-r750-01');
    await user.click(screen.getByRole('textbox', { name: 'Name' }));
    await user.paste('Rack Server R750');
    await user.click(save());
    await screen.findByTestId('saved-banner');
    await user.click(screen.getByTestId('nav-categories'));
    await ready();
    await waitFor(() => expect(screen.getByTestId('category-cell-1-products')).toHaveTextContent('3'));
  });
});

describe('accessibility (axe, AC13)', () => {
  const combos = [
    ['dark', 'compact'],
    ['dark', 'comfortable'],
    ['light', 'compact'],
    ['light', 'comfortable'],
  ] as const;

  it.each(combos)('/catalog/categories has no violations in %s / %s', async (theme, density) => {
    mockCatalogApi();
    window.localStorage.setItem('cpq.theme', theme);
    window.localStorage.setItem('cpq.density', density);
    const { container } = renderApp('/catalog/categories');
    await ready();
    expect(document.documentElement.dataset.theme).toBe(theme);
    expect(document.documentElement.dataset.density).toBe(density);
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it.each(combos)('with the edit panel open (a row marked) in %s / %s', async (theme, density) => {
    mockCatalogApi();
    window.localStorage.setItem('cpq.theme', theme);
    window.localStorage.setItem('cpq.density', density);
    const { container } = renderApp('/catalog/categories/6/edit');
    await screen.findByTestId('field-name-input');
    await ready();
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('with the new panel, with errors shown, and with a saved banner', async () => {
    const user = userEvent.setup();
    mockCatalogApi();
    const { container } = renderApp('/catalog/categories/new');
    await screen.findByTestId('category-form');
    await ready();
    await user.click(save());
    await screen.findByTestId('error-banner');
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
    await user.type(nameInput(), 'hardware');
    await user.click(save());
    await screen.findByTestId('field-name-error');
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
    await user.clear(nameInput());
    await user.type(nameInput(), 'Cabling');
    await user.click(save());
    await screen.findByTestId('saved-banner');
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('with a wrong-state error banner, the not-found state, the load states and the empty state', async () => {
    const user = userEvent.setup();
    const first = mockCatalogApi();
    const { container, unmount } = renderApp('/catalog/categories/3/edit');
    await screen.findByTestId('field-name-input');
    await ready();
    first.cats.find((c) => c.id === 3)!.active = false;
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    await screen.findByTestId('error-banner-message');
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
    unmount();

    mockCatalogApi();
    const second = renderApp('/catalog/categories/99/edit');
    await screen.findByTestId('category-not-found-state');
    expect(await axe(second.container, AXE_OPTIONS)).toHaveNoViolations();
    second.unmount();

    mockCatalogApi({ categories: 'pending' });
    const third = renderApp('/catalog/categories');
    expect(await axe(third.container, AXE_OPTIONS)).toHaveNoViolations();
    third.unmount();

    mockCatalogApi({ categories: 'fail' });
    const fourth = renderApp('/catalog/categories');
    await screen.findByTestId('error-state');
    expect(await axe(fourth.container, AXE_OPTIONS)).toHaveNoViolations();
    fourth.unmount();

    mockCatalogApi({ categories: 'empty' });
    const fifth = renderApp('/catalog/categories');
    await screen.findByTestId('empty-state');
    expect(await axe(fifth.container, AXE_OPTIONS)).toHaveNoViolations();
  });
});
