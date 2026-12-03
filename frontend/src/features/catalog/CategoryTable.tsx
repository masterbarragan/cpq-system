import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef } from 'react';
import { Cell, Column, Row, Table, TableBody, TableHeader } from 'react-aria-components';
import type { Category } from '../../api/categories';
import { StatusBadge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { StateBlock } from '../../components/StateBlock';
import { color, space } from '../../design/tokens.stylex';
import { ui } from '../../design/ui';
import { rowMarker, t } from './tableStyles';

const s = stylex.create({
  arrow: { marginInlineStart: space.s4, color: color.accentText },
});

interface Props {
  categories: readonly Category[];
  /** The category whose edit panel is open: its row is marked. */
  editingId: number | null;
  onOpen: (id: number) => void;
  onNewCategory: () => void;
}

/**
 * Category table (style guide 4.3): fixed order by name, so a static "↑" and no sorting. One Tab stop (grid);
 * Enter or a click on a row opens its edit panel.
 */
export function CategoryTable({ categories, editingId, onOpen, onNewCategory }: Props) {
  const tableRef = useRef<HTMLTableElement>(null);
  // RAC does not forward aria-* to rows and headers, so these are set on the elements directly: the edited row is
  // exposed as current, and the fixed order is announced as ascending (the arrow itself is aria-hidden).
  useEffect(() => {
    const table = tableRef.current;
    if (!table) return;
    const apply = () => {
      table.querySelectorAll('[aria-current]').forEach((el) => el.removeAttribute('aria-current'));
      if (editingId !== null) table.querySelector(`[data-testid="category-row-${editingId}"]`)?.setAttribute('aria-current', 'true');
      table.querySelector('[data-testid="category-col-name"]')?.setAttribute('aria-sort', 'ascending');
    };
    apply();
    // RAC builds its rows after this component renders, and rebuilds them when the data changes: re-apply then.
    const observer = new MutationObserver(apply);
    observer.observe(table, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [editingId]);
  return (
    <Table aria-label="Categories" ref={tableRef} data-testid="category-table" onRowAction={(key) => onOpen(Number(key))} {...stylex.props(t.table)}>
      <TableHeader>
        <Column id="name" isRowHeader data-testid="category-col-name" {...stylex.props(t.th, ui.focusRingInset)}>
          Name
          <span aria-hidden="true" data-testid="category-col-name-arrow" {...stylex.props(s.arrow)}>
            ↑
          </span>
        </Column>
        <Column id="products" data-testid="category-col-products" {...stylex.props(t.th, t.thRight, t.wCount, ui.focusRingInset)}>
          Products
        </Column>
        <Column id="status" data-testid="category-col-status" {...stylex.props(t.th, t.wStatus, ui.focusRingInset)}>
          Status
        </Column>
      </TableHeader>
      <TableBody
        items={categories}
        dependencies={[editingId]}
        renderEmptyState={() => (
          <StateBlock data-testid="empty-state" title="No categories yet" text="Categories you add will group your products here.">
            <Button variant="primary" data-testid="empty-new-category" onPress={onNewCategory}>
              + New category
            </Button>
          </StateBlock>
        )}
      >
        {(c) => {
          const editing = c.id === editingId;
          return (
            <Row id={c.id} data-testid={`category-row-${c.id}`} {...stylex.props(rowMarker, t.tr, ui.focusRingInset)}>
              <Cell data-testid={`category-cell-${c.id}-name`} {...stylex.props(t.td, t.cName, editing && t.tdEditing, editing && t.tdEditingFirst, ui.focusRingInset)}>
                <span title={c.name}>{c.name}</span>
              </Cell>
              <Cell data-testid={`category-cell-${c.id}-products`} {...stylex.props(t.td, t.cCount, editing && t.tdEditing, ui.focusRingInset)}>
                {c.product_count}
              </Cell>
              <Cell data-testid={`category-cell-${c.id}-status`} {...stylex.props(t.td, editing && t.tdEditing, ui.focusRingInset)}>
                <StatusBadge active={c.is_active} />
              </Cell>
            </Row>
          );
        }}
      </TableBody>
    </Table>
  );
}
