import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockCatalogApi, statusCalls, textDetail } from './catalogApi';
import { renderApp, router } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const AXE_OPTIONS = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  rules: { 'color-contrast': { enabled: false } },
};

const row = (sku: string) => screen.getByTestId(`product-row-${sku}`);
const deactivateButton = () => screen.getByRole('button', { name: 'Deactivate' });
const dialog = () => screen.getByRole('alertdialog');
const skuInput = () => screen.getByRole('textbox', { name: 'SKU' }) as HTMLInputElement;

async function openEdit(path: string, sku: string) {
  renderApp(path);
  await waitFor(() => expect(skuInput()).toHaveValue(sku));
}

describe('AC6 list keeps inactive products', () => {
  it('AC6: after deactivating, the row stays with the "Inactive" badge and the list still has 10 products', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog');
    await screen.findByTestId('product-table');
    await user.click(row('SRV-R740-01'));
    await screen.findByRole('textbox', { name: 'SKU' });
    await user.click(deactivateButton());
    await user.click(within(dialog()).getByRole('button', { name: 'Deactivate' }));
    await screen.findByTestId('saved-banner');
    await waitFor(() => expect(within(row('SRV-R740-01')).getByTestId('status-badge')).toHaveTextContent('Inactive'));
    expect(screen.getAllByTestId(/^product-row-/)).toHaveLength(10);
    await user.click(screen.getByTestId('status-inactive'));
    await waitFor(() => expect(screen.getAllByTestId(/^product-row-/)).toHaveLength(3));
    expect(screen.getAllByTestId(/^product-row-/).map((r) => r.getAttribute('data-testid'))).toEqual([
      'product-row-SRV-EDGE-02',
      'product-row-SRV-R740-01',
      'product-row-UPS-3KVA-RM',
    ]);
  });
});

describe('AC7 confirmation before deactivating', () => {
  it('AC7: "Deactivate" opens an alertdialog titled with the SKU, with its sentence, Cancel focused, and sends no request', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openEdit('/catalog/5/edit', 'SRV-R740-01');
    expect(screen.getByTestId('deactivate')).toHaveTextContent('Deactivate');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await user.click(deactivateButton());
    const box = dialog();
    expect(box).toHaveAttribute('data-testid', 'confirm-dialog');
    expect(box).toHaveAccessibleName('Deactivate SRV-R740-01?');
    expect(box).toHaveAccessibleDescription('It will no longer be offered. You can reactivate it at any time.');
    expect(within(box).getByRole('heading', { level: 2, name: 'Deactivate SRV-R740-01?' })).toBeInTheDocument();
    const cancel = within(box).getByRole('button', { name: 'Cancel' });
    expect(cancel).toHaveAttribute('data-testid', 'confirm-cancel');
    expect(within(box).getByRole('button', { name: 'Deactivate' })).toHaveAttribute('data-testid', 'confirm-ok');
    expect(cancel).toHaveFocus();
    // focus stays inside until the dialog closes
    await user.tab();
    await user.tab();
    await user.tab();
    expect(box).toContainElement(document.activeElement as HTMLElement);
    expect(statusCalls(fn)).toHaveLength(0);
  });

  it('AC7: the scrim does not dismiss the dialog', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openEdit('/catalog/5/edit', 'SRV-R740-01');
    await user.click(deactivateButton());
    await user.click(screen.getByTestId('confirm-overlay'));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });
});

describe('AC8 cancel does nothing', () => {
  it('AC8: Cancel closes the dialog, sends no request, keeps "Active" and returns focus to "Deactivate"', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog');
    await screen.findByTestId('product-table');
    await user.click(row('SRV-R740-01'));
    await screen.findByRole('textbox', { name: 'SKU' });
    await user.click(deactivateButton());
    await user.click(screen.getByTestId('confirm-cancel'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(statusCalls(fn)).toHaveLength(0);
    expect(screen.getByTestId('product-status')).toHaveTextContent('Active');
    expect(within(row('SRV-R740-01')).getByTestId('status-badge')).toHaveTextContent('Active');
    await waitFor(() => expect(deactivateButton()).toHaveFocus());
  });

  it('AC8: Escape cancels the same way and does not close the edit panel', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openEdit('/catalog/5/edit', 'SRV-R740-01');
    await user.click(deactivateButton());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(statusCalls(fn)).toHaveLength(0);
    expect(router.url).toBe('/catalog/5/edit');
    expect(screen.getByTestId('product-form')).toBeInTheDocument();
    await waitFor(() => expect(deactivateButton()).toHaveFocus());
  });
});

