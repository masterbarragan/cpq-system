import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeQueryClient } from '../App';
import { ProductEditForm } from '../features/catalog/ProductEditForm';
import { mockCatalogApi, patchCalls, statusCalls, textDetail, type CategoryCall } from './catalogApi';
import { productList, renderApp, router } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const AXE_OPTIONS = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  rules: { 'color-contrast': { enabled: false } },
};

const STORED_NAME = 'Rack Server R740, 2x Xeon Silver, 128 GB';
const TITLE = 'Discard your changes to SRV-R740-01?';

type User = ReturnType<typeof userEvent.setup>;

const row = (sku: string) => screen.getByTestId(`product-row-${sku}`);
const skuInput = () => screen.getByRole('textbox', { name: 'SKU' }) as HTMLInputElement;
const nameInput = () => screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement;
const saveButton = () => screen.getByRole('button', { name: 'Save' });
const noDialog = () => expect(screen.queryByRole('alertdialog')).toBeNull();
/** Every request that is not a GET, from a fetch mock. */
const writes = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.filter((c) => ((c[1] as RequestInit | undefined)?.method ?? 'GET') !== 'GET');

/** Opens the Edit product panel (SRV-R740-01 is id 5) with the table and the categories loaded. */
async function openEdit(path = '/catalog/5/edit') {
  renderApp(path);
  await screen.findByTestId('product-form');
  await screen.findByTestId('product-table');
  await waitFor(() => expect(screen.getByTestId('field-category-trigger')).toBeEnabled());
}

async function pickCategory(user: User, id: number) {
  await user.click(screen.getByTestId('field-category-trigger'));
  await user.click(await screen.findByTestId(`category-option-${id}`));
}

async function changeName(user: User, value = 'Unsaved edit') {
  await user.clear(nameInput());
  await user.type(nameInput(), value);
}

/** The clicked product is open, without a question. */
async function expectOpened(sku: string, id: number) {
  await waitFor(() => expect(router.url).toBe(`/catalog/${id}/edit`));
  await waitFor(() => expect(skuInput()).toHaveValue(sku));
  noDialog();
}

describe('AC1 ask first', () => {
  it('AC1: a row click opens the alertdialog quoting the stored SKU, focus on "Keep editing", URL and panel stay', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openEdit();
    await user.clear(skuInput());
    await user.type(skuInput(), 'srv-r740-99');
    await changeName(user);
    await user.click(row('LIC-VPN-100'));
    const box = await screen.findByRole('alertdialog');
    expect(box).toHaveAccessibleName(TITLE);
    expect(box).toHaveAccessibleDescription('What you changed has not been saved and will be lost.');
    const keep = within(box).getByRole('button', { name: 'Keep editing' });
    expect(keep).toHaveFocus();
    expect(keep).toHaveAttribute('data-testid', 'confirm-cancel');
    expect(within(box).getByRole('button', { name: 'Discard' })).toHaveAttribute('data-testid', 'confirm-ok');
    for (const id of ['confirm-overlay', 'confirm-dialog', 'confirm-title', 'confirm-text', 'confirm-actions']) {
      expect(screen.getByTestId(id), id).toBeInTheDocument();
    }
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(router.url).toBe('/catalog/5/edit');
    expect(screen.getByTestId('product-form')).toBeInTheDocument();
    expect(writes(fn)).toHaveLength(0);
  });

  it.each([
    ['SKU only', async (u: User) => u.type(skuInput(), '9')],
    ['Name only', async (u: User) => u.type(nameInput(), ' X')],
    ['Category only', async (u: User) => pickCategory(u, 2)],
  ])('AC1: %s counts as unsaved changes, like it enables Save', async (_label, change) => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openEdit();
    expect(saveButton()).toBeDisabled();
    await change(user);
    expect(saveButton()).toBeEnabled();
    await user.click(row('LIC-VPN-100'));
    expect(await screen.findByRole('alertdialog')).toHaveAccessibleName(TITLE);
  });

  it('AC1: after a saved SKU change, new changes ask with the new stored SKU', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openEdit();
    await user.clear(skuInput());
    await user.type(skuInput(), 'srv-r740-02');
    await user.click(saveButton());
    await screen.findByText('Product SRV-R740-02 updated');
    await changeName(user);
    await user.click(row('LIC-VPN-100'));
    expect(await screen.findByRole('alertdialog')).toHaveAccessibleName('Discard your changes to SRV-R740-02?');
  });

  it('AC1: pressing Enter on a focused row asks the same question', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openEdit();
    await changeName(user);
    await user.tab();
    act(() => row('LIC-VPN-100').focus());
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('alertdialog')).toHaveAccessibleName(TITLE);
    expect(router.url).toBe('/catalog/5/edit');
  });

  it('AC1: after a failed save the changes still count as unsaved', async () => {
    const { fn } = mockCatalogApi({
      onProduct: ({ method }) => (method === 'PATCH' ? Promise.reject(new TypeError('Failed to fetch')) : undefined),
    });
    const user = userEvent.setup();
    await openEdit();
    await changeName(user);
    await user.click(saveButton());
    await screen.findByTestId('error-banner');
    await user.click(row('LIC-VPN-100'));
    expect(await screen.findByRole('alertdialog')).toHaveAccessibleName(TITLE);
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(nameInput()).toHaveValue('Unsaved edit');
    expect(patchCalls(fn)).toHaveLength(1);
  });

  it('AC1: browser Back with the dialog open closes it', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog');
    await screen.findByTestId('product-table');
    await user.click(row('SRV-R740-01'));
    await screen.findByTestId('product-form');
    await changeName(user);
    await user.click(row('LIC-VPN-100'));
    await screen.findByRole('alertdialog');
    act(() => router.navigate?.(-1));
    await waitFor(() => noDialog());
    expect(router.url).toBe('/catalog');
    await user.click(row('SRV-R740-01'));
    await screen.findByTestId('product-form');
    noDialog();
  });
});

