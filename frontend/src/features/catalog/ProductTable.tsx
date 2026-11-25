import * as stylex from '@stylexjs/stylex';
import { Cell, Column, Row, Table, TableBody, TableHeader } from 'react-aria-components';
import type { Product } from '../../api/products';
import { StatusBadge } from '../../components/Badge';
import { StateBlock } from '../../components/StateBlock';
import { color, space } from '../../design/tokens.stylex';
import { ui } from '../../design/ui';
import { rowMarker, t } from './tableStyles';

const s = stylex.create({
  arrow: { marginInlineStart: space.s4, color: color.accentText },
});

/** Read-only product table (style guide 4.3). Order is fixed by the API (SKU ascending); headers are not sortable yet. */
export function ProductTable({ products }: { products: readonly Product[] }) {
  return (
    <Table aria-label="Products" data-testid="product-table" {...stylex.props(t.table)}>
      <TableHeader>
        <Column id="sku" isRowHeader {...stylex.props(t.th, t.wSku, ui.focusRingInset)}>
          SKU
          <span aria-hidden="true" {...stylex.props(s.arrow)}>
            {'↑'}
          </span>
        </Column>
        <Column id="name" {...stylex.props(t.th, ui.focusRingInset)}>
          Name
        </Column>
        <Column id="category" {...stylex.props(t.th, t.wCat, ui.focusRingInset)}>
          Category
        </Column>
        <Column id="status" {...stylex.props(t.th, t.wStatus, ui.focusRingInset)}>
          Status
        </Column>
      </TableHeader>
      <TableBody
        items={products}
        renderEmptyState={() => (
          <StateBlock
            data-testid="empty-state"
            title="No products yet"
            text="Products you add to the catalog will appear here."
          />
        )}
      >
        {(p) => (
          <Row id={p.id} data-testid="product-row" {...stylex.props(rowMarker, t.tr, ui.focusRingInset)}>
            <Cell {...stylex.props(t.td, t.cSku, ui.focusRingInset)}>{p.sku}</Cell>
            <Cell {...stylex.props(t.td, t.cName, ui.focusRingInset)}>
              <span title={p.name}>{p.name}</span>
            </Cell>
            <Cell {...stylex.props(t.td, t.cCat, ui.focusRingInset)}>{p.category.name}</Cell>
            <Cell {...stylex.props(t.td, ui.focusRingInset)}>
              <StatusBadge active={p.is_active} />
            </Cell>
          </Row>
        )}
      </TableBody>
    </Table>
  );
}