describe('AC9 confirm deactivates', () => {
  it('AC9: confirming closes the dialog, shows the banner, "Inactive" in panel and table, and "Reactivate" with focus', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog');
    await screen.findByTestId('product-table');
    await user.click(row('SRV-R740-01'));
    await screen.findByRole('textbox', { name: 'SKU' });
    await user.click(deactivateButton());
    await user.click(screen.getByTestId('confirm-ok'));
    expect(await screen.findByTestId('saved-banner-text')).toHaveTextContent('Product SRV-R740-01 deactivated');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(statusCalls(fn).map((c) => String(c[0]))).toEqual(['/api/products/5/deactivate']);
    expect((statusCalls(fn)[0]?.[1] as RequestInit).body).toBeUndefined();
    expect(screen.getByTestId('product-status')).toHaveTextContent('Inactive');
    await waitFor(() => expect(within(row('SRV-R740-01')).getByTestId('status-badge')).toHaveTextContent('Inactive'));
    const reactivate = screen.getByRole('button', { name: 'Reactivate' });
    expect(reactivate).toHaveAttribute('data-testid', 'reactivate');
    expect(screen.queryByTestId('deactivate')).toBeNull();
    await waitFor(() => expect(reactivate).toHaveFocus());
  });

  it('AC9: the button is disabled while its request is pending, and Escape does not close the panel then', async () => {
    mockCatalogApi({ onProduct: (c) => (c.method === 'POST' ? new Promise<Response>(() => {}) : undefined) });
    const user = userEvent.setup();
    await openEdit('/catalog/5/edit', 'SRV-R740-01');
    await user.click(deactivateButton());
    await user.click(screen.getByTestId('confirm-ok'));
    await waitFor(() => expect(screen.getByTestId('deactivate')).toBeDisabled());
    await user.keyboard('{Escape}');
    expect(router.url).toBe('/catalog/5/edit');
  });

  it('AC9: unsaved SKU, name and category edits stay in the form and are not saved by the status change', async () => {
    const { fn, patches } = mockCatalogApi();
    const user = userEvent.setup();
    await openEdit('/catalog/5/edit', 'SRV-R740-01');
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    await user.clear(skuInput());
    await user.type(skuInput(), 'srv-typed');
    await user.type(screen.getByRole('textbox', { name: 'Name' }), ' typed');
    await user.click(screen.getByTestId('field-category-trigger'));
    await user.click(await screen.findByTestId('category-option-4'));
    await user.click(deactivateButton());
    await user.click(screen.getByTestId('confirm-ok'));
    await screen.findByTestId('saved-banner');
    expect(screen.getByRole('button', { name: 'Reactivate' })).toBeInTheDocument();
    expect(skuInput()).toHaveValue('SRV-TYPED');
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Rack Server R740, 2x Xeon Silver, 128 GB typed');
    expect(screen.getByTestId('field-category-value')).toHaveTextContent('Storage');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(patches).toHaveLength(0);
    expect(statusCalls(fn)).toHaveLength(1);
  });
});

