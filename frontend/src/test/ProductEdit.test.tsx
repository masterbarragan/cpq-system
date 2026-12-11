import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detail, issue, mockCatalogApi, patchCalls, textDetail } from './catalogApi';
import { renderApp, router } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const AXE_OPTIONS = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  rules: { 'color-contrast': { enabled: false } },
};

const SKU_MESSAGE = 'SKU must be 3–20 characters: A–Z, 0–9, hyphens only between groups';
type User = ReturnType<typeof userEvent.setup>;
const skuInput = () => screen.getByRole('textbox', { name: 'SKU' }) as HTMLInputElement;
const nameInput = () => screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement;
const save = () => screen.getByRole('button', { name: 'Save' });
const row = (sku: string) => screen.getByTestId(`product-row-${sku}`);
const skus = () => screen.getAllByTestId(/^product-row-/).map((r) => within(r).getAllByRole('rowheader')[0]?.textContent);
const patchBody = (fn: ReturnType<typeof vi.fn>, i = 0) => JSON.parse(String((patchCalls(fn)[i]?.[1] as RequestInit).body)) as unknown;

async function openRow(user: User, sku: string) {
  await screen.findByTestId('product-table');
  await user.click(row(sku));
  await screen.findByRole('textbox', { name: 'SKU' });
}

describe('AC11 open from the list', () => {
  it('AC11: clicking a row opens "Edit product" at /catalog/5/edit with SKU, Name, Category and the status badge', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog');
    await openRow(user, 'SRV-R740-01');
    expect(router.url).toBe('/catalog/5/edit');
    const panel = screen.getByRole('region', { name: 'Edit product' });
    expect(within(panel).getByRole('heading', { level: 2, name: 'Edit product' })).toBeInTheDocument();
    expect(skuInput()).toHaveValue('SRV-R740-01');
    expect(skuInput()).toHaveFocus();
    expect(nameInput()).toHaveValue('Rack Server R740, 2x Xeon Silver, 128 GB');
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    expect(screen.getByTestId('product-status')).toHaveTextContent('Active');
    expect(save()).toBeDisabled();
    expect(row('SRV-R740-01')).toHaveAttribute('aria-current', 'true');
    expect(document.querySelectorAll('[data-testid^="product-row-"][aria-current]')).toHaveLength(1);
  });

  it('AC11: Enter on a focused row opens that product; Escape closes, returns to /catalog and focuses the row', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog');
    await screen.findByTestId('product-table');
    row('NET-SW48-POE').focus();
    await user.keyboard('{Enter}');
    await screen.findByTestId('product-form');
    expect(router.url).toBe('/catalog/3/edit');
    await waitFor(() => expect(skuInput()).toHaveValue('NET-SW48-POE'));
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('product-form')).toBeNull();
    expect(router.url).toBe('/catalog');
    expect(row('NET-SW48-POE')).toHaveFocus();
    expect(document.querySelectorAll('[aria-current="true"]')).toHaveLength(0);
  });

  it('AC11: Cancel closes the panel and focuses the row; an inactive product shows the "Inactive" badge', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog');
    await openRow(user, 'UPS-3KVA-RM');
    expect(screen.getByTestId('product-status')).toHaveTextContent('Inactive');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(router.url).toBe('/catalog');
    expect(row('UPS-3KVA-RM')).toHaveFocus();
  });

  it('AC11: opens straight from the URL, and the category list keeps the 003 search params', async () => {
    mockCatalogApi();
    renderApp('/catalog/5/edit?status=active');
    await waitFor(() => expect(skuInput()).toHaveValue('SRV-R740-01'));
    expect(router.url).toBe('/catalog/5/edit?status=active');
  });
});

