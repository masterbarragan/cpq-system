import * as stylex from '@stylexjs/stylex';
import { useRef } from 'react';
import { Cell, Column, Row, Table, TableBody, TableHeader } from 'react-aria-components';
import type { PriceBook, PriceBookValidity } from '../../api/priceBooks';
import { StatusBadge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { StateBlock } from '../../components/StateBlock';
import { useStaticAscending } from '../../components/useStaticAscending';
import { color, density, space } from '../../design/tokens.stylex';
import { ui } from '../../design/ui';
import type { SkeletonColumn } from '../catalog/LoadingTable';
import { rowMarker, t } from '../catalog/tableStyles';

const s = stylex.create({
  arrow: { marginInlineStart: space.s4, color: color.accentText },
  date: { fontSize: density.cellSize },
  openEnded: { color: color.textMuted },
});

interface Props {
  priceBooks: readonly PriceBook[];
  onOpen: (id: number) => void;
  onNewPriceBook: () => void;
}

export const VALIDITY_LABEL: Record<PriceBookValidity, string> = { current: 'Current', upcoming: 'Upcoming', expired: 'Expired' };

export const PRICE_BOOK_SKELETON: readonly SkeletonColumn[] = [
  { label: 'Name', skeleton: 'skelName' },
  { label: 'Valid from', header: 'wDate', skeleton: 'skelDate' },
  { label: 'Valid to', header: 'wDate', skeleton: 'skelDate' },
  { label: 'Validity', header: 'wStatus', skeleton: 'skelStatus' },
  { label: 'Status', header: 'wStatus', skeleton: 'skelStatus' },
  { label: 'Prices', header: 'wCount', skeleton: 'skelCount', alignRight: true },
];

/**
 * Price book table (style guide 4.3, fixed order by name): static "↑", no sorting. One Tab stop (grid); a click or
 * Enter on a row opens the book.
 */
export function PriceBookTable({ priceBooks, onOpen, onNewPriceBook }: Props) {
  const tableRef = useRef<HTMLTableElement>(null);
  useStaticAscending(tableRef, 'price-book-col-name');
  return (
    <Table aria-label="Price books" ref={tableRef} data-testid="price-book-table" onRowAction={(key) => onOpen(Number(key))} {...stylex.props(t.table)}>
      <TableHeader>
        <Column id="name" isRowHeader data-testid="price-book-col-name" {...stylex.props(t.th, ui.focusRingInset)}>
          Name
          <span aria-hidden="true" data-testid="price-book-col-name-arrow" {...stylex.props(s.arrow)}>
            ↑
          </span>
        </Column>
        <Column id="valid_from" data-testid="price-book-col-valid-from" {...stylex.props(t.th, t.wDate, ui.focusRingInset)}>
          Valid from
        </Column>
        <Column id="valid_to" data-testid="price-book-col-valid-to" {...stylex.props(t.th, t.wDate, ui.focusRingInset)}>
          Valid to
        </Column>
        <Column id="validity" data-testid="price-book-col-validity" {...stylex.props(t.th, t.wStatus, ui.focusRingInset)}>
          Validity
        </Column>
        <Column id="status" data-testid="price-book-col-status" {...stylex.props(t.th, t.wStatus, ui.focusRingInset)}>
          Status
        </Column>
        <Column id="prices" data-testid="price-book-col-prices" {...stylex.props(t.th, t.thRight, t.wCount, ui.focusRingInset)}>
          Prices
        </Column>
      </TableHeader>
      <TableBody
        items={priceBooks}
        renderEmptyState={() => (
          <StateBlock data-testid="empty-state" title="No price books yet" text="Price books you create will appear here.">
            <Button variant="primary" data-testid="empty-new-price-book" onPress={onNewPriceBook}>
              + New price book
            </Button>
          </StateBlock>
        )}
      >
        {(b) => (
          <Row id={b.id} data-testid={`price-book-row-${b.id}`} {...stylex.props(rowMarker, t.tr, ui.focusRingInset)}>
            <Cell data-testid={`price-book-cell-${b.id}-name`} {...stylex.props(t.td, t.cName, ui.focusRingInset)}>
              <span title={b.name}>{b.name}</span>
            </Cell>
            <Cell data-testid={`price-book-cell-${b.id}-valid-from`} {...stylex.props(t.td, ui.mono, s.date, ui.focusRingInset)}>
              {b.valid_from}
            </Cell>
            <Cell
              data-testid={`price-book-cell-${b.id}-valid-to`}
              {...stylex.props(t.td, b.valid_to === null ? s.openEnded : [ui.mono, s.date], ui.focusRingInset)}
            >
              {b.valid_to ?? 'Open-ended'}
            </Cell>
            <Cell data-testid={`price-book-cell-${b.id}-validity`} {...stylex.props(t.td, ui.focusRingInset)}>
              {VALIDITY_LABEL[b.validity]}
            </Cell>
            <Cell data-testid={`price-book-cell-${b.id}-status`} {...stylex.props(t.td, ui.focusRingInset)}>
              <StatusBadge active={b.is_active} />
            </Cell>
            <Cell data-testid={`price-book-cell-${b.id}-prices`} {...stylex.props(t.td, t.cCount, ui.focusRingInset)}>
              {b.price_count}
            </Cell>
          </Row>
        )}
      </TableBody>
    </Table>
  );
}
