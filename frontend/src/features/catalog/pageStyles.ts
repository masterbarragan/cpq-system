import * as stylex from '@stylexjs/stylex';
import { color, size, space, type } from '../../design/tokens.stylex';

/** Layout shared by the Products, Categories and Price books pages: table column, optional side panel, heading row. */
export const pg = stylex.create({
  layout: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: space.s18 },
  tableCol: { flexGrow: 1, flexShrink: 1, flexBasis: `calc(${size.formPanel} * 1.5)`, minWidth: 0 },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space.s10, paddingInline: space.s12, paddingBottom: space.s10 },
  h1: { margin: 0, fontSize: type.h1, fontWeight: type.wXBold, letterSpacing: '-0.02em' },
  count: { color: color.textMuted, fontWeight: type.wSemi, fontSize: type.count },
  bar: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space.s10, marginInlineStart: 'auto' },
});
