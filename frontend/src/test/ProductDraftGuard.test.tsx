import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasUnsavedInput } from '../features/catalog/productForm';
import { mockCatalogApi, postCalls } from './catalogApi';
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

const row = (sku: string) => screen.getByTestId(`product-row-${sku}`);
const skuInput = () => screen.getByRole('textbox', { name: 'SKU' }) as HTMLInputElement;
const nameInput = () => screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement;
const noDialog = () => expect(screen.queryByRole('alertdialog')).toBeNull();
/** Every request that is not a GET, from a fetch mock. */
const writes = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.filter((c) => ((c[1] as RequestInit | undefined)?.method ?? 'GET') !== 'GET');

async function openNew(path = '/catalog/new') {
  renderApp(path);
  await screen.findByTestId('product-form');
  await screen.findByTestId('product-table');
  await waitFor(() => expect(screen.getByTestId('field-category-value')).toHaveTextContent(/Hardware/));
}

async function pickCategory(user: User, id: number) {
  await user.click(screen.getByTestId('field-category-trigger'));
  await user.click(await screen.findByTestId(`category-option-${id}`));
}

describe('hasUnsavedInput (pure rule)', () => {
  const base = { sku: '', name: '', isActive: true, choice: null };
  it('is false for a panel as it opens, and for an explicit pick of the default category', () => {
    expect(hasUnsavedInput(base)).toBe(false);
    expect(hasUnsavedInput({ ...base, choice: 1 })).toBe(false);
  });
  it('is true for SKU, Name (spaces count), another category or Active off', () => {
    expect(hasUnsavedInput({ ...base, sku: 'A' })).toBe(true);
    expect(hasUnsavedInput({ ...base, name: ' ' })).toBe(true);
    expect(hasUnsavedInput({ ...base, choice: 2 })).toBe(true);
    expect(hasUnsavedInput({ ...base, isActive: false })).toBe(true);
  });
});

describe('AC1 ask first', () => {
  it('AC1: a row click with a typed SKU and Name opens the alertdialog, focus on "Keep editing", URL and panel stay, no write', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openNew();
    await user.type(skuInput(), 'tst-draft-01');
    await user.type(nameInput(), 'Draft server');
    await user.click(row('SRV-R740-01'));
    const box = await screen.findByRole('alertdialog');
    expect(box).toHaveAccessibleName('Discard the new product?');
    expect(box).toHaveAccessibleDescription('What you typed has not been saved and will be lost.');
    expect(within(box).getByRole('heading', { level: 2, name: 'Discard the new product?' })).toBeInTheDocument();
    const keep = within(box).getByRole('button', { name: 'Keep editing' });
    expect(keep).toHaveAttribute('data-testid', 'confirm-cancel');
    expect(within(box).getByRole('button', { name: 'Discard' })).toHaveAttribute('data-testid', 'confirm-ok');
    expect(within(box).queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(keep).toHaveFocus();
    expect(router.url).toBe('/catalog/new');
    expect(screen.getByTestId('product-form')).toBeInTheDocument();
    expect(writes(fn)).toHaveLength(0);
  });

  it('AC1: pressing Enter on a focused row asks the same question', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openNew();
    await user.type(skuInput(), 'tst-draft-01');
    await user.tab(); // leaves SKU
    act(() => row('SRV-R740-01').focus());
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('alertdialog')).toHaveAccessibleName('Discard the new product?');
    expect(router.url).toBe('/catalog/new');
    expect(writes(fn)).toHaveLength(0);
  });

  it.each([
    ['SKU only', async () => userEvent.type(skuInput(), 'a')],
    ['Name only', async () => userEvent.type(nameInput(), 'x')],
    ['spaces in Name', async () => userEvent.type(nameInput(), '  ')],
    ['Category changed', async (u: User) => pickCategory(u, 2)],
    ['Active switched off', async () => userEvent.click(screen.getByRole('switch', { name: 'Active' }))],
  ])('AC1: %s counts as unsaved input', async (_label, change) => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openNew();
    await change(user);
    await user.click(row('SRV-R740-01'));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(router.url).toBe('/catalog/new');
  });

  it('AC4: when Hardware is not offered, an untouched panel is not input and a row click opens Edit at once', async () => {
    mockCatalogApi({ categories: 'no-hardware' });
    const user = userEvent.setup();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    await screen.findByTestId('product-table');
    await waitFor(() => expect(screen.getByTestId('field-category-trigger')).toBeEnabled());
    await user.click(row('SRV-R740-01'));
    await waitFor(() => expect(router.url).toBe('/catalog/5/edit'));
    noDialog();
  });

  it('AC1: when Hardware is not offered, choosing another category counts as unsaved input', async () => {
    mockCatalogApi({ categories: 'no-hardware' });
    const user = userEvent.setup();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    await screen.findByTestId('product-table');
    await waitFor(() => expect(screen.getByTestId('field-category-trigger')).toBeEnabled());
    await pickCategory(user, 2);
    await user.click(row('SRV-R740-01'));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });
});

