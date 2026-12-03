import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detail, issue, mockCatalogApi, postCalls, CATEGORY_ITEMS } from './catalogApi';
import { renderApp, requestedUrls, router } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

const AXE_OPTIONS = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  rules: { 'color-contrast': { enabled: false } },
};

const SKU_MESSAGE = 'SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups';
const skuInput = () => screen.getByRole('textbox', { name: 'SKU' }) as HTMLInputElement;
const nameInput = () => screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement;
const save = () => screen.getByRole('button', { name: 'Save' });
const skus = () => screen.getAllByTestId(/^product-row-/).map((r) => within(r).getAllByRole('rowheader')[0]?.textContent);
const bodyOf = (fn: ReturnType<typeof vi.fn>, i = 0) => JSON.parse(String((postCalls(fn)[i]?.[1] as RequestInit).body)) as unknown;

async function ready() {
  await screen.findByTestId('product-table');
}

async function openForm(user: ReturnType<typeof userEvent.setup>) {
  await ready();
  await user.click(screen.getByTestId('new-product'));
  await screen.findByTestId('product-form');
  await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
}

describe('opening the panel (AC8, U1, U12)', () => {
  it('"+ New product" opens /catalog/new with the defaults, focus in SKU, and the table is not remounted or refetched', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await ready();
    const table = screen.getByTestId('product-table');
    expect(screen.queryByTestId('product-form')).toBeNull();
    const productCalls = () => fn.mock.calls.filter((c) => String(c[0]).startsWith('/api/products')).length;
    const before = productCalls();

    await user.click(screen.getByRole('button', { name: '+ New product' }));
    const panel = await screen.findByRole('region', { name: 'New product' });
    expect(router.url).toBe('/catalog/new');
    expect(within(panel).getByRole('heading', { level: 2, name: 'New product' })).toBeInTheDocument();
    expect(skuInput()).toHaveFocus();
    expect(nameInput()).toHaveValue('');
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    expect(screen.getByRole('switch', { name: 'Active' })).toBeChecked();
    expect(screen.getByTestId('product-table')).toBe(table); // same DOM node: no remount
    expect(productCalls()).toBe(before); // no refetch

    await user.click(screen.getByTestId('form-cancel'));
    expect(screen.getByTestId('product-table')).toBe(table);
    expect(productCalls()).toBe(before);
  });

  it('opens straight from the URL, and Escape closes it and returns focus to "+ New product"', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    await ready();
    expect(skuInput()).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('product-form')).toBeNull();
    expect(router.url).toBe('/catalog');
    expect(screen.getByTestId('new-product')).toHaveFocus();
  });

  it('Cancel from a direct URL closes the panel without creating anything and returns focus', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    await user.type(skuInput(), 'tst-cancel-01');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('product-form')).toBeNull();
    expect(router.url).toBe('/catalog');
    expect(screen.getByTestId('new-product')).toHaveFocus();
    expect(postCalls(fn)).toHaveLength(0);
  });

  it('Cancel is not blocked by the blur error of the field that had focus', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'srv r740');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('product-form')).toBeNull();
    expect(router.url).toBe('/catalog');
  });

  it('keeps the 003 URL state (q, sort, order, status) when opening and closing, and search still works on /catalog/new', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog?q=server&sort=name&order=desc&status=active');
    await ready();
    await user.click(screen.getByTestId('new-product'));
    await screen.findByTestId('product-form');
    expect(router.url).toBe('/catalog/new?q=server&sort=name&order=desc&status=active');

    // 003's debounce + setSearchParams keep working while the panel is open, and keep the pathname.
    const box = screen.getByTestId('search-input');
    await user.clear(box);
    await user.type(box, 'lic');
    await waitFor(() => expect(router.url).toBe('/catalog/new?q=lic&sort=name&order=desc&status=active'));
    await waitFor(() => expect(skus()).toEqual(['LIC-VPN-100', 'SW-ERP-ENT']));
    await user.click(screen.getByTestId('status-all'));
    await waitFor(() => expect(router.url).toBe('/catalog/new?q=lic&sort=name&order=desc'));

    await user.click(screen.getByTestId('form-cancel'));
    expect(router.url).toBe('/catalog?q=lic&sort=name&order=desc');
    expect(screen.getByTestId('search-input')).toHaveValue('lic');
  });

  it('shows the Category options in API order (AC5, U2) and Escape in the popover closes only the popover', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.click(screen.getByTestId('field-category-trigger'));
    const options = within(await screen.findByRole('listbox')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(CATEGORY_ITEMS.map((c) => c.name));
    expect(options.map((o) => o.textContent)).toEqual(['Accessories', 'Hardware', 'Networking', 'Power', 'Services', 'Software', 'Storage']);
    expect(screen.getByTestId('category-option-1')).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(screen.getByTestId('product-form')).toBeInTheDocument();
    expect(router.url).toBe('/catalog/new');

    await user.keyboard('{Escape}'); // second Escape, popover already closed: now the panel closes
    expect(screen.queryByTestId('product-form')).toBeNull();
  });

  it('empty catalog: the empty state has a primary "+ New product" that opens the same form and Cancel returns focus to the toolbar button (AC11)', async () => {
    mockCatalogApi({ rows: [] });
    const user = userEvent.setup();
    renderApp();
    const empty = await screen.findByTestId('empty-state');
    await user.click(within(empty).getByTestId('empty-new-product'));
    expect(await screen.findByTestId('product-form')).toBeInTheDocument();
    expect(router.url).toBe('/catalog/new');
    expect(screen.getByTestId('empty-state')).toBeInTheDocument(); // the table state stays put behind the panel
    await user.click(screen.getByTestId('form-cancel'));
    expect(screen.getByTestId('new-product')).toHaveFocus();
  });

  it('the "no matches" state keeps Clear search and has no create button', async () => {
    mockCatalogApi();
    renderApp('/catalog?q=xyz');
    const empty = await screen.findByTestId('empty-state');
    expect(within(empty).getByTestId('clear-search')).toBeInTheDocument();
    expect(within(empty).queryByTestId('empty-new-product')).toBeNull();
  });
});