describe('AC2 keep editing', () => {
  async function changedAndAsked(user: User) {
    await openEdit();
    await user.clear(skuInput());
    await user.type(skuInput(), 'srv-r740-99');
    await changeName(user);
    await pickCategory(user, 2);
    await user.click(row('LIC-VPN-100'));
    await screen.findByRole('alertdialog');
  }
  function expectKept() {
    expect(skuInput()).toHaveValue('SRV-R740-99');
    expect(nameInput()).toHaveValue('Unsaved edit');
    expect(screen.getByTestId('field-category-value')).toHaveTextContent('Software');
    expect(router.url).toBe('/catalog/5/edit');
  }

  it('AC2: "Keep editing" closes the dialog, keeps every change and returns focus to the clicked row', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await changedAndAsked(user);
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => noDialog());
    expectKept();
    await waitFor(() => expect(row('LIC-VPN-100')).toHaveFocus());
    expect(writes(fn)).toHaveLength(0);
  });

  it('AC2: Escape does the same, and a click outside the dialog does nothing', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await changedAndAsked(user);
    await user.click(screen.getByTestId('confirm-overlay'));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    // The click blurs the button; RAC gives the focus back one animation frame later, and Escape needs it inside.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => noDialog());
    expectKept();
    await waitFor(() => expect(row('LIC-VPN-100')).toHaveFocus());
    expect(writes(fn)).toHaveLength(0);
  });
});

describe('AC3 discard', () => {
  it('AC3: "Discard" opens the clicked product with its stored values, keeps the search params; the first one is unchanged', async () => {
    const { fn, changes } = mockCatalogApi();
    const user = userEvent.setup();
    await openEdit('/catalog/5/edit?q=s&sort=name&order=desc&status=active');
    await changeName(user);
    await user.click(row('LIC-VPN-100'));
    await screen.findByRole('alertdialog');
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(skuInput()).toHaveValue('LIC-VPN-100'));
    noDialog();
    await waitFor(() => expect(skuInput()).toHaveFocus());
    expect(router.url).toBe('/catalog/2/edit?q=s&sort=name&order=desc&status=active');
    expect(nameInput()).toHaveValue('VPN Gateway License, 100 seats');
    // Back to the first product: nothing left to lose, stored values, no History entry.
    await user.click(row('SRV-R740-01'));
    await waitFor(() => expect(skuInput()).toHaveValue('SRV-R740-01'));
    noDialog();
    expect(nameInput()).toHaveValue(STORED_NAME);
    expect(await screen.findByText('No changes yet')).toBeInTheDocument();
    expect(changes).toHaveLength(0);
    expect(writes(fn)).toHaveLength(0);
  });

  it('AC3: keyboard only: Enter on a row, Tab to "Discard", Enter', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openEdit('/catalog/5/edit?q=srv');
    await pickCategory(user, 2);
    act(() => row('SRV-EDGE-02').focus());
    await user.keyboard('{Enter}');
    await screen.findByRole('alertdialog');
    expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Discard' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(router.url).toBe('/catalog/4/edit?q=srv'));
    await waitFor(() => expect(skuInput()).toHaveValue('SRV-EDGE-02'));
    expect(writes(fn)).toHaveLength(0);
  });
});

