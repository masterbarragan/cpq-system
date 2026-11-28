import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
    present(['catalog-panel', 'catalog-head', 'catalog-title', 'product-count', 'catalog-toolbar', 'search', 'search-input', 'status-filter', 'status-all', 'status-active', 'status-inactive']);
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
});