describe('AC2 keep editing', () => {
  async function typedAndAsked(user: User) {
    await openNew();
    await user.type(skuInput(), 'tst-draft-01');
    await user.type(nameInput(), 'Draft server');
    await pickCategory(user, 2);
    await user.click(screen.getByRole('switch', { name: 'Active' }));
    await user.click(row('SRV-R740-01'));
    await screen.findByRole('alertdialog');
  }
  function expectKept() {
    expect(skuInput()).toHaveValue('TST-DRAFT-01');
    expect(nameInput()).toHaveValue('Draft server');
    expect(screen.getByTestId('field-category-value')).toHaveTextContent('Software');
    expect(screen.getByRole('switch', { name: 'Active' })).not.toBeChecked();
    expect(router.url).toBe('/catalog/new');
  }

  it('AC2: "Keep editing" closes the dialog, keeps every value and returns focus to the clicked row', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await typedAndAsked(user);
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => noDialog());
    expectKept();
    await waitFor(() => expect(row('SRV-R740-01')).toHaveFocus());
    expect(writes(fn)).toHaveLength(0);
  });

  it('AC2: Escape does the same, and a click outside the dialog does nothing', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await typedAndAsked(user);
    await user.click(screen.getByTestId('confirm-overlay'));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    // The click blurs the button; RAC gives the focus back one animation frame later, and Escape needs it inside.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => noDialog());
    expectKept();
    await waitFor(() => expect(row('SRV-R740-01')).toHaveFocus());
    expect(writes(fn)).toHaveLength(0);
  });

  it('AC2: the blur of the field that was being typed in loses nothing, and the dialog can be asked again', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openNew();
    await user.type(nameInput(), 'Half typed'); // Name still has the focus
    await user.click(row('SRV-EDGE-02'));
    await screen.findByRole('alertdialog');
    await user.keyboard('{Escape}');
    await waitFor(() => noDialog());
    expect(nameInput()).toHaveValue('Half typed');
    await user.click(row('SRV-EDGE-02'));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });
});

describe('AC3 discard', () => {
  it('AC3: "Discard" opens Edit product for the clicked row with its stored values, creates nothing, keeps the search params', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openNew('/catalog/new?q=srv&sort=name&order=desc&status=inactive');
    await user.type(skuInput(), 'tst-draft-02');
    await user.click(row('SRV-EDGE-02'));
    await screen.findByRole('alertdialog');
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(skuInput()).toHaveValue('SRV-EDGE-02'));
    noDialog();
    await waitFor(() => expect(skuInput()).toHaveFocus());
    expect(router.url).toBe('/catalog/4/edit?q=srv&sort=name&order=desc&status=inactive');
    expect(screen.getByRole('region', { name: 'Edit product' })).toBeInTheDocument();
    expect(nameInput()).toHaveValue('Edge Compute Node, fanless');
    expect(screen.queryByTestId('product-form-body')?.textContent ?? '').not.toContain('TST-DRAFT');
    expect(postCalls(fn)).toHaveLength(0);
    expect(writes(fn)).toHaveLength(0);
    expect(screen.getByTestId('product-count')).toHaveTextContent('1 product');
  });

  it('AC3: keyboard only: Enter on a row, Tab to "Discard", Enter', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openNew('/catalog/new?q=srv');
    await user.type(skuInput(), 'tst-draft-02');
    await user.tab();
    await waitFor(() => expect(screen.getAllByTestId(/^product-row-/)).toHaveLength(2));
    act(() => row('SRV-EDGE-02').focus());
    await user.keyboard('{Enter}');
    await screen.findByRole('alertdialog');
    expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Discard' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(router.url).toBe('/catalog/4/edit?q=srv'));
    expect(writes(fn)).toHaveLength(0);
  });
});