describe('SKU upper-casing (AC12, U3, U6)', () => {
  it('upper-cases while typing and keeps the caret where it was, also mid-string', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    await user.type(skuInput(), 'srv-r750-01');
    expect(skuInput()).toHaveValue('SRV-R750-01');
    expect(skuInput().selectionStart).toBe(11);

    await user.type(skuInput(), 'x', { initialSelectionStart: 3, initialSelectionEnd: 3 });
    expect(skuInput()).toHaveValue('SRVX-R750-01');
    expect(skuInput().selectionStart).toBe(4);
    expect(skuInput().selectionEnd).toBe(4);

    await user.keyboard('{Backspace}');
    expect(skuInput()).toHaveValue('SRV-R750-01');
    expect(skuInput().selectionStart).toBe(3);
    await user.tab();
    expect(screen.queryByTestId('field-sku-error')).toBeNull();
  });

  it('upper-cases pasted text with the caret after the pasted text', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    await user.type(skuInput(), 'ab-1');
    skuInput().setSelectionRange(2, 2);
    await user.paste('cd');
    expect(skuInput()).toHaveValue('ABCD-1');
    expect(skuInput().selectionStart).toBe(4);
  });

  it('keeps non-letters (space, underscore, hyphens) and reports the format error on blur', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    for (const [typed, shown] of [
      ['ab--1', 'AB--1'],
      ['-abc', '-ABC'],
      ['srv r740', 'SRV R740'],
      ['a_b', 'A_B'],
    ] as const) {
      await user.clear(skuInput());
      await user.type(skuInput(), typed);
      expect(skuInput()).toHaveValue(shown);
      await user.tab();
      expect(await screen.findByTestId('field-sku-error')).toHaveTextContent(SKU_MESSAGE);
      await user.click(skuInput());
    }
    await user.clear(skuInput());
    await user.paste('abc-');
    expect(skuInput()).toHaveValue('ABC-');
    await user.tab();
    expect(await screen.findByTestId('field-sku-error')).toHaveTextContent(SKU_MESSAGE);
  });

  it('keeps a letter whose upper case is longer (ß) as typed, with the caret intact', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    await user.type(skuInput(), 'abc');
    await user.type(skuInput(), 'ßd', { initialSelectionStart: 1, initialSelectionEnd: 1 });
    expect(skuInput()).toHaveValue('AßdBC'.replace('d', 'D'));
    expect(skuInput().selectionStart).toBe(3);
    await user.tab();
    expect(await screen.findByTestId('field-sku-error')).toHaveTextContent(SKU_MESSAGE);
  });

  it('does not touch the text during IME composition and converts it when the composition ends', async () => {
    mockCatalogApi();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    const input = skuInput();
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'ab' } });
    expect(input).toHaveValue('ab');
    fireEvent.compositionEnd(input);
    expect(input).toHaveValue('AB');
  });

  it('keeps the caret in place when an IME composition ends in the middle of the SKU', async () => {
    mockCatalogApi();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    const input = skuInput();
    fireEvent.change(input, { target: { value: 'SRV-R750' } });

    // Native events outside act(): act() flushes React at a different moment and would hide the bug.
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const previous = env.IS_REACT_ACT_ENVIRONMENT;
    env.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'SRVx-R750');
      input.setSelectionRange(4, 4);
      input.dispatchEvent(new InputEvent('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
      input.setSelectionRange(4, 4);
      input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    } finally {
      env.IS_REACT_ACT_ENVIRONMENT = previous;
    }
    expect(input).toHaveValue('SRVX-R750');
    expect(input.selectionStart).toBe(4);
  });
});