describe('AC12 save', () => {
  it('AC12: Save is disabled until a value differs, sends only the changed field and shows the banner, the new row name and the saved values', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog');
    await openRow(user, 'SRV-R740-01');
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    expect(save()).toBeDisabled();

    // Category to Storage and back: pristine again (U3).
    await user.click(screen.getByTestId('field-category-trigger'));
    await user.click(await screen.findByTestId('category-option-4'));
    expect(save()).toBeEnabled();
    await user.click(screen.getByTestId('field-category-trigger'));
    await user.click(await screen.findByTestId('category-option-1'));
    expect(save()).toBeDisabled();

    await user.clear(nameInput());
    await user.type(nameInput(), 'Rack Server R740, 2x Xeon Silver, 256 GB');
    expect(save()).toBeEnabled();
    await user.click(save());
    expect(await screen.findByTestId('saved-banner-text')).toHaveTextContent('Product SRV-R740-01 updated');
    expect(patchBody(fn)).toEqual({ name: 'Rack Server R740, 2x Xeon Silver, 256 GB' });
    await waitFor(() => expect(within(row('SRV-R740-01')).getByTestId('product-cell-SRV-R740-01-name')).toHaveTextContent('256 GB'));
    expect(nameInput()).toHaveValue('Rack Server R740, 2x Xeon Silver, 256 GB');
    expect(router.url).toBe('/catalog/5/edit');
    expect(save()).toBeDisabled();
    expect(skuInput()).toHaveFocus();
  });

  it('AC12: trailing spaces alone are no change; the category is sent when it is the only change', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog/5/edit');
    await waitFor(() => expect(nameInput()).toHaveValue('Rack Server R740, 2x Xeon Silver, 128 GB'));
    await user.type(nameInput(), '   ');
    expect(save()).toBeDisabled();
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    await user.click(screen.getByTestId('field-category-trigger'));
    await user.click(await screen.findByTestId('category-option-4'));
    await user.click(save());
    await screen.findByTestId('saved-banner');
    expect(patchBody(fn)).toEqual({ category_id: 4 });
    await waitFor(() => expect(within(row('SRV-R740-01')).getByTestId('product-cell-SRV-R740-01-category')).toHaveTextContent('Storage'));
  });
});

describe('AC13 SKU in the form', () => {
  it('AC13: typing lower case shows upper case; Save moves the row to its SKU position and the URL stays', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog');
    await openRow(user, 'SRV-R740-01');
    await user.clear(skuInput());
    await user.type(skuInput(), 'srv-r740-02');
    expect(skuInput()).toHaveValue('SRV-R740-02');
    expect(save()).toBeEnabled();
    await user.click(save());
    expect(await screen.findByTestId('saved-banner-text')).toHaveTextContent('Product SRV-R740-02 updated');
    expect(patchBody(fn)).toEqual({ sku: 'SRV-R740-02' });
    expect(router.url).toBe('/catalog/5/edit');
    await waitFor(() => expect(skus()).toContain('SRV-R740-02'));
    expect(skus()).not.toContain('SRV-R740-01');
    expect(skus().slice(3, 6)).toEqual(['SRV-EDGE-02', 'SRV-R740-02', 'STO-NAS-24T']);
    expect(row('SRV-R740-02')).toHaveAttribute('aria-current', 'true');
  });

  it('AC13: a duplicate SKU shows its message under SKU, the banner "1 field needs fixing" and focus on SKU', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog');
    await openRow(user, 'SRV-R740-01');
    await user.clear(skuInput());
    await user.type(skuInput(), 'ups-3kva-rm');
    await user.click(save());
    expect(await screen.findByText('SKU UPS-3KVA-RM already exists')).toBeInTheDocument();
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    await waitFor(() => expect(skuInput()).toHaveFocus());
    expect(skuInput()).toBeInvalid();
    expect(screen.queryByTestId('saved-banner')).toBeNull();
    // editing the field clears its server error
    await user.type(skuInput(), 'X');
    expect(screen.queryByTestId('field-sku-error')).toBeNull();
  });

  it('AC13: AB--1 shows the format error on blur and sends no request', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog');
    await openRow(user, 'SRV-R740-01');
    await user.clear(skuInput());
    await user.type(skuInput(), 'ab--1');
    expect(skuInput()).toHaveValue('AB--1');
    await user.tab();
    expect(await screen.findByText(SKU_MESSAGE)).toBeInTheDocument();
    await user.click(save());
    expect(patchCalls(fn)).toHaveLength(0);
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    expect(skuInput()).toHaveFocus();
  });
});