describe('AC4 nothing to lose', () => {
  it('AC4: typed and cleared again, with Hardware picked again, opens Edit at once', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openNew();
    await user.type(skuInput(), 'abc');
    await user.clear(skuInput());
    await pickCategory(user, 2);
    await pickCategory(user, 1);
    await user.click(row('SRV-R740-01'));
    await waitFor(() => expect(router.url).toBe('/catalog/5/edit'));
    noDialog();
    expect(screen.queryByTestId('product-form-body')).not.toBeNull();
    expect(screen.getByRole('region', { name: 'Edit product' })).toBeInTheDocument();
  });

  it('AC4: a panel just opened, while categories are still loading, opens Edit at once', async () => {
    mockCatalogApi({ categories: 'pending' });
    const user = userEvent.setup();
    renderApp('/catalog/new');
    await screen.findByTestId('product-form');
    await screen.findByTestId('product-table');
    await user.click(row('SRV-R740-01'));
    await waitFor(() => expect(router.url).toBe('/catalog/5/edit'));
    noDialog();
  });

  it('AC4: after a successful save the form is reset and a row click opens Edit at once', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openNew();
    await user.type(skuInput(), 'tst-saved-01');
    await user.type(nameInput(), 'Saved server');
    await pickCategory(user, 2);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Product TST-SAVED-01 created');
    expect(skuInput()).toHaveValue('');
    await user.click(row('SRV-R740-01'));
    await waitFor(() => expect(router.url).toBe('/catalog/5/edit'));
    noDialog();
    expect(postCalls(fn)).toHaveLength(1);
  });

  it('AC4: the question does not come back after Cancel closed the panel and it was opened again', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openNew();
    await user.type(skuInput(), 'abc');
    await user.click(screen.getByTestId('form-cancel'));
    await waitFor(() => expect(screen.queryByTestId('product-form')).toBeNull());
    await user.click(screen.getByTestId('new-product'));
    await screen.findByTestId('product-form');
    expect(skuInput()).toHaveValue('');
    await user.click(row('SRV-R740-01'));
    await waitFor(() => expect(router.url).toBe('/catalog/5/edit'));
    noDialog();
  });
});

describe('AC1 after other events', () => {
  it('AC1: after a failed save the input is still unsaved, so a row click asks', async () => {
    const { fn } = mockCatalogApi({ onPost: () => new Response('{}', { status: 500 }) });
    const user = userEvent.setup();
    await openNew();
    await user.type(skuInput(), 'tst-fail-01');
    await user.type(nameInput(), 'Failing server');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByTestId('error-banner');
    await user.click(row('SRV-R740-01'));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(router.url).toBe('/catalog/new');
    expect(postCalls(fn)).toHaveLength(1);
  });

  it('AC1: browser Back with the dialog open closes it, and it does not come back on the next "New product"', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    renderApp('/catalog');
    await screen.findByTestId('product-table');
    await user.click(screen.getByTestId('new-product'));
    await screen.findByTestId('product-form');
    await user.type(skuInput(), 'tst-back-01');
    await user.click(row('SRV-R740-01'));
    await screen.findByRole('alertdialog');
    act(() => router.navigate?.(-1));
    await waitFor(() => noDialog());
    expect(router.url).toBe('/catalog');
    await user.click(screen.getByTestId('new-product'));
    await screen.findByTestId('product-form');
    noDialog();
    expect(skuInput()).toHaveValue('');
  });
});

