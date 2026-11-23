import * as stylex from '@stylexjs/stylex';
import { useMemo, useState } from 'react';
import { Cell, Column, Input, Row, SearchField, Table, TableBody, TableHeader, type SortDescriptor } from 'react-aria-components';
import type { Product } from '../data';
import { color, density, font, radius, space, type } from '../tokens.stylex';
import { Button } from './Button';
import { PrecisionValue } from './PrecisionValue';
import { ui } from './ui';

const rowMarker = stylex.defaultMarker();

const s = stylex.create({
  panel: { paddingTop: space.s14, paddingBottom: space.s8, paddingInline: space.s6 },
  head: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingInline: space.s12, paddingBottom: space.s10, gap: space.s12 },
  h1: { margin: 0, fontSize: type.h1, fontWeight: type.wXBold, letterSpacing: '-0.02em' },
  count: { color: color.textMuted, fontWeight: type.wSemi, fontSize: '14px' },
  tools: { display: 'flex', gap: space.s8 },
  search: {
    width: 200,
    height: density.controlHeight,
    backgroundColor: color.bg,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: color.border,
    borderRadius: radius.pill,
    color: color.text,
    paddingInline: space.s14,
    fontFamily: font.sans,
    fontSize: type.body,
    '::placeholder': { color: color.textMuted, opacity: 1 },
  },
  table: { width: '100%', tableLayout: 'fixed', borderCollapse: 'separate', borderSpacing: 0 },
  th: {
    height: density.headHeight,
    paddingInline: space.s12,
    textAlign: 'left',
    fontSize: type.caps,
    fontWeight: type.wBold,
    color: {
      default: color.textMuted,
      ':hover': color.text,
    },
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    cursor: 'pointer',
    userSelect: 'none',
    whiteSpace: 'nowrap',
    borderRadius: radius.row,
  },
  thSorted: { color: color.accentText },
  right: { textAlign: 'right' },
  arrow: { marginInlineStart: space.s4 },
  tr: {
    height: density.rowHeight,
  },
  td: {
    height: density.rowHeight,
    paddingInline: space.s12,
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderTopColor: color.divider,
    fontSize: type.body,
    backgroundColor: {
      default: 'transparent',
      [stylex.when.ancestor(':hover', rowMarker)]: color.rowHover,
    },
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  wSku: { width: 140 },
  wCat: { width: 112 },
  wPrice: { width: 112 },
  wCur: { width: 64 },
  wStatus: { width: 96 },
  cSku: { fontFamily: font.mono, fontSize: density.cellSize },
  cName: { fontWeight: type.wMedium },
  cCat: { color: color.textMuted },
  cPrice: { textAlign: 'right', fontFamily: font.mono, fontSize: density.cellSize, fontVariantNumeric: 'tabular-nums' },
  cCur: { fontFamily: font.mono, fontSize: type.caps, color: color.textMuted },
  badge: {
    display: 'inline-block',
    fontSize: type.caps,
    fontWeight: type.wBold,
    paddingBlock: space.s2,
    paddingInline: space.s10,
    borderRadius: radius.pill,
    lineHeight: 1.4,
  },
  badgeActive: { backgroundColor: color.accentSoft, color: color.onAccentSoft },
  badgeInactive: { backgroundColor: color.badgeNeutralBg, color: color.badgeNeutralText },
  empty: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: space.s8,
    paddingBlock: space.s36,
    textAlign: 'center',
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.tile,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: color.border,
    color: color.accentText,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: font.mono,
    fontSize: type.h2,
  },
  emptyTitle: { fontWeight: type.wXBold, fontSize: type.h3 },
  emptyText: { color: color.textMuted, fontSize: type.body, maxWidth: 360 },
});

const COLUMNS = [
  { id: 'sku', label: 'SKU', w: s.wSku, right: false },
  { id: 'name', label: 'Name', w: undefined, right: false },
  { id: 'category', label: 'Category', w: s.wCat, right: false },
  { id: 'price', label: 'Price', w: s.wPrice, right: true },
  { id: 'currency', label: 'Cur', w: s.wCur, right: false },
  { id: 'status', label: 'Status', w: s.wStatus, right: false },
] as const;

/** Sort helper only: orders formatted strings; no money is computed or displayed from this. */
function sortKey(p: Product, col: string): string | number {
  switch (col) {
    case 'price':
      return Number(p.price.replace(/,/g, ''));
    case 'status':
      return p.active ? 0 : 1;
    case 'name':
      return p.name.toLowerCase();
    case 'category':
      return p.category.toLowerCase();
    case 'currency':
      return p.currency;
    default:
      return p.sku;
  }
}