describe('AC14 errors in the form', () => {
  it('AC14: clearing the name and pressing Save shows "Name is required", the banner, focus in Name and no request', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog/5/edit');
    await waitFor(() => expect(nameInput()).toHaveValue('Rack Server R740, 2x Xeon Silver, 128 GB'));
    await user.clear(nameInput());
    await user.click(save());
    expect(await screen.findByText('Name is required')).toBeInTheDocument();
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    expect(nameInput()).toHaveFocus();
    expect(patchCalls(fn)).toHaveLength(0);
  });

  it('AC14: a 422 from the server is mapped to its field the same way (category is inactive)', async () => {
    const { fn } = mockCatalogApi({ onProduct: (c) => (c.method === 'PATCH' ? detail(422, issue('category_id', 'Category is inactive')) : undefined) });
    const user = userEvent.setup();
    renderApp('/catalog/5/edit');
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    await user.click(screen.getByTestId('field-category-trigger'));
    await user.click(await screen.findByTestId('category-option-4'));
    await user.click(save());
    expect(await screen.findByText('Category is inactive')).toBeInTheDocument();
    expect(screen.getByTestId('error-banner-count')).toHaveTextContent('1 field needs fixing');
    await waitFor(() => expect(screen.getByTestId('field-category-trigger')).toHaveFocus());
    expect(patchCalls(fn)).toHaveLength(1);
  });

  it('AC14: a 422 on Name from the server focuses Name', async () => {
    mockCatalogApi({ onProduct: (c) => (c.method === 'PATCH' ? detail(422, issue('name', 'At most 120 characters')) : undefined) });
    const user = userEvent.setup();
    renderApp('/catalog/5/edit');
    await waitFor(() => expect(nameInput()).toHaveValue('Rack Server R740, 2x Xeon Silver, 128 GB'));
    await user.type(nameInput(), '!');
    await user.click(save());
    expect(await screen.findByText('At most 120 characters')).toBeInTheDocument();
    await waitFor(() => expect(nameInput()).toHaveFocus());
  });

  it('AC14: a failure without field issues is shown in the banner', async () => {
    mockCatalogApi({ onProduct: (c) => (c.method === 'PATCH' ? textDetail(404, 'Product 5 not found') : undefined) });
    const user = userEvent.setup();
    renderApp('/catalog/5/edit');
    await waitFor(() => expect(nameInput()).toHaveValue('Rack Server R740, 2x Xeon Silver, 128 GB'));
    await user.type(nameInput(), '!');
    await user.click(save());
    expect(await screen.findByTestId('error-banner-message')).toHaveTextContent('Product 5 not found');
  });
});

describe('AC15 not found', () => {
  it('AC15: /catalog/999/edit shows "Product not found" and "Back to catalog", and the table is still shown', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog/999/edit');
    const state = await screen.findByTestId('error-state');
    expect(within(state).getByText('Product not found')).toBeInTheDocument();
    expect(screen.getByTestId('product-table')).toBeInTheDocument();
    expect(screen.queryByTestId('product-form')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back to catalog' }));
    expect(router.url).toBe('/catalog');
    expect(screen.queryByTestId('error-state')).toBeNull();
  });

  it('AC15: an id that is not a number is "Product not found" too', async () => {
    mockCatalogApi();
    renderApp('/catalog/abc/edit');
    expect(await screen.findByTestId('error-state-title')).toHaveTextContent('Product not found');
  });

  it('AC15: the panel shows a skeleton while the product loads, and a retry for other failures', async () => {
    let fail = true;
    mockCatalogApi({ onProduct: () => (fail ? new Response('boom', { status: 500 }) : undefined) });
    const user = userEvent.setup();
    renderApp('/catalog/5/edit');
    expect(await screen.findByTestId('product-form-loading')).toHaveAttribute('aria-busy', 'true');
    await screen.findByTestId('product-form-error');
    fail = false;
    await user.click(screen.getByTestId('product-form-retry'));
    await waitFor(() => expect(skuInput()).toHaveValue('SRV-R740-01'));
  });
});