describe('client validation (AC4, AC8, U4, U5, U8)', () => {
  it('Save with a bad SKU and an empty name: no request, "2 fields need fixing", both messages, focus on SKU', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'srv r740');
    await user.click(save());

    expect(postCalls(fn)).toHaveLength(0);
    const banner = screen.getByRole('alert', { name: '' });
    expect(banner).toHaveTextContent('2 fields need fixing');
    expect(screen.getByTestId('field-sku-error')).toHaveTextContent(SKU_MESSAGE);
    expect(screen.getByTestId('field-name-error')).toHaveTextContent('Name is required');
    expect(skuInput()).toHaveFocus();
    expect(skuInput()).toHaveAttribute('aria-invalid', 'true');
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true');
    expect(skuInput()).toBeRequired();
    // hint and error both describe the input
    const described = (skuInput().getAttribute('aria-describedby') ?? '').split(' ');
    expect(described).toContain(screen.getByTestId('field-sku-hint').id);
    expect(described).toContain(screen.getByTestId('field-sku-error').id);
  });

  it('focuses the first invalid field in form order (Name when only the name is bad) and says "1 field needs fixing"', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'abc');
    await user.click(save());
    expect(postCalls(fn)).toHaveLength(0);
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    expect(nameInput()).toHaveFocus();
  });

  it('shows an error only after the field loses focus, and clears it when the field is edited', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'ab');
    expect(screen.queryByTestId('field-sku-error')).toBeNull();
    await user.tab();
    expect(await screen.findByTestId('field-sku-error')).toHaveTextContent(SKU_MESSAGE);
    expect(screen.queryByTestId('error-banner')).toBeNull(); // the banner belongs to Save
    await user.type(skuInput(), 'c');
    expect(screen.queryByTestId('field-sku-error')).toBeNull();
  });

  it('validates the name trimmed, counted in code points', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.click(nameInput());
    await user.paste('   ');
    await user.tab();
    expect(await screen.findByTestId('field-name-error')).toHaveTextContent('Name is required');

    await user.clear(nameInput());
    await user.paste(`${'ABCDEFGHIJ'.repeat(12)}K`);
    await user.tab();
    expect(await screen.findByTestId('field-name-error')).toHaveTextContent('At most 120 characters');

    await user.click(nameInput());
    await user.clear(nameInput());
    await user.paste(`  ${'ABCDEFGHIJ'.repeat(12)}  `); // 120 once trimmed
    await user.tab();
    expect(screen.queryByTestId('field-name-error')).toBeNull();

    await user.click(nameInput());
    await user.clear(nameInput());
    await user.paste('😀'.repeat(120)); // 240 UTF-16 units, 120 code points: accepted like the server does
    await user.tab();
    expect(screen.queryByTestId('field-name-error')).toBeNull();
    await user.click(nameInput());
    await user.paste('😀');
    await user.tab();
    expect(await screen.findByTestId('field-name-error')).toHaveTextContent('At most 120 characters');
  });

  it('defers blur errors while the pointer is down on a control, so the click is not lost to a layout shift', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'bad sku');
    const toggle = screen.getByRole('switch', { name: 'Active' });
    await user.pointer({ keys: '[MouseLeft>]', target: screen.getByTestId('field-active-label') });
    expect(screen.queryByTestId('field-sku-error')).toBeNull(); // nothing moved yet
    await user.pointer({ keys: '[/MouseLeft]' });
    expect(toggle).not.toBeChecked(); // the click went through
    expect(await screen.findByTestId('field-sku-error')).toHaveTextContent(SKU_MESSAGE);
  });
});

