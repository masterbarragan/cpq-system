import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef } from 'react';
import { Cell, Column, Row, Table, TableBody, TableHeader } from 'react-aria-components';
import type { Product, ProductQuery, ProductSort, SortOrder } from '../../api/products';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/Badge';
import { StateBlock } from '../../components/StateBlock';
import { color, space } from '../../design/tokens.stylex';
import { ui } from '../../design/ui';
import { rowMarker, t } from './tableStyles';

const s = stylex.create({
  arrow: { marginInlineStart: space.s4, color: color.accentText },
});

const SORT_ORDER = { ascending: 'asc', descending: 'desc' } as const;
const COLUMNS: ReadonlyArray<{ id: ProductSort; label: string; width?: 'wSku' | 'wCat' | 'wStatus'; rowHeader?: boolean }> = [
  { id: 'sku', label: 'SKU', width: 'wSku', rowHeader: true },
  { id: 'name', label: 'Name' },
  { id: 'category', label: 'Category', width: 'wCat' },
  { id: 'status', label: 'Status', width: 'wStatus' },
];

interface Props {
  products: readonly Product[];
  query: ProductQuery;
  onSortChange: (sort: ProductSort, order: SortOrder) => void;
  onClearSearch: () => void;
  onNewProduct: () => void;
  /** The product whose edit panel is open: its row is marked. */
  editingId?: number | null;
  /** Click or Enter on a row: open its edit panel. */
  onOpen: (id: number) => void;
  /** True while a new query is loading and the previous rows are still shown. */
  busy?: boolean;
}

/** Product table (style guide 4.3). Sorting is requested from the API, rows are never re-ordered here. */
export function ProductTable({ products, query, onSortChange, onClearSearch, onNewProduct, onOpen, editingId = null, busy = false }: Props) {
  // RAC's Table does not forward aria-busy to the <table>, so set it on the element directly.
  const tableRef = useRef<HTMLTableElement>(null);
  useEffect(() => {
    tableRef.current?.setAttribute('aria-busy', String(busy));
  }, [busy]);
  // RAC does not forward aria-* to rows, so the edited row is exposed as current on the element directly, and again
  // when RAC rebuilds the rows (new data, sorting).
  useEffect(() => {
    const table = tableRef.current;
    if (!table) return;
    const apply = () => {
      table.querySelectorAll('[aria-current]').forEach((el) => el.removeAttribute('aria-current'));
      if (editingId !== null) table.querySelector(`[data-product-id="${editingId}"]`)?.setAttribute('aria-current', 'true');
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(table, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [editingId]);
  const hasSearch = query.q.trim() !== '';
  const hasFilters = hasSearch || query.status !== 'all';
  return (
    <Table
      aria-label="Products"
      ref={tableRef}
      data-testid="product-table"
      onRowAction={(key) => onOpen(Number(key))}
      sortDescriptor={{ column: query.sort, direction: query.order === 'asc' ? 'ascending' : 'descending' }}
      onSortChange={(d) => {
        const sort = COLUMNS.find((c) => c.id === d.column)?.id;
        if (sort) onSortChange(sort, SORT_ORDER[d.direction]);
      }}
      {...stylex.props(t.table)}
    >
      <TableHeader>
        {COLUMNS.map((c) => {
          const active = query.sort === c.id;
          return (
            <Column
              key={c.id}
              id={c.id}
              isRowHeader={c.rowHeader}
              allowsSorting
              data-testid={`col-${c.id}`}
              {...stylex.props(t.th, c.width && t[c.width], t.thSortable, active && t.thActive, ui.focusRingInset)}
            >
              {c.label}
              {active && (
                <span aria-hidden="true" data-testid={`col-${c.id}-arrow`} {...stylex.props(s.arrow)}>
                  {query.order === 'asc' ? '↑' : '↓'}
                </span>
              )}
            </Column>
          );
        })}
      </TableHeader>
      <TableBody
        items={products}
        dependencies={[editingId]}
        renderEmptyState={() =>
          hasFilters ? (
            <StateBlock
              data-testid="empty-state"
              title={hasSearch ? `No products match "${query.q.trim()}"` : 'No products match these filters'}
              text="Check the spelling or search by SKU, name or category."
            >
              <Button variant="secondary" data-testid="clear-search" onPress={onClearSearch}>
                Clear search
              </Button>
            </StateBlock>
          ) : (
            <StateBlock
              data-testid="empty-state"
              title="No products yet"
              text="Products you add to the catalog will appear here."
            >
              <Button variant="primary" data-testid="empty-new-product" onPress={onNewProduct}>
                + New product
              </Button>
            </StateBlock>
          )
        }
      >
        {(p) => {
          const editing = p.id === editingId;
          return (
            <Row id={p.id} data-testid={`product-row-${p.sku}`} data-product-id={p.id} {...stylex.props(rowMarker, t.tr, ui.focusRingInset)}>
              <Cell
                data-testid={`product-cell-${p.sku}-sku`}
                {...stylex.props(t.td, t.cSku, editing && t.tdEditing, editing && t.tdEditingFirst, editing && t.tdEditingText, ui.focusRingInset)}
              >
                {p.sku}
              </Cell>
              <Cell data-testid={`product-cell-${p.sku}-name`} {...stylex.props(t.td, t.cName, editing && t.tdEditing, ui.focusRingInset)}>
                <span title={p.name}>{p.name}</span>
              </Cell>
              <Cell data-testid={`product-cell-${p.sku}-category`} {...stylex.props(t.td, t.cCat, editing && t.tdEditing, ui.focusRingInset)}>
                {p.category.name}
              </Cell>
              <Cell data-testid={`product-cell-${p.sku}-status`} {...stylex.props(t.td, editing && t.tdEditing, ui.focusRingInset)}>
                <StatusBadge active={p.is_active} />
              </Cell>
            </Row>
          );
        }}
      </TableBody>
    </Table>
  );
}
