import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatChangeTime } from '../features/catalog/ProductHistory';
import { mockCatalogApi } from './catalogApi';
import { renderApp } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const AXE_OPTIONS = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  rules: { 'color-contrast': { enabled: false } },
};

const skuInput = () => screen.getByRole('textbox', { name: 'SKU' }) as HTMLInputElement;
const nameInput = () => screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement;
const entries = () => screen.queryAllByTestId('history-entry').map((e) => e.textContent ?? '');
const isChangesCall = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.filter((c) => String(c[0]) === '/api/products/5/changes').length;

async function openEdit(path = '/catalog/5/edit', sku = 'SRV-R740-01') {
  renderApp(path);
  await waitFor(() => expect(skuInput()).toHaveValue(sku));
}

const ENTRY = { pid: 5, id: 0, field: 'name', old_value: 'Old', new_value: 'New', changed_at: '2026-11-23T11:02:13Z' };

describe('AC7 History in the edit panel', () => {
  it('AC7: a product without entries shows the "History" heading and "No changes yet", and no list', async () => {
    mockCatalogApi();
    await openEdit();
    const heading = await screen.findByRole('heading', { level: 3, name: 'History' });
    expect(heading).toHaveAttribute('data-testid', 'history');
    expect(screen.getByRole('region', { name: 'History' })).toBeInTheDocument();
    expect(await screen.findByTestId('history-empty')).toHaveTextContent('No changes yet');
    expect(screen.queryByRole('list', { name: 'Change history' })).toBeNull();
  });

  it('AC7: entries are listed newest first as "<time> UTC" and "<Field>: <old> → <new>" with Status as Active / Inactive', async () => {
    const api = mockCatalogApi();
    api.changes.push(
      { ...ENTRY, id: 1, field: 'name', old_value: 'Rack Server R740, 128 GB', new_value: 'Rack Server R740xd, 128 GB' },
      { ...ENTRY, id: 2, field: 'category', old_value: 'Hardware', new_value: 'Storage' },
      { ...ENTRY, id: 3, field: 'sku', old_value: 'SRV-R740-01', new_value: 'SRV-R740-02', changed_at: '2026-11-23T11:05:00Z' },
      { ...ENTRY, id: 4, field: 'is_active', old_value: 'true', new_value: 'false', changed_at: '2026-11-23T12:30:00Z' },
      { ...ENTRY, id: 5, field: 'is_active', old_value: 'false', new_value: 'true', changed_at: '2026-11-23T12:31:00Z' },
      { ...ENTRY, id: 6, pid: 3, field: 'name', old_value: 'Other', new_value: 'Product' },
    );
    await openEdit();
    const list = await screen.findByRole('list', { name: 'Change history' });
    expect(list.tagName).toBe('OL');
    expect(list).toHaveAttribute('aria-label', 'Change history');
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    expect(entries()).toEqual([
      '2026-11-23 12:31 UTCStatus: Inactive → Active',
      '2026-11-23 12:30 UTCStatus: Active → Inactive',
      '2026-11-23 11:05 UTCSKU: SRV-R740-01 → SRV-R740-02',
      '2026-11-23 11:02 UTCCategory: Hardware → Storage',
      '2026-11-23 11:02 UTCName: Rack Server R740, 128 GB → Rack Server R740xd, 128 GB',
    ]);
    expect(screen.queryByTestId('history-empty')).toBeNull();
  });

  it('AC7: long values are shown in full, not truncated', async () => {
    const long = 'ERP Suite Enterprise License (per named user, annual) with the extended support add-on and training'.slice(0, 100);
    const api = mockCatalogApi();
    api.changes.push({ ...ENTRY, id: 1, old_value: long, new_value: `${long} X` });
    await openEdit();
    await screen.findByTestId('history-list');
    expect(screen.getByTestId('history-text-1')).toHaveTextContent(`Name: ${long} → ${long} X`);
  });

  it('AC7: the time is cut from the UTC string with no local time-zone shift (near midnight)', () => {
    expect(formatChangeTime('2026-11-23T23:59:30Z')).toBe('2026-11-23 23:59 UTC');
    expect(formatChangeTime('2026-11-24T00:00:00Z')).toBe('2026-11-24 00:00 UTC');
    expect(formatChangeTime('2026-12-31T23:59:59.999Z')).toBe('2026-12-31 23:59 UTC');
  });

  it('AC7: a timestamp near midnight renders on screen exactly as sent', async () => {
    const api = mockCatalogApi();
    api.changes.push({ ...ENTRY, id: 1, changed_at: '2026-11-23T23:59:30Z' }, { ...ENTRY, id: 2, changed_at: '2026-11-24T00:00:05Z' });
    await openEdit();
    await screen.findByTestId('history-list');
    expect(screen.getByTestId('history-time-1')).toHaveTextContent('2026-11-23 23:59 UTC');
    expect(screen.getByTestId('history-time-2')).toHaveTextContent('2026-11-24 00:00 UTC');
  });

  it('AC7: loading shows 3 skeleton lines, a load error shows "Could not load history" and Retry loads it', async () => {
    let failures = 1;
    const api = mockCatalogApi({
      onProduct: (c) => {
        if (c.path !== '/api/products/5/changes') return undefined;
        if (failures-- > 0) return new Response('boom', { status: 500 });
        return undefined;
      },
    });
    api.changes.push({ ...ENTRY, id: 1 });
    const user = userEvent.setup();
    await openEdit();
    expect(screen.getByTestId('history-loading')).toBeInTheDocument();
    expect(screen.getAllByTestId(/^history-skeleton-\d$/)).toHaveLength(3);
    const alert = await screen.findByTestId('history-error');
    expect(alert).toHaveAttribute('role', 'alert');
    expect(alert).toHaveTextContent('Could not load history');
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    await screen.findByTestId('history-list');
    expect(screen.queryByTestId('history-error')).toBeNull();
    expect(entries()).toHaveLength(1);
  });
});

