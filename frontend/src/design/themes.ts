import * as stylex from '@stylexjs/stylex';
import { color, density } from './tokens.stylex';

/** Light theme: cool-tinted page, white panels, deeper blue accent, soft shadow. */
export const lightTheme = stylex.createTheme(color, {
  bg: '#EAF0F9',
  surface: '#FFFFFF',
  surfaceDisabled: '#E8EDF5',
  border: '#B7C4DA',
  borderControl: '#6E81A3',
  divider: '#E0E7F2',
  rowHover: '#EEF4FF',
  text: '#0F1B33',
  textMuted: '#465671',
  accent: '#2159D1',
  onAccent: '#FFFFFF',
  accentSoft: '#D5E4FF',
  onAccentSoft: '#0A2A66',
  accentText: '#1A4FBE',
  focusRing: '#2159D1',
  errorBorder: '#C71F40',
  errorText: '#B0173A',
  errorBanner: '#FFDCE3',
  onErrorBanner: '#5C0B1E',
  badgeNeutralBg: '#DCE4F1',
  badgeNeutralText: '#33425C',
  tooltipBg: '#0F1B33',
  tooltipText: '#EEF3FB',
  overlay: 'rgba(15, 27, 51, 0.55)',
  panelShadow: '0 1px 2px rgba(15, 27, 51, 0.08), 0 6px 18px rgba(15, 27, 51, 0.06)',
  colorScheme: 'light',
});

/** Comfortable density: 42px rows, 40px toolbar controls, 44px fields. */
export const comfortableTheme = stylex.createTheme(density, {
  rowHeight: '42px',
  headHeight: '36px',
  controlHeight: '40px',
  fieldHeight: '44px',
  fieldGap: '16px',
  cellSize: '13px',
  tilePadY: '14px',
  tilePadX: '14px',
});