describe('AC4 nothing to lose', () => {
  it('AC4: a panel just opened switches at once', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openEdit();
    await user.click(row('LIC-VPN-100'));
    await expectOpened('LIC-VPN-100', 2);
  });

  it.each([
    [
      'changes typed back to the stored values',
      async (u: User) => {
        await u.type(nameInput(), ' X');
        await u.type(nameInput(), '{Backspace}{Backspace}');
        await u.type(skuInput(), '9{Backspace}');
        await pickCategory(u, 2);
        await pickCategory(u, 1);
      },
    ],
    ['only spaces added around the name', async (u: User) => u.type(nameInput(), '  ', { initialSelectionStart: 0, initialSelectionEnd: 0 })],
    ['a space added at the end of the name', async (u: User) => u.type(nameInput(), ' ')],
  ])('AC4: %s: no dialog', async (_label, change) => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openEdit();
    await change(user);
    expect(saveButton()).toBeDisabled();
    await user.click(row('LIC-VPN-100'));
    await expectOpened('LIC-VPN-100', 2);
  });

  it('AC4: just saved: no dialog', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openEdit();
    await user.clear(skuInput());
    await user.type(skuInput(), 'srv-r740-02');
    await changeName(user, 'Saved name  ');
    await pickCategory(user, 2);
    await user.click(saveButton());
    await screen.findByText('Product SRV-R740-02 updated');
    await user.click(row('LIC-VPN-100'));
    await expectOpened('LIC-VPN-100', 2);
    expect(patchCalls(fn)).toHaveLength(1);
  });

  it.each([
    ['product not found', '/catalog/999/edit', 'product-not-found', undefined],
    ['load failed', '/catalog/5/edit', 'product-form-error', () => textDetail(500, 'boom')],
    ['still loading', '/catalog/5/edit', 'product-form-loading', () => new Promise<Response>(() => {})],
  ])('AC4: %s: the clicked product opens at once', async (_label, path, testId, answer) => {
    mockCatalogApi({ onProduct: ({ path: url }: CategoryCall) => (url === '/api/products/5' ? answer?.() : undefined) });
    const user = userEvent.setup();
    renderApp(path);
    await screen.findByTestId(testId);
    await screen.findByTestId('product-table');
    await user.click(row('LIC-VPN-100'));
    await expectOpened('LIC-VPN-100', 2);
  });
});

describe('AC5 the same row', () => {
  it.each([
    ['with', true],
    ['without', false],
  ])('AC5: clicking the row being edited %s unsaved changes does nothing', async (_label, dirty) => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openEdit();
    if (dirty) await changeName(user);
    await user.click(row('SRV-R740-01'));
    noDialog();
    expect(router.url).toBe('/catalog/5/edit');
    expect(nameInput()).toHaveValue(dirty ? 'Unsaved edit' : STORED_NAME);
    expect(writes(fn)).toHaveLength(0);
  });
});