describe('creating a product (AC1, AC6, AC10, U9, U11)', () => {
  async function fillValid(user: ReturnType<typeof userEvent.setup>) {
    await user.type(skuInput(), 'srv-r750-01');
    await user.click(nameInput());
    await user.paste('Rack Server R750, 2x Xeon Gold, 256 GB');
  }

  it('sends the upper-cased SKU, then shows the banner, resets the form, refocuses SKU and refreshes table, count and stepper', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await fillValid(user);
    await user.click(save());

    const banner = await screen.findByRole('status', { name: '' });
    expect(banner).toHaveTextContent('Product SRV-R750-01 created');
    expect(within(banner).getByTestId('saved-banner')).toBeInTheDocument();
    expect(bodyOf(fn)).toEqual({
      sku: 'SRV-R750-01',
      name: 'Rack Server R750, 2x Xeon Gold, 256 GB',
      category_id: 1,
      is_active: true,
    });
    expect(skuInput()).toHaveValue('');
    expect(nameInput()).toHaveValue('');
    expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware');
    expect(screen.getByRole('switch', { name: 'Active' })).toBeChecked();
    await waitFor(() => expect(skuInput()).toHaveFocus());
    expect(screen.queryByTestId('field-sku-error')).toBeNull();
    expect(screen.queryByTestId('field-name-error')).toBeNull();
    expect(screen.queryByTestId('error-banner')).toBeNull();
    expect(router.url).toBe('/catalog/new');

    await waitFor(() => expect(screen.getByTestId('product-count')).toHaveTextContent('11 products'));
    expect(skus().slice(3, 7)).toEqual(['SRV-EDGE-02', 'SRV-R740-01', 'SRV-R750-01', 'STO-NAS-24T']);
    expect(within(screen.getByTestId('product-row-SRV-R750-01')).getByTestId('status-badge')).toHaveTextContent('Active');
    await waitFor(() => expect(screen.getByTestId('step-catalog-sub')).toHaveTextContent('11 products'));
  });

  it('the success banner goes away when the next entry starts', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await fillValid(user);
    await user.click(save());
    await screen.findByTestId('saved-banner');
    await user.type(skuInput(), 'a');
    expect(screen.queryByTestId('saved-banner')).toBeNull();
  });

  it('the success banner goes away when the next save fails', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await fillValid(user);
    await user.click(save());
    await screen.findByTestId('saved-banner');
    await user.click(save()); // empty form: client validation fails
    expect(screen.queryByTestId('saved-banner')).toBeNull();
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('2 fields need fixing');
  });

  it('pressing Enter in the name field after a save does not raise "required" on the reset form', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'abc');
    await user.type(nameInput(), 'Thing{Enter}');
    await screen.findByTestId('saved-banner');
    await waitFor(() => expect(skuInput()).toHaveFocus());
    expect(screen.queryByTestId('field-name-error')).toBeNull();
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('trims the name in the request and sends the chosen category', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'net-rtr-01');
    await user.click(nameInput());
    await user.paste('  Edge Router  ');
    await user.click(screen.getByTestId('field-category-trigger'));
    await user.click(await screen.findByRole('option', { name: 'Networking' }));
    await user.click(save());
    await screen.findByTestId('saved-banner');
    expect(bodyOf(fn)).toEqual({ sku: 'NET-RTR-01', name: 'Edge Router', category_id: 3, is_active: true });
  });

  it('Active off creates an inactive product with the "Inactive" badge (AC6)', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'srv-old-01');
    await user.click(nameInput());
    await user.paste('Legacy Tower Server');
    await user.click(screen.getByRole('switch', { name: 'Active' }));
    await user.click(save());
    expect(await screen.findByTestId('saved-banner')).toHaveTextContent('Product SRV-OLD-01 created');
    expect(bodyOf(fn)).toMatchObject({ sku: 'SRV-OLD-01', is_active: false });
    await waitFor(() => expect(screen.getByTestId('product-count')).toHaveTextContent('11 products'));
    expect(within(screen.getByTestId('product-row-SRV-OLD-01')).getByTestId('status-badge')).toHaveTextContent('Inactive');
  });

  it('Save is disabled while the request is pending and a double submit sends one request (button and Enter)', async () => {
    let release: (r: Response) => void = () => {};
    const { fn } = mockCatalogApi({
      onPost: () => new Promise<Response>((resolve) => (release = resolve)),
    });
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await fillValid(user);
    await user.click(save());
    await waitFor(() => expect(save()).toBeDisabled());
    await user.click(save());
    await user.click(nameInput());
    await user.keyboard('{Enter}{Enter}');
    expect(postCalls(fn)).toHaveLength(1);

    release(
      new Response(JSON.stringify({ id: 11, sku: 'SRV-R750-01', name: 'x', category: { id: 1, name: 'Hardware' }, is_active: true, created_at: '', updated_at: '', deactivated_at: null }), {
        status: 201,
      }),
    );
    await screen.findByTestId('saved-banner');
    expect(save()).toBeEnabled();
    expect(postCalls(fn)).toHaveLength(1);
  });
});

