import * as stylex from '@stylexjs/stylex';
import { color, density, font, radius, size, space, type } from './tokens.stylex';

/** Shared style fragments (focus ring, visually-hidden, mono numerals, panel). */
export const ui = stylex.create({
  focusRing: {
    outline: `${size.borderStrong} solid transparent`, // visible in forced-colors mode
    boxShadow: {
      default: null,
      ':focus-visible': `0 0 0 3px ${color.bg}, 0 0 0 5px ${color.focusRing}`,
    },
  },
  focusRingOn: {
    boxShadow: `0 0 0 3px ${color.bg}, 0 0 0 5px ${color.focusRing}`,
  },
  focusRingInset: {
    outline: {
      default: 'none',
      ':focus-visible': `${size.borderStrong} solid ${color.focusRing}`,
    },
    outlineOffset: `calc(${size.borderStrong} * -1)`,
  },
  srOnly: {
    position: 'absolute',
    width: size.border,
    height: size.border,
    margin: `calc(${size.border} * -1)`,
    padding: 0,
    overflow: 'hidden',
    clip: 'rect(0 0 0 0)',
    whiteSpace: 'nowrap',
    borderWidth: 0,
  },
  mono: {
    fontFamily: font.mono,
    fontVariantNumeric: 'tabular-nums',
  },
  panel: {
    backgroundColor: color.surface,
    borderRadius: radius.panel,
    boxShadow: color.panelShadow,
  },
});

export const btn = stylex.create({
  base: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s6,
    borderRadius: radius.pill,
    borderWidth: size.border,
    borderStyle: 'solid',
    fontFamily: font.sans,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  toolbar: { height: density.controlHeight, paddingInline: space.s16, fontSize: type.body },
  field: { height: density.fieldHeight, paddingInline: space.s16, fontSize: type.body },
  chip: { paddingBlock: space.s6, paddingInline: space.s12, fontSize: type.small, fontWeight: type.wSemi, minHeight: size.target },
  primary: {
    backgroundColor: color.accent,
    color: color.onAccent,
    borderColor: color.accent,
    fontWeight: type.wBold,
    filter: { default: null, ':hover': 'brightness(1.08)' },
  },
  secondary: {
    backgroundColor: 'transparent',
    color: color.text,
    borderColor: color.borderControl,
    fontWeight: type.wSemi,
    backgroundImage: {
      default: null,
      ':hover': `linear-gradient(${color.rowHover}, ${color.rowHover})`,
    },
  },
  surface: {
    backgroundColor: color.surface,
    color: color.text,
    borderColor: color.borderControl,
    backgroundImage: {
      default: null,
      ':hover': `linear-gradient(${color.rowHover}, ${color.rowHover})`,
    },
  },
  disabled: {
    backgroundColor: color.surfaceDisabled,
    backgroundImage: 'none',
    color: color.textMuted,
    borderColor: color.divider,
    filter: 'none',
    cursor: 'default',
  },
  pressedAccent: {
    borderColor: color.accent,
    color: color.accentText,
  },
});
