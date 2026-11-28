import * as stylex from '@stylexjs/stylex';
import { ui } from '../../design/ui';
import { t } from './tableStyles';

const ROWS = [0, 1, 2, 3, 4, 5, 6, 7];

/** Skeleton rows at row height (style guide 4.10). The visual table is hidden from AT; a status line announces loading. */
export function LoadingTable() {
  return (
    <div data-testid="loading" aria-busy="true">
      <span role="status" data-testid="loading-status" {...stylex.props(ui.srOnly)}>
        Loading products
      </span>
      <table aria-hidden="true" data-testid="loading-table" {...stylex.props(t.table)}>
        <thead>
          <tr>
            <th {...stylex.props(t.th, t.wSku)}>SKU</th>
            <th {...stylex.props(t.th)}>Name</th>
            <th {...stylex.props(t.th, t.wCat)}>Category</th>
            <th {...stylex.props(t.th, t.wStatus)}>Status</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r} {...stylex.props(t.tr)}>
              <td {...stylex.props(t.td)}>
                <span {...stylex.props(t.skel, t.skelSku)} />
              </td>
              <td {...stylex.props(t.td)}>
                <span {...stylex.props(t.skel, t.skelName)} />
              </td>
              <td {...stylex.props(t.td)}>
                <span {...stylex.props(t.skel, t.skelCat)} />
              </td>
              <td {...stylex.props(t.td)}>
                <span {...stylex.props(t.skel, t.skelStatus)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