describe('AC5 while saving', () => {
  it('AC5: a row click while the create request runs does nothing, and the form is still there when it finishes', async () => {
    let finish: (r: Response) => void = () => {};
    const { fn } = mockCatalogApi({ onPost: () => new Promise<Response>((resolve) => (finish = resolve)) });
    const user = userEvent.setup();
    await openNew();
    await user.type(skuInput(), 'tst-slow-01');
    await user.type(nameInput(), 'Slow server');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(postCalls(fn)).toHaveLength(1));
    await user.click(row('SRV-R740-01'));
    noDialog();
    expect(router.url).toBe('/catalog/new');
    expect(screen.getByTestId('product-form')).toBeInTheDocument();
    finish(
      new Response(
        JSON.stringify({ id: 11, sku: 'TST-SLOW-01', name: 'Slow server', category: { id: 1, name: 'Hardware' }, is_active: true, created_at: '', updated_at: '', deactivated_at: null }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    await screen.findByText('Product TST-SLOW-01 created');
    expect(router.url).toBe('/catalog/new');
    expect(postCalls(fn)).toHaveLength(1);
  });

  it('AC5: a click right after Save, before the form has re-rendered, does nothing either', async () => {
    const { fn } = mockCatalogApi({ onPost: () => new Promise<Response>(() => {}) });
    const user = userEvent.setup();
    await openNew();
    await user.type(skuInput(), 'tst-slow-01');
    await user.type(nameInput(), 'Slow server');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(row('SRV-R740-01'));
    noDialog();
    expect(router.url).toBe('/catalog/new');
    expect(postCalls(fn)).toHaveLength(1);
  });
});

describe('AC6 nothing is written', () => {
  it('AC6: asking, keeping and discarding send only GET requests', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openNew();
    await user.type(skuInput(), 'tst-draft-01');
    await user.click(row('SRV-R740-01'));
    await user.click(await screen.findByRole('button', { name: 'Keep editing' }));
    await waitFor(() => noDialog());
    await user.click(row('SRV-R740-01'));
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(router.url).toBe('/catalog/5/edit'));
    expect(writes(fn)).toHaveLength(0);
  });
});

describe('unchanged neighbours', () => {
  it('typing in the search box and "+ New product" while the panel is open keep working, with no dialog', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openNew();
    await user.type(skuInput(), 'abc');
    await user.type(screen.getByRole('searchbox', { name: 'Search products' }), 'srv');
    await waitFor(() => expect(router.url).toBe('/catalog/new?q=srv'));
    await user.click(screen.getByTestId('new-product'));
    await waitFor(() => expect(skuInput()).toHaveFocus());
    expect(skuInput()).toHaveValue('ABC');
    noDialog();
  });
});

describe('a11y and test ids', () => {
  const combos = [
    ['dark', 'compact'],
    ['dark', 'comfortable'],
    ['light', 'compact'],
    ['light', 'comfortable'],
  ] as const;

  it.each(combos)('the discard dialog has no axe violations in %s / %s', async (theme, density) => {
    mockCatalogApi();
    window.localStorage.setItem('cpq.theme', theme);
    window.localStorage.setItem('cpq.density', density);
    const user = userEvent.setup();
    await openNew();
    expect(document.documentElement.dataset.theme).toBe(theme);
    expect(document.documentElement.dataset.density).toBe(density);
    await user.type(skuInput(), 'tst-draft-01');
    await user.click(row('SRV-R740-01'));
    await screen.findByRole('alertdialog');
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('the dialog exposes its test ids', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openNew();
    await user.type(skuInput(), 'a');
    await user.click(row('SRV-R740-01'));
    await screen.findByRole('alertdialog');
    for (const id of ['confirm-overlay', 'confirm-dialog', 'confirm-title', 'confirm-text', 'confirm-actions', 'confirm-cancel', 'confirm-ok']) {
      expect(screen.getByTestId(id), id).toBeInTheDocument();
    }
    expect(screen.getByTestId('confirm-title')).toHaveTextContent('Discard the new product?');
    expect(screen.getByTestId('confirm-cancel')).toHaveTextContent('Keep editing');
    expect(screen.getByTestId('confirm-ok')).toHaveTextContent('Discard');
  });
});
