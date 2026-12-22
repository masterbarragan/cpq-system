import * as stylex from '@stylexjs/stylex';
import { ui } from '../../design/ui';
import { t } from './tableStyles';

const ROWS = [0, 1, 2, 3, 4, 5, 6, 7];

export interface SkeletonColumn {
  label: string;
  header?: 'wSku' | 'wCat' | 'wStatus' | 'wCount' | 'wDate' | 'wCurrency' | 'wPriceWide';
  skeleton: 'skelSku' | 'skelName' | 'skelCat' | 'skelStatus' | 'skelCount' | 'skelDate' | 'skelPrice';
  alignRight?: boolean;
}

const PRODUCT_COLUMNS: readonly SkeletonColumn[] = [
  { label: 'SKU', header: 'wSku', skeleton: 'skelSku' },
  { label: 'Name', skeleton: 'skelName' },
  { label: 'Category', header: 'wCat', skeleton: 'skelCat' },
  { label: 'Status', header: 'wStatus', skeleton: 'skelStatus' },
];

export const CATEGORY_COLUMNS: readonly SkeletonColumn[] = [
  { label: 'Name', skeleton: 'skelName' },
  { label: 'Products', header: 'wCount', skeleton: 'skelCount', alignRight: true },
  { label: 'Status', header: 'wStatus', skeleton: 'skelStatus' },
];

/** Skeleton rows at row height (style guide 4.10). The visual table is hidden from AT; a status line announces loading. */
export function LoadingTable({ label = 'Loading products', columns = PRODUCT_COLUMNS }: { label?: string; columns?: readonly SkeletonColumn[] }) {
  return (
    <div data-testid="loading" aria-busy="true">
      <span role="status" data-testid="loading-status" {...stylex.props(ui.srOnly)}>
        {label}
      </span>
      <table aria-hidden="true" data-testid="loading-table" {...stylex.props(t.table)}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.label} {...stylex.props(t.th, c.header && t[c.header], c.alignRight && t.thRight)}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r} {...stylex.props(t.tr)}>
              {columns.map((c) => (
                <td key={c.label} {...stylex.props(t.td)}>
                  <span {...stylex.props(t.skel, t[c.skeleton])} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