describe('AC8 History refreshes', () => {
  it('AC8: after a successful Save the new entries appear at the top without a reload', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openEdit();
    await screen.findByTestId('history-empty');
    await user.clear(nameInput());
    await user.type(nameInput(), 'Rack Server R740, 2x Xeon Silver, 256 GB');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByTestId('saved-banner');
    await waitFor(() => expect(entries()).toHaveLength(1));
    expect(entries()[0]).toMatch(/UTC\s*Name: Rack Server R740, 2x Xeon Silver, 128 GB → Rack Server R740, 2x Xeon Silver, 256 GB$/);
    expect(screen.queryByTestId('history-empty')).toBeNull();
    expect(isChangesCall(fn)).toBe(2);
  });

  it('AC8: Deactivate (confirmed) and Reactivate each add a "Status" entry at the top', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openEdit();
    await screen.findByTestId('history-empty');
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(entries()).toHaveLength(1));
    expect(entries()[0]).toMatch(/UTC\s*Status: Active → Inactive$/);
    await user.click(await screen.findByRole('button', { name: 'Reactivate' }));
    await waitFor(() => expect(entries()).toHaveLength(2));
    expect(entries()[0]).toMatch(/UTC\s*Status: Inactive → Active$/);
    expect(entries()[1]).toMatch(/UTC\s*Status: Active → Inactive$/);
  });

  it('AC8: a SKU change adds "SKU: old → new" at the top, above earlier entries', async () => {
    mockCatalogApi();
    const user = userEvent.setup();
    await openEdit();
    await screen.findByTestId('history-empty');
    await user.clear(nameInput());
    await user.type(nameInput(), 'Rack Server');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(entries()).toHaveLength(1));
    await user.clear(skuInput());
    await user.type(skuInput(), 'srv-r740-02');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(entries()).toHaveLength(2));
    expect(entries()[0]).toMatch(/UTC\s*SKU: SRV-R740-01 → SRV-R740-02$/);
    expect(entries()[1]).toMatch(/UTC\s*Name: /);
  });

  it('AC8: a cancelled deactivation dialog and a failed save (409) add nothing and do not re-read the history', async () => {
    const { fn } = mockCatalogApi();
    const user = userEvent.setup();
    await openEdit();
    await screen.findByTestId('history-empty');
    const before = isChangesCall(fn);
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    await user.clear(skuInput());
    await user.type(skuInput(), 'UPS-3KVA-RM');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByTestId('error-banner');
    expect(screen.getByTestId('history-empty')).toBeInTheDocument();
    expect(entries()).toHaveLength(0);
    expect(isChangesCall(fn)).toBe(before);
  });
});

describe('AC9 History accessibility', () => {
  it('AC9: the list is an ordered list named "Change history" and no History element is a Tab stop', async () => {
    const api = mockCatalogApi();
    api.changes.push({ ...ENTRY, id: 1 }, { ...ENTRY, id: 2, field: 'sku', old_value: 'A-1', new_value: 'B-2' });
    await openEdit();
    const list = await screen.findByRole('list', { name: 'Change history' });
    const section = screen.getByTestId('history-section');
    const stops = [list, ...within(section).getAllByRole('listitem')].filter((el) => el.hasAttribute('tabindex') || el.tabIndex >= 0);
    expect(stops).toHaveLength(0);
    expect(section.querySelectorAll('a, button, input, [tabindex]')).toHaveLength(0);
  });

  it('AC9: axe reports no violations with History empty', async () => {
    mockCatalogApi();
    const { container } = renderApp('/catalog/5/edit');
    await screen.findByTestId('history-empty');
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('AC9: axe reports no violations with History filled', async () => {
    const api = mockCatalogApi();
    api.changes.push(
      { ...ENTRY, id: 1 },
      { ...ENTRY, id: 2, field: 'is_active', old_value: 'true', new_value: 'false', changed_at: '2026-11-23T12:30:00Z' },
    );
    const { container } = renderApp('/catalog/5/edit');
    await screen.findByTestId('history-list');
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });

  it('AC9: axe reports no violations while History shows its error', async () => {
    mockCatalogApi({ onProduct: (c) => (c.path === '/api/products/5/changes' ? new Response('boom', { status: 500 }) : undefined) });
    const { container } = renderApp('/catalog/5/edit');
    await screen.findByTestId('history-error');
    expect(await axe(container, AXE_OPTIONS)).toHaveNoViolations();
  });
});

describe('History test ids', () => {
  it('the section, heading, list, entries and their parts expose their ids', async () => {
    const api = mockCatalogApi();
    api.changes.push({ ...ENTRY, id: 7 });
    await openEdit();
    await screen.findByTestId('history-list');
    for (const id of ['history-section', 'history', 'history-list', 'history-entry', 'history-time-7', 'history-text-7', 'history-old-7', 'history-new-7']) {
      expect(screen.getByTestId(id), id).toBeInTheDocument();
    }
  });
});