describe('AC6 while a request is running', () => {
  /** Holds the write request until `finish()`; the answer is then the mock's own. */
  function held() {
    let finish = () => {};
    const gate = new Promise<void>((resolve) => (finish = resolve));
    let open = false;
    const api = mockCatalogApi();
    const answer = api.fn.getMockImplementation() as typeof fetch;
    api.fn.mockImplementation(async (input, init) => {
      if ((init?.method ?? 'GET') !== 'GET' && !open) await gate;
      return answer(input, init);
    });
    return {
      ...api,
      finish: () => {
        open = true;
        finish();
      },
    };
  }

  async function clickIgnored(user: User) {
    await user.click(row('LIC-VPN-100'));
    noDialog();
    expect(router.url).toBe('/catalog/5/edit');
    expect(skuInput()).toHaveValue('SRV-R740-01');
  }

  it('AC6: a row click during "Save" does nothing; after it finishes the row opens at once', async () => {
    const { fn, finish } = held();
    const user = userEvent.setup();
    await openEdit();
    await changeName(user);
    await user.click(saveButton());
    await waitFor(() => expect(patchCalls(fn)).toHaveLength(1));
    await clickIgnored(user);
    finish();
    await screen.findByText('Product SRV-R740-01 updated');
    expect(router.url).toBe('/catalog/5/edit');
    await user.click(row('LIC-VPN-100'));
    await expectOpened('LIC-VPN-100', 2);
    expect(patchCalls(fn)).toHaveLength(1);
  });

  it('AC6: a click right after Save, before the form has re-rendered, does nothing either', async () => {
    held();
    const user = userEvent.setup();
    await openEdit();
    await changeName(user);
    fireEvent.click(saveButton());
    await clickIgnored(user);
  });

  it.each([
    ['Deactivate', 'deactivated'],
    ['Reactivate', 'reactivated'],
  ])('AC6: a row click during "%s" does nothing, with or without unsaved changes', async (action, done) => {
    const { fn, finish, rows } = held();
    if (action === 'Reactivate') rows[4]![3] = false;
    const user = userEvent.setup();
    await openEdit();
    if (action === 'Deactivate') await changeName(user);
    await user.click(screen.getByRole('button', { name: action }));
    if (action === 'Deactivate') {
      // The two dialogs are never open together.
      expect(await screen.findByRole('alertdialog')).toHaveAccessibleName('Deactivate SRV-R740-01?');
      expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
      await user.click(screen.getByTestId('confirm-ok'));
    }
    await waitFor(() => expect(statusCalls(fn)).toHaveLength(1));
    await clickIgnored(user);
    finish();
    await screen.findByText(`Product SRV-R740-01 ${done}`);
    expect(router.url).toBe('/catalog/5/edit');
    if (action === 'Deactivate') {
      // The unsaved name survived the status change, so it is still asked about.
      await user.click(row('LIC-VPN-100'));
      expect(await screen.findByRole('alertdialog')).toHaveAccessibleName(TITLE);
    }
  });
});

describe('AC7 nothing is written', () => {
  it('AC7: asking, keeping and discarding send only GET requests', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openEdit();
    await changeName(user);
    await user.click(row('LIC-VPN-100'));
    await user.click(await screen.findByRole('button', { name: 'Keep editing' }));
    await waitFor(() => noDialog());
    await user.click(row('LIC-VPN-100'));
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(skuInput()).toHaveValue('LIC-VPN-100'));
    expect(writes(fn)).toHaveLength(0);
  });
});

describe('the form and the URL', () => {
  it('saves to the product it was opened for, not to the id in the URL', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    const product = productList().items[4]!; // SRV-R740-01, id 5
    render(
      <MemoryRouter initialEntries={['/catalog/2/edit']}>
        <QueryClientProvider client={makeQueryClient()}>
          <ProductEditForm product={product} onClose={() => {}} />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    await changeName(user);
    await user.click(saveButton());
    await waitFor(() => expect(patchCalls(fn)).toHaveLength(1));
    expect(String(patchCalls(fn)[0]?.[0])).toBe('/api/products/5');
  });
});

describe('a11y', () => {
  it.each([
    ['dark', 'compact'],
    ['dark', 'comfortable'],
    ['light', 'compact'],
    ['light', 'comfortable'],
  ])('AC1: the discard dialog has no axe violations in %s / %s', async (theme, density) => {
    mockCatalogApi();
    window.localStorage.setItem('cpq.theme', theme);
    window.localStorage.setItem('cpq.density', density);
    const user = userEvent.setup();
    await openEdit();
    expect(document.documentElement.dataset.theme).toBe(theme);
    expect(document.documentElement.dataset.density).toBe(density);
    await changeName(user);
    await user.click(row('LIC-VPN-100'));
    await screen.findByRole('alertdialog');
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();
  });
});
