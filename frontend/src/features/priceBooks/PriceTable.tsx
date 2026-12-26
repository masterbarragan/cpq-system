import * as stylex from '@stylexjs/stylex';
import { useRef } from 'react';
import { Cell, Column, Row, Table, TableBody, TableHeader } from 'react-aria-components';
import type { Price } from '../../api/priceBooks';
import { StatusBadge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Money } from '../../components/Money';
import { StateBlock } from '../../components/StateBlock';
import { useStaticAscending } from '../../components/useStaticAscending';
import { color, density, space, type } from '../../design/tokens.stylex';
import { ui } from '../../design/ui';
import type { SkeletonColumn } from '../catalog/LoadingTable';
import { rowMarker, t } from '../catalog/tableStyles';

const s = stylex.create({
  arrow: { marginInlineStart: space.s4, color: color.accentText },
  // Wraps: beside the open panel the note moves under the name instead of squeezing it away.
  product: { display: 'flex', flexWrap: 'wrap', minWidth: 0 },
  name: { maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' },
  inactive: { flexShrink: 0, whiteSpace: 'pre', color: color.textMuted, fontWeight: type.wRegular },
  // Not clipped: the focus ring of a precision trigger reaches past a compact row.
  price: { textAlign: 'right', fontSize: density.cellSize, overflow: 'visible' },
  currency: { fontSize: type.caps, color: color.textMuted },
});

export const PRICE_SKELETON: readonly SkeletonColumn[] = [
  { label: 'SKU', header: 'wSku', skeleton: 'skelSku' },
  { label: 'Product', skeleton: 'skelName' },
  { label: 'List price', header: 'wPriceWide', skeleton: 'skelPrice', alignRight: true },
  { label: 'Cur', header: 'wCurrency', skeleton: 'skelStatus' },
  { label: 'Status', header: 'wStatus', skeleton: 'skelStatus' },
];

interface Props {
  prices: readonly Price[];
  /** Decimals per currency code, from `GET /api/currencies`. */
  minorUnits: ReadonlyMap<string, number>;
  /** The empty state's "+ Add price" (slice 018). */
  onAddPrice: () => void;
}

/** The prices of one book (style guide 4.3), in the API's order (SKU, then currency): no sorting, no row action. */
export function PriceTable({ prices, minorUnits, onAddPrice }: Props) {
  const tableRef = useRef<HTMLTableElement>(null);
  useStaticAscending(tableRef, 'price-col-sku');
  return (
    <Table aria-label="Prices" ref={tableRef} data-testid="price-table" {...stylex.props(t.table)}>
      <TableHeader>
        <Column id="sku" isRowHeader data-testid="price-col-sku" {...stylex.props(t.th, t.wSku, ui.focusRingInset)}>
          SKU
          <span aria-hidden="true" data-testid="price-col-sku-arrow" {...stylex.props(s.arrow)}>
            ↑
          </span>
        </Column>
        <Column id="product" data-testid="price-col-product" {...stylex.props(t.th, ui.focusRingInset)}>
          Product
        </Column>
        <Column id="list_price" data-testid="price-col-list-price" {...stylex.props(t.th, t.thRight, t.wPriceWide, ui.focusRingInset)}>
          List price
        </Column>
        <Column id="currency" data-testid="price-col-currency" {...stylex.props(t.th, t.wCurrency, ui.focusRingInset)}>
          Cur
        </Column>
        <Column id="status" data-testid="price-col-status" {...stylex.props(t.th, t.wStatus, ui.focusRingInset)}>
          Status
        </Column>
      </TableHeader>
      <TableBody
        items={prices}
        dependencies={[minorUnits]}
        renderEmptyState={() => (
          <StateBlock data-testid="empty-state" title="No prices yet" text="Prices you add to this price book will appear here.">
            <Button variant="primary" data-testid="empty-add-price" onPress={onAddPrice}>
              + Add price
            </Button>
          </StateBlock>
        )}
      >
        {(p) => (
          <Row id={p.id} data-testid={`price-row-${p.id}`} {...stylex.props(rowMarker, t.tr, ui.focusRingInset)}>
            <Cell data-testid={`price-cell-${p.id}-sku`} {...stylex.props(t.td, t.cSku, ui.focusRingInset)}>
              {p.product.sku}
            </Cell>
            <Cell
              data-testid={`price-cell-${p.id}-product`}
              textValue={p.product.is_active ? p.product.name : `${p.product.name} · inactive product`}
              {...stylex.props(t.td, t.cName, ui.focusRingInset)}
            >
              <span {...stylex.props(s.product)}>
                <span title={p.product.name} data-testid={`price-product-name-${p.id}`} {...stylex.props(s.name)}>
                  {p.product.name}
                </span>
                {!p.product.is_active && (
                  <span data-testid={`price-product-inactive-${p.id}`} {...stylex.props(s.inactive)}>
                    {' · inactive product'}
                  </span>
                )}
              </span>
            </Cell>
            <Cell data-testid={`price-cell-${p.id}-list-price`} textValue={p.list_price} {...stylex.props(t.td, ui.mono, s.price, ui.focusRingInset)}>
              <Money value={p.list_price} currency={p.currency} minorUnits={minorUnits.get(p.currency)} />
            </Cell>
            <Cell data-testid={`price-cell-${p.id}-currency`} {...stylex.props(t.td, ui.mono, s.currency, ui.focusRingInset)}>
              {p.currency}
            </Cell>
            <Cell data-testid={`price-cell-${p.id}-status`} textValue={p.is_active ? 'Active' : 'Inactive'} {...stylex.props(t.td, ui.focusRingInset)}>
              <StatusBadge active={p.is_active} />
            </Cell>
          </Row>
        )}
      </TableBody>
    </Table>
  );
}
