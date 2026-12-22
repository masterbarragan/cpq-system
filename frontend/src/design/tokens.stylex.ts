import * as stylex from '@stylexjs/stylex';

/**
 * Design tokens - D2 "Graphite Blue".
 * This file and themes.ts are the ONLY places raw colour / size values live.
 * Defaults here = DARK theme + COMPACT density.
 */

export const color = stylex.defineVars({
  bg: '#0B1220',
  surface: '#141D30',
  surfaceDisabled: '#18223A',
  border: '#27344F',
  borderControl: '#5E7396',
  divider: '#1E2940',
  rowHover: '#19253F',
  text: '#EEF3FB',
  textMuted: '#A5B3CC',
  accent: '#6FA8FF',
  onAccent: '#061430',
  accentSoft: '#A8CBFF',
  onAccentSoft: '#061430',
  accentText: '#8FBBFF',
  focusRing: '#6FA8FF',
  errorBorder: '#FF7A93',
  errorText: '#FF9EB0',
  errorBanner: '#FFB3C1',
  onErrorBanner: '#2A0A12',
  badgeNeutralBg: '#27344F',
  badgeNeutralText: '#C9D3E6',
  tooltipBg: '#EEF3FB',
  tooltipText: '#0B1220',
  overlay: 'rgba(2, 6, 14, 0.72)',
  panelShadow: 'none',
  colorScheme: 'dark',
});

export const space = stylex.defineVars({
  s2: '2px',
  s3: '3px',
  s4: '4px',
  s5: '5px',
  s6: '6px',
  s8: '8px',
  s10: '10px',
  s12: '12px',
  s14: '14px',
  s16: '16px',
  s18: '18px',
  s20: '20px',
  s24: '24px',
  s36: '36px',
});

export const radius = stylex.defineVars({
  badge: '8px',
  row: '10px',
  control: '12px',
  tile: '14px',
  panel: '18px',
  brand: '9px',
  pill: '999px',
});

export const font = stylex.defineVars({
  sans: "'Manrope', system-ui, sans-serif",
  mono: "'DM Mono', ui-monospace, monospace",
});

export const type = stylex.defineVars({
  caps: '11px',
  small: '12px',
  body: '13px',
  tileValue: '14px',
  count: '14px',
  h3: '16px',
  h2: '18px',
  net: '19px',
  h1: '22px',
  wRegular: '400',
  wMedium: '500',
  wSemi: '600',
  wBold: '700',
  wXBold: '800',
});

/** Density tokens. Defaults = COMPACT; comfortable overrides in themes.ts. */
export const density = stylex.defineVars({
  rowHeight: '32px',
  headHeight: '28px',
  controlHeight: '32px',
  fieldHeight: '36px',
  fieldGap: '12px',
  cellSize: '12px',
  tilePadY: '10px',
  tilePadX: '12px',
});

/** Structural sizes (static, not themed). */
export const size = stylex.defineVars({
  target: '24px',
  border: '1px',
  borderStrong: '2px',
  brandMark: '26px',
  stepNum: '28px',
  switchTrack: '44px',
  switchThumb: '18px',
  iconBox: '48px',
  searchWidth: '200px',
  formPanel: '320px',
  dialogWidth: '400px',
  currencyField: '92px',
  listboxMax: '240px',
  emptyTextMax: '360px',
  colSku: '140px',
  colCategory: '112px',
  colPrice: '112px',
  colPriceWide: '208px',
  colCurrency: '64px',
  colStatus: '96px',
  colCount: '104px',
  colDate: '112px',
});