export function ProductTable({ products, onNew }: { products: readonly Product[]; onNew: () => void }) {
  const [sort, setSort] = useState<SortDescriptor>({ column: 'sku', direction: 'ascending' });
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q ? products.filter((p) => `${p.sku} ${p.name} ${p.category}`.toLowerCase().includes(q)) : [...products];
    const dir = sort.direction === 'ascending' ? 1 : -1;
    const col = String(sort.column);
    return filtered.sort((a, b) => {
      const ka = sortKey(a, col);
      const kb = sortKey(b, col);
      return (ka < kb ? -1 : ka > kb ? 1 : 0) * dir;
    });
  }, [products, query, sort]);

  return (
    <section aria-labelledby="products-title" data-testid="product-table-panel" {...stylex.props(ui.panel, s.panel)}>
      <div {...stylex.props(s.head)}>
        <h1 id="products-title" {...stylex.props(s.h1)}>
          Products <span {...stylex.props(s.count)} data-testid="product-count">{rows.length}</span>
        </h1>
        <div {...stylex.props(s.tools)}>
          <SearchField aria-label="Search products" value={query} onChange={setQuery}>
            <Input placeholder="Search products" data-testid="search" {...stylex.props(s.search, ui.focusRing)} />
          </SearchField>
          <Button variant="primary" onPress={onNew} data-testid="new-product">
            + New
          </Button>
        </div>
      </div>
      <Table aria-label="Products" sortDescriptor={sort} onSortChange={setSort} data-testid="product-table" {...stylex.props(s.table)}>
        <TableHeader>
          {COLUMNS.map((c) => (
            <Column key={c.id} id={c.id} isRowHeader={c.id === 'sku'} allowsSorting {...stylex.props(s.th, c.w, c.right && s.right, ui.focusRingInset)}>
              {({ sortDirection }) => (
                <span {...stylex.props(sortDirection && s.thSorted)}>
                  {c.label}
                  {sortDirection && (
                    <span aria-hidden="true" {...stylex.props(s.arrow)}>
                      {sortDirection === 'ascending' ? '↑' : '↓'}
                    </span>
                  )}
                </span>
              )}
            </Column>
          ))}
        </TableHeader>
        <TableBody
          items={rows}
          renderEmptyState={() => (
            <div {...stylex.props(s.empty)} data-testid="empty-state">
              <div aria-hidden="true" {...stylex.props(s.emptyIcon)}>
                {'∅'}
              </div>
              {query ? (
                <>
                  <span {...stylex.props(s.emptyTitle)}>No products match {'“'}{query}{'”'}</span>
                  <span {...stylex.props(s.emptyText)}>Check the spelling or search by SKU, name or category.</span>
                  <Button variant="secondary" onPress={() => setQuery('')}>
                    Clear search
                  </Button>
                </>
              ) : (
                <>
                  <span {...stylex.props(s.emptyTitle)}>No products yet</span>
                  <span {...stylex.props(s.emptyText)}>Products are the sellable items you price in a price book. Create the first one to get started.</span>
                  <Button variant="primary" onPress={onNew}>
                    + New product
                  </Button>
                </>
              )}
            </div>
          )}
        >
          {(p) => (
            <Row id={p.sku} {...stylex.props(rowMarker, s.tr, ui.focusRingInset)} data-testid="product-row">
              <Cell {...stylex.props(s.td, s.cSku, ui.focusRingInset)}>{p.sku}</Cell>
              <Cell {...stylex.props(s.td, s.cName, ui.focusRingInset)}>
                <span title={p.name}>{p.name}</span>
              </Cell>
              <Cell {...stylex.props(s.td, s.cCat, ui.focusRingInset)}>{p.category}</Cell>
              <Cell {...stylex.props(s.td, s.cPrice, ui.focusRingInset)}>
                <PrecisionValue exact={p.exact} currency={p.currency}>
                  {p.price}
                </PrecisionValue>
              </Cell>
              <Cell {...stylex.props(s.td, s.cCur, ui.focusRingInset)}>{p.currency}</Cell>
              <Cell {...stylex.props(s.td, ui.focusRingInset)}>
                <span {...stylex.props(s.badge, p.active ? s.badgeActive : s.badgeInactive)}>{p.active ? 'Active' : 'Inactive'}</span>
              </Cell>
            </Row>
          )}
        </TableBody>
      </Table>
    </section>
  );
}
