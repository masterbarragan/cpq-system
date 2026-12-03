import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockCatalogApi } from './catalogApi';
import { mockFetchFail, mockFetchOk, productList, renderApp } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

const present = (ids: string[]) => ids.forEach((id) => expect(screen.getByTestId(id), id).toBeInTheDocument());

describe('data-testid contract (QA locators)', () => {
  it('app shell exposes brand, stepper items and preference buttons', async () => {
    mockFetchOk();
    renderApp('/catalog');
    await screen.findByTestId('product-table');
    present(['app-shell', 'app-header', 'app-brand', 'app-brand-mark', 'app-brand-name', 'stepper', 'stepper-list', 'app-actions', 'toggle-theme', 'toggle-density', 'app-main']);
    for (const id of ['catalog', 'price-books', 'pricing']) {
      present([`step-${id}`, `step-item-${id}`, `step-${id}-num`, `step-${id}-text`, `step-${id}-title`, `step-${id}-sub`]);
    }
    present(['step-line-catalog', 'step-line-price-books']);
  });

  it('catalog page exposes containers, toolbar, headers and a row keyed by SKU', async () => {
    mockFetchOk();
    renderApp('/catalog');
    await screen.findByTestId('product-table');
    present(['catalog-layout', 'catalog-table-column', 'new-product', 'catalog-panel', 'catalog-head', 'catalog-title', 'product-count', 'catalog-toolbar', 'search', 'search-input', 'status-filter', 'status-all', 'status-active', 'status-inactive']);
    present(['col-sku', 'col-name', 'col-category', 'col-status', 'col-sku-arrow']);
    present(['product-row-SRV-R740-01', 'product-cell-SRV-R740-01-sku', 'product-cell-SRV-R740-01-name', 'product-cell-SRV-R740-01-category', 'product-cell-SRV-R740-01-status']);
    expect(screen.getAllByTestId(/^product-row-/)).toHaveLength(10);
    expect(screen.getAllByTestId('status-badge').length).toBe(10);
  });

  it('loading, empty and error states expose title, text and actions', async () => {
    mockFetchOk();
    const first = renderApp('/catalog');
    present(['loading', 'loading-status', 'loading-table']);
    await screen.findByTestId('product-table');
    first.unmount();

    mockFetchOk(productList([]));
    const second = renderApp('/catalog');
    await screen.findByTestId('empty-state');
    present(['empty-state-icon', 'empty-state-title', 'empty-state-text']);
    second.unmount();

    mockFetchFail();
    renderApp('/catalog');
    await screen.findByTestId('error-state');
    present(['error-state-icon', 'error-state-title', 'error-state-text', 'retry']);
  });

  it('placeholder pages expose title, heading and sentence', async () => {
    mockFetchOk();
    renderApp('/pricing');
    present(['pricing-page', 'pricing-page-title', 'pricing-page-body', 'pricing-page-heading', 'pricing-page-text']);
  });

  it('empty state exposes the create button; the panel exposes every field, hint, label and action (slice 004)', async () => {
    mockCatalogApi({ rows: [] });
    const user = userEvent.setup();
    renderApp('/catalog');
    await screen.findByTestId('empty-state');
    present(['empty-new-product', 'new-product']);
    await user.click(screen.getByTestId('empty-new-product'));
    await screen.findByTestId('product-form');
    present([
      'product-form', 'product-form-title', 'product-form-body',
      'field-sku', 'field-sku-label', 'field-sku-required', 'field-sku-input', 'field-sku-hint',
      'field-name', 'field-name-label', 'field-name-required', 'field-name-input', 'field-name-hint',
      'field-category-group', 'field-category', 'field-category-label', 'field-category-required', 'field-category-trigger', 'field-category-value', 'field-category-caret',
      'field-active-group', 'field-active', 'field-active-track', 'field-active-thumb', 'field-active-label',
      'form-actions', 'form-cancel', 'form-save',
    ]);
    expect(screen.queryByTestId('saved-banner')).toBeNull();
    expect(screen.queryByTestId('error-banner')).toBeNull();
    await user.click(screen.getByTestId('field-category-trigger'));
    present(['category-popover', 'category-listbox', 'category-option-1', 'category-option-6']);
  });

  it('panel exposes error banner, per-field errors, saved banner and the category failure state', async () => {
    mockCatalogApi({ categoryFailures: 1 });
    const user = userEvent.setup();
    renderApp('/catalog/new');
    await screen.findByTestId('category-load-error');
    present(['category-load-error-text', 'category-retry']);
    await user.click(screen.getByTestId('form-save'));
    await screen.findByTestId('error-banner');
    present(['error-banner-count', 'field-sku-error', 'field-name-error', 'field-category-error']);
    await user.click(screen.getByTestId('category-retry'));
    await screen.findByTestId('field-category-value');
    await user.type(screen.getByTestId('field-sku-input'), 'abc');
    await user.type(screen.getByTestId('field-name-input'), 'Thing');
    await user.click(screen.getByTestId('form-save'));
    await screen.findByTestId('saved-banner');
    present(['saved-banner-text']);
  });

  it('category loading and empty states expose their ids', async () => {
    mockCatalogApi({ categories: 'pending' });
    const first = renderApp('/catalog/new');
    await screen.findByTestId('category-loading');
    first.unmount();
    mockCatalogApi({ categories: 'empty' });
    renderApp('/catalog/new');
    await screen.findByTestId('category-empty');
  });
});