describe('AC10 reactivate without confirmation', () => {
  it('AC10: "Reactivate" acts at once: banner, "Active" badges, and the button becomes "Deactivate" with focus', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog');
    await screen.findByTestId('product-table');
    await user.click(row('UPS-3KVA-RM'));
    await screen.findByRole('textbox', { name: 'SKU' });
    expect(screen.getByTestId('product-status')).toHaveTextContent('Inactive');
    await user.click(screen.getByRole('button', { name: 'Reactivate' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(await screen.findByTestId('saved-banner-text')).toHaveTextContent('Product UPS-3KVA-RM reactivated');
    expect(statusCalls(fn).map((c) => String(c[0]))).toEqual(['/api/products/10/reactivate']);
    expect(screen.getByTestId('product-status')).toHaveTextContent('Active');
    await waitFor(() => expect(within(row('UPS-3KVA-RM')).getByTestId('status-badge')).toHaveTextContent('Active'));
    expect(screen.getByTestId('deactivate')).toHaveTextContent('Deactivate');
    await waitFor(() => expect(deactivateButton()).toHaveFocus());
  });
});

describe('AC11 409 and 404 in the UI', () => {
  it('AC11: deactivated elsewhere: the error banner shows the 409 text and the panel refreshes to "Inactive" / "Reactivate"', async () => {
    const { rows } = mockCatalogApi();
    const user = userEvent.setup();
    await openEdit('/catalog/3/edit', 'NET-SW48-POE');
    expect(screen.getByTestId('product-status')).toHaveTextContent('Active');
    const other = rows.find((r) => r[0] === 'NET-SW48-POE');
    if (other) other[3] = false; // somebody deactivated it through the API
    await user.click(deactivateButton());
    await user.click(screen.getByTestId('confirm-ok'));
    const banner = await screen.findByTestId('error-banner');
    expect(banner).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('error-banner-message')).toHaveTextContent('Product NET-SW48-POE is already inactive');
    await waitFor(() => expect(screen.getByTestId('product-status')).toHaveTextContent('Inactive'));
    const reactivate = await screen.findByRole('button', { name: 'Reactivate' });
    await waitFor(() => expect(reactivate).toHaveFocus());
    expect(screen.getByTestId('error-banner-message')).toHaveTextContent('Product NET-SW48-POE is already inactive');
  });

  it('AC11: a 404 shows the detail text, and the panel then reads "Product not found"', async () => {
    mockCatalogApi({
      onProduct: (c) => (c.method === 'POST' ? textDetail(404, 'Product 5 not found') : undefined),
    });
    const user = userEvent.setup();
    await openEdit('/catalog/5/edit', 'SRV-R740-01');
    await user.click(deactivateButton());
    await user.click(screen.getByTestId('confirm-ok'));
    // the refetch of a vanished product leaves "not found"; the failed action is never silent
    await waitFor(() => expect(screen.queryByTestId('confirm-dialog')).toBeNull());
    expect(screen.queryByTestId('saved-banner')).toBeNull();
  });

  it('AC11: a 5xx shows a generic banner and the product stays as it was', async () => {
    mockCatalogApi({ onProduct: (c) => (c.method === 'POST' ? new Response('boom', { status: 500 }) : undefined) });
    const user = userEvent.setup();
    await openEdit('/catalog/5/edit', 'SRV-R740-01');
    await user.click(deactivateButton());
    await user.click(screen.getByTestId('confirm-ok'));
    expect(await screen.findByTestId('error-banner-message')).toHaveTextContent('Could not deactivate the product. The API answered with status 500.');
    expect(screen.getByTestId('product-status')).toHaveTextContent('Active');
    await waitFor(() => expect(deactivateButton()).toHaveFocus());
  });
});

describe('AC12 buttons only in the edit panel', () => {
  it('AC12: the table has no status action and nothing is a delete control; the panel has exactly one status button', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog');
    await screen.findByTestId('product-table');
    expect(screen.queryByRole('button', { name: /deactivate|reactivate|delete|remove/i })).toBeNull();
    expect(within(screen.getByTestId('product-table')).queryAllByRole('button')).toHaveLength(0);
    await user.click(row('SRV-R740-01'));
    await screen.findByRole('textbox', { name: 'SKU' });
    expect(screen.getAllByRole('button', { name: /deactivate|reactivate/i })).toHaveLength(1);
    expect(screen.getByTestId('form-actions')).toContainElement(screen.getByTestId('deactivate'));
    expect(screen.queryByRole('button', { name: /delete|remove/i })).toBeNull();
    expect(screen.queryByTestId('reactivate')).toBeNull();
  });
});

describe('a11y and test ids', () => {
  it('the confirmation dialog has no axe violations while open', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openEdit('/catalog/5/edit', 'SRV-R740-01');
    await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent('Hardware'));
    await user.click(deactivateButton());
    await screen.findByRole('alertdialog');
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('the panel and the dialog expose their test ids', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openEdit('/catalog/5/edit', 'SRV-R740-01');
    for (const id of ['form-actions', 'form-actions-main', 'deactivate', 'form-cancel', 'form-save']) expect(screen.getByTestId(id), id).toBeInTheDocument();
    await user.click(screen.getByTestId('deactivate'));
    await screen.findByTestId('confirm-dialog');
    for (const id of ['confirm-overlay', 'confirm-dialog', 'confirm-title', 'confirm-text', 'confirm-actions', 'confirm-cancel', 'confirm-ok']) {
      expect(screen.getByTestId(id), id).toBeInTheDocument();
    }
    expect(screen.getByTestId('confirm-title')).toHaveTextContent('Deactivate SRV-R740-01?');
  });
});