describe('server errors (AC9, U7)', () => {
  async function submitDuplicate(user: ReturnType<typeof userEvent.setup>) {
    await user.type(skuInput(), 'srv-r740-01');
    await user.click(nameInput());
    await user.paste('Duplicate');
    await user.click(save());
  }

  it('409 shows the message under SKU, "1 field needs fixing", focus on SKU, values kept, table unchanged', async () => {
    const { fn } = mockCatalogApi({ onPost: () => detail(409, issue('sku', 'SKU SRV-R740-01 already exists', 'duplicate')) });
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await submitDuplicate(user);
    expect(await screen.findByTestId('field-sku-error')).toHaveTextContent('SKU SRV-R740-01 already exists');
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    await waitFor(() => expect(skuInput()).toHaveFocus());
    expect(skuInput()).toHaveValue('SRV-R740-01');
    expect(nameInput()).toHaveValue('Duplicate');
    expect(screen.getByTestId('product-count')).toHaveTextContent('10 products');
    expect(postCalls(fn)).toHaveLength(1);

    // the server error clears when the field is edited, and the banner follows
    await user.type(skuInput(), '2');
    expect(screen.queryByTestId('field-sku-error')).toBeNull();
    expect(screen.queryByTestId('error-banner')).toBeNull();
  });

  it('a blur without editing keeps the server error', async () => {
    mockCatalogApi({ onPost: () => detail(409, issue('sku', 'SKU SRV-R740-01 already exists', 'duplicate')) });
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await submitDuplicate(user);
    await screen.findByTestId('field-sku-error');
    await user.tab();
    expect(screen.getByTestId('field-sku-error')).toHaveTextContent('SKU SRV-R740-01 already exists');
  });

  it('maps several 422 items (with an extra `input` key) to their fields and focuses the first in form order', async () => {
    mockCatalogApi({
      onPost: () =>
        new Response(
          JSON.stringify({
            detail: [
              { loc: ['body', 'category_id'], msg: 'Unknown category', type: 'value_error', input: 99 },
              { loc: ['body', 'name'], msg: 'At most 120 characters', type: 'value_error', input: 'x' },
            ],
          }),
          { status: 422 },
        ),
    });
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'abc');
    await user.click(nameInput());
    await user.paste('Thing');
    await user.click(save());
    expect(await screen.findByTestId('field-category-error')).toHaveTextContent('Unknown category');
    expect(screen.getByTestId('field-name-error')).toHaveTextContent('At most 120 characters');
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('2 fields need fixing');
    await waitFor(() => expect(nameInput()).toHaveFocus()); // Name comes before Category in the form
    const described = (screen.getByTestId('field-category-trigger').getAttribute('aria-describedby') ?? '').split(' ');
    expect(described).toContain(screen.getByTestId('field-category-error').id);
  });

  it('an error for a field the form does not have goes to the banner and keeps the typed values', async () => {
    mockCatalogApi({ onPost: () => detail(422, issue('list_price', 'Extra inputs are not permitted', 'extra_forbidden')) });
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'abc');
    await user.click(nameInput());
    await user.paste('Thing');
    await user.click(save());
    expect(await screen.findByTestId('error-banner-message')).toHaveTextContent('list_price: Extra inputs are not permitted');
    expect(screen.queryByTestId('error-banner-count')).toBeNull();
    expect(skuInput()).toHaveValue('ABC');
    expect(nameInput()).toHaveValue('Thing');
  });

  it('a 5xx shows the banner, keeps the values and re-enables Save', async () => {
    mockCatalogApi({ onPost: () => new Response('boom', { status: 500 }) });
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'abc');
    await user.click(nameInput());
    await user.paste('Thing');
    await user.click(save());
    expect(await screen.findByTestId('error-banner-message')).toHaveTextContent('Could not create the product. The API answered with status 500.');
    expect(screen.getByRole('alert', { name: '' })).toBeInTheDocument();
    expect(skuInput()).toHaveValue('ABC');
    expect(nameInput()).toHaveValue('Thing');
    expect(save()).toBeEnabled();
    expect(screen.queryByTestId('field-sku-error')).toBeNull();
    expect(screen.queryByTestId('saved-banner')).toBeNull();
  });

  it('a network failure shows the banner and keeps the values', async () => {
    mockCatalogApi({
      onPost: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'abc');
    await user.click(nameInput());
    await user.paste('Thing');
    await user.click(save());
    expect(await screen.findByTestId('error-banner-message')).toHaveTextContent('Could not create the product. The API is not reachable.');
    expect(skuInput()).toHaveValue('ABC');
    expect(nameInput()).toHaveValue('Thing');
    expect(save()).toBeEnabled();
  });
});

