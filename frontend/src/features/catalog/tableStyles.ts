import * as stylex from '@stylexjs/stylex';
import { color, density, font, radius, size, space, type } from '../../design/tokens.stylex';

export const rowMarker = stylex.defaultMarker();

export const t = stylex.create({
  table: { width: '100%', tableLayout: 'fixed', borderCollapse: 'separate', borderSpacing: 0 },
  th: {
    height: density.headHeight,
    paddingInline: space.s12,
    textAlign: 'left',
    fontSize: type.caps,
    fontWeight: type.wBold,
    color: color.textMuted,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    userSelect: 'none',
    whiteSpace: 'nowrap',
    borderRadius: radius.row,
  },
  thSortable: {
    cursor: 'pointer',
    color: { default: color.textMuted, ':hover': color.text },
  },
  thActive: { color: color.accentText },
  tr: { height: density.rowHeight },
  td: {
    height: density.rowHeight,
    paddingInline: space.s12,
    borderTopWidth: size.border,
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
  wSku: { width: size.colSku },
  wCat: { width: size.colCategory },
  wStatus: { width: size.colStatus },
  cSku: { fontFamily: font.mono, fontVariantNumeric: 'tabular-nums', fontSize: density.cellSize },
  cName: { fontWeight: type.wMedium },
  cCat: { color: color.textMuted },
  skel: {
    display: 'block',
    height: space.s10,
    borderRadius: radius.badge,
    backgroundColor: color.surfaceDisabled,
  },
  skelSku: { width: '80%' },
  skelName: { width: '60%' },
  skelCat: { width: '70%' },
  skelStatus: { width: '60%' },
});