describe('AC9 inactive category in the select (UI part)', () => {
  it('AC9: a product with an inactive category shows "<name> (inactive)" selected among the active ones', async () => {
    const { cats } = mockCatalogApi();
    const user = userEvent.setup();
    const cat = cats.find((c) => c.id === 6);
    if (cat) cat.active = false;
    renderApp('/catalog/1/edit');
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Accessories (inactive)'));
    await user.click(screen.getByTestId('field-category-trigger'));
    const options = within(await screen.findByRole('listbox')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['Accessories (inactive)', 'Hardware', 'Networking', 'Power', 'Services', 'Software', 'Storage']);
  });

  it('AC9: a product with an active category is offered only the active categories', async () => {
    const { cats } = mockCatalogApi();
    const user = userEvent.setup();
    const cat = cats.find((c) => c.id === 6);
    if (cat) cat.active = false;
    renderApp('/catalog/2/edit');
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Software'));
    await user.click(screen.getByTestId('field-category-trigger'));
    const options = within(await screen.findByRole('listbox')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['Hardware', 'Networking', 'Power', 'Services', 'Software', 'Storage']);
  });
});

describe('a11y and test ids', () => {
  it('the edit panel has no axe violations: loaded, with errors, not found', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    const first = renderApp('/catalog/5/edit');
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    expect(await axe(first.container, AXE_OPTIONS)).toHaveNoViolations();
    await user.clear(skuInput());
    await user.type(skuInput(), 'ab--1');
    await user.click(save());
    await screen.findByTestId('error-banner');
    expect(await axe(first.container, AXE_OPTIONS)).toHaveNoViolations();
    first.unmount();

    mockCatalogApi();
    const second = renderApp('/catalog/999/edit');
    await screen.findByTestId('error-state');
    expect(await axe(second.container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('the edit panel exposes its test ids', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog/5/edit');
    expect(await screen.findByTestId('product-form-loading')).toBeInTheDocument();
    for (const id of ['product-form-loading-status', 'product-form-skeleton']) expect(screen.getByTestId(id), id).toBeInTheDocument();
    await screen.findByTestId('product-form');
    for (const id of [
      'product-form-title', 'product-form-body', 'saved-status',
      'field-sku', 'field-sku-label', 'field-sku-input', 'field-sku-hint',
      'field-name', 'field-name-label', 'field-name-input', 'field-name-hint',
      'field-category-group', 'field-category', 'field-category-label', 'field-category-trigger', 'field-category-value',
      'product-status', 'product-status-label', 'form-actions', 'form-cancel', 'form-save', 'product-row-SRV-R740-01',
    ]) {
      expect(screen.getByTestId(id), id).toBeInTheDocument();
    }
    expect(screen.getByTestId('product-form-title')).toHaveTextContent('Edit product');
    await user.clear(nameInput());
    await user.click(save());
    await screen.findByTestId('error-banner');
    for (const id of ['error-banner-count', 'field-name-error']) expect(screen.getByTestId(id), id).toBeInTheDocument();
    await user.click(screen.getByTestId('form-cancel'));

    await user.click(row('SRV-R740-01'));
    await screen.findByTestId('product-form');
    await user.type(nameInput(), '!');
    await user.click(save());
    await screen.findByTestId('saved-banner-text');
  });

  it('the not-found and load-failure states expose their test ids', async () => {
    mockCatalogApi();
    const first = renderApp('/catalog/999/edit');
    await screen.findByTestId('error-state');
    for (const id of ['product-not-found', 'error-state-icon', 'error-state-title', 'error-state-text', 'product-back']) expect(screen.getByTestId(id), id).toBeInTheDocument();
    first.unmount();

    mockCatalogApi({ onProduct: () => new Response('boom', { status: 500 }) });
    renderApp('/catalog/5/edit');
    await screen.findByTestId('product-form-error');
    for (const id of ['product-form-error-state', 'product-form-error-state-title', 'product-form-error-state-text', 'product-form-retry', 'product-form-close']) {
      expect(screen.getByTestId(id), id).toBeInTheDocument();
    }
  });
});