describe('categories (AC5)', () => {
  it('loads only active categories and starts empty with the placeholder when Hardware is not among them (slice 007, AC12)', async () => {
    const { fn } = mockCatalogApi({ categories: 'no-hardware' });
    const user = userEvent.setup();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    await waitFor(() => expect(requestedUrls(fn)).toContain('/api/categories?status=active'));
    await waitFor(() => expect(screen.queryByTestId('category-loading')).toBeNull());
    expect(screen.getByTestId('field-category-value')).toHaveTextContent('Select a category');
    await user.type(skuInput(), 'abc');
    await user.click(nameInput());
    await user.paste('Thing');
    await user.click(save());
    expect(await screen.findByTestId('field-category-error')).toHaveTextContent('Category is required');
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    expect(screen.getByTestId('field-category-trigger')).toHaveFocus();
    expect(postCalls(fn)).toHaveLength(0);
  });

  it('shows a loading state while categories load', async () => {
    mockCatalogApi({ categories: 'pending' });
    renderApp('/catalog/new');
    expect(await screen.findByTestId('category-loading')).toHaveTextContent('Loading categories…');
    expect(screen.getByTestId('field-category-value')).toHaveTextContent('Loading categories…');
  });

  it('a failed load offers Retry, and Retry fills the select with the default', async () => {
    mockCatalogApi({ categoryFailures: 1 });
    const user = userEvent.setup();
    renderApp('/catalog/new');
    const failure = await screen.findByTestId('category-load-error');
    expect(failure).toHaveTextContent('Could not load categories.');
    expect(screen.getByTestId('field-category-value')).toHaveTextContent('Unavailable');
    await user.click(within(failure).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    expect(screen.queryByTestId('category-load-error')).toBeNull();
  });

  it('an empty list explains itself and Save reports the missing category instead of failing silently', async () => {
    const { fn } = mockCatalogApi({ categories: 'empty' });
    const user = userEvent.setup();
    renderApp('/catalog/new');
    expect(await screen.findByTestId('category-empty')).toHaveTextContent('There are no categories yet');
    await user.type(skuInput(), 'abc');
    await user.click(nameInput());
    await user.paste('Thing');
    await user.click(save());
    expect(await screen.findByTestId('field-category-error')).toHaveTextContent('Category is required');
    expect(screen.getByTestId('field-category-trigger')).toHaveFocus();
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    expect(postCalls(fn)).toHaveLength(0);
  });
});

describe('accessibility (axe) with the panel open', () => {
  it.each(['dark', 'light'] as const)('form open has no violations in %s', async (theme) => {
    mockCatalogApi();
    window.localStorage.setItem('cpq.theme', theme);
    const user = userEvent.setup();
    const { container } = renderApp();
    await openForm(user);
    expect(document.documentElement.dataset.theme).toBe(theme);
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it.each(['dark', 'light'] as const)('form with errors, banner and a saved banner has no violations in %s', async (theme) => {
    mockCatalogApi();
    window.localStorage.setItem('cpq.theme', theme);
    const user = userEvent.setup();
    const { container } = renderApp();
    await openForm(user);
    await user.type(skuInput(), 'srv r740');
    await user.click(save());
    await screen.findByTestId('error-banner');
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();

    await user.clear(skuInput());
    await user.type(skuInput(), 'abc');
    await user.type(nameInput(), 'Thing');
    await user.click(save());
    await screen.findByTestId('saved-banner');
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('empty state with the CTA and the category failure state have no violations', async () => {
    mockCatalogApi({ rows: [], categories: 'fail' });
    const { container } = renderApp('/catalog/new');
    await screen.findByTestId('category-load-error');
    await screen.findByTestId('empty-state');
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });
});

describe('review fixes', () => {
  const created = (sku = 'ABC') =>
    new Response(JSON.stringify({ id: 11, sku, name: 'x', category: { id: 1, name: 'Hardware' }, is_active: true, created_at: '', updated_at: '', deactivated_at: null }), { status: 201 });

  it('a search commit pending when the panel opens does not close it, and is still committed', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await ready();
    await user.type(screen.getByTestId('search-input'), 'lic');
    await user.click(screen.getByTestId('new-product')); // within the 250 ms debounce
    await waitFor(() => expect(router.url).toBe('/catalog/new?q=lic'));
    await new Promise((r) => setTimeout(r, 400));
    expect(router.url).toBe('/catalog/new?q=lic');
    expect(screen.getByTestId('product-form')).toBeInTheDocument();
  });

  it('a search commit pending when the panel closes does not reopen it, and is still committed', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    await ready();
    await user.type(screen.getByTestId('search-input'), 'lic');
    await user.click(screen.getByTestId('form-cancel'));
    await waitFor(() => expect(router.url).toBe('/catalog?q=lic'));
    await new Promise((r) => setTimeout(r, 400));
    expect(router.url).toBe('/catalog?q=lic');
    expect(screen.queryByTestId('product-form')).toBeNull();
  });

  it('keeps the caret when the converted text equals the current value (select R, type r; paste over a selection)', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    await user.type(skuInput(), 'srv-r750');
    await user.type(skuInput(), 'r', { initialSelectionStart: 1, initialSelectionEnd: 2 });
    expect(skuInput()).toHaveValue('SRV-R750');
    await waitFor(() => expect(skuInput().selectionStart).toBe(2));
    skuInput().setSelectionRange(1, 2);
    await user.paste('r');
    expect(skuInput()).toHaveValue('SRV-R750');
    await waitFor(() => expect(skuInput().selectionStart).toBe(2));
  });

  describe('while a save is pending', () => {
    async function pend(user: ReturnType<typeof userEvent.setup>) {
      let release: (r: Response) => void = () => {};
      let fail: (e: Error) => void = () => {};
      const api = mockCatalogApi({
        onPost: () => new Promise<Response>((resolve, reject) => ((release = resolve), (fail = reject))),
      });
      renderApp();
      await openForm(user);
      await user.type(skuInput(), 'abc');
      await user.click(nameInput());
      await user.paste('Thing');
      await user.click(save());
      await waitFor(() => expect(save()).toBeDisabled());
      return { ...api, release: (r: Response) => release(r), fail: (e: Error) => fail(e) };
    }

    it('fields are read-only (keeping focus), Cancel is disabled and Cancel/Escape do nothing', async () => {
      const user = userEvent.setup();
      const { fn, release } = await pend(user);
      expect(skuInput()).toHaveAttribute('readonly');
      expect(nameInput()).toHaveAttribute('readonly');
      expect(screen.getByRole('switch', { name: 'Active' })).toHaveAttribute('aria-readonly', 'true');
      await user.click(nameInput());
      await user.keyboard('zzz');
      expect(nameInput()).toHaveValue('Thing');
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      await user.click(screen.getByTestId('form-cancel'));
      await user.keyboard('{Escape}');
      expect(screen.getByTestId('product-form')).toBeInTheDocument();
      expect(router.url).toBe('/catalog/new');
      release(created());
      await screen.findByTestId('saved-banner');
      expect(postCalls(fn)).toHaveLength(1);
    });

    it('a late 409 lands on the text that was sent, and typed text cannot be wiped by the reset', async () => {
      const user = userEvent.setup();
      const { release } = await pend(user);
      await user.type(skuInput(), 'x');
      expect(skuInput()).toHaveValue('ABC');
      release(detail(409, issue('sku', 'SKU ABC already exists', 'duplicate')));
      expect(await screen.findByTestId('field-sku-error')).toHaveTextContent('SKU ABC already exists');
      expect(skuInput()).toHaveValue('ABC');
      await waitFor(() => expect(skuInput()).toHaveFocus());
    });

    it('success resets the form with the pending text untouched until then', async () => {
      const user = userEvent.setup();
      const { release } = await pend(user);
      release(created());
      await screen.findByTestId('saved-banner');
      expect(skuInput()).toHaveValue('');
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    });
  });

  it.each([
    ['a 5xx', () => new Response('boom', { status: 500 })],
    [
      'a network failure',
      () => {
        throw new TypeError('Failed to fetch');
      },
    ],
  ])('after %s focus returns to Save instead of <body>', async (_label, onPost) => {
    mockCatalogApi({ onPost });
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'abc');
    await user.click(nameInput());
    await user.paste('Thing');
    await user.click(save());
    await screen.findByTestId('error-banner-message');
    await waitFor(() => expect(save()).toHaveFocus());
  });

  it('after a 5xx focus returns to the field that had it (Enter from Name)', async () => {
    mockCatalogApi({ onPost: () => new Response('boom', { status: 500 }) });
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'abc');
    await user.type(nameInput(), 'Thing{Enter}');
    await screen.findByTestId('error-banner-message');
    await waitFor(() => expect(nameInput()).toHaveFocus());
  });

  it('offline still reaches the "not reachable" banner (networkMode always)', async () => {
    const { onlineManager } = await import('@tanstack/react-query');
    mockCatalogApi({
      onPost: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.type(skuInput(), 'abc');
    await user.click(nameInput());
    await user.paste('Thing');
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
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    const region = screen.getByTestId('saved-status');
    expect(region).toHaveAttribute('role', 'status');
    expect(region).toBeEmptyDOMElement();
    expect(screen.queryByTestId('saved-banner')).toBeNull();
    await user.type(skuInput(), 'abc');
    await user.click(nameInput());
    await user.paste('Thing');
    await user.click(save());
    await screen.findByTestId('saved-banner');
    expect(screen.getByTestId('saved-status')).toBe(region); // same node: not remounted
    expect(region).toHaveTextContent('Product ABC created');
    expect(within(region).getByTestId('saved-banner')).not.toHaveAttribute('role');
    expect(screen.getAllByRole('status').filter((n) => n.textContent === 'Product ABC created')).toHaveLength(1);
  });

  it('"+ New product" while the panel is open focuses SKU', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.click(nameInput());
    await user.click(screen.getByTestId('new-product'));
    expect(skuInput()).toHaveFocus();
    expect(router.url).toBe('/catalog/new');
  });

  it('rejects control characters and lone surrogates in the name, after "required" and before the length rule', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp();
    await openForm(user);
    await user.click(nameInput());
    await user.paste('a\tb');
    await user.tab();
    expect(await screen.findByTestId('field-name-error')).toHaveTextContent('Name contains invalid characters');
    await user.click(nameInput());
    await user.clear(nameInput());
    fireEvent.change(nameInput(), { target: { value: 'ab\ud800' } });
    await user.tab();
    expect(await screen.findByTestId('field-name-error')).toHaveTextContent('Name contains invalid characters');
    await user.click(nameInput());
    await user.clear(nameInput());
    fireEvent.change(nameInput(), { target: { value: `\u0001${'ABCDEFGHIJ'.repeat(13)}` } }); // 131 characters and a control character
    await user.tab();
    expect(await screen.findByTestId('field-name-error')).toHaveTextContent('Name contains invalid characters');
  });
});
