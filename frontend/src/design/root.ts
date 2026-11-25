import * as stylex from '@stylexjs/stylex';
import { comfortableTheme, lightTheme } from './themes';
import { color, font, type } from './tokens.stylex';

export type Theme = 'dark' | 'light';
export type Density = 'compact' | 'comfortable';

const s = stylex.create({
  /** Applied to <html> so portalled popovers/tooltips inherit theme + density tokens. */
  root: {
    backgroundColor: color.bg,
    color: color.text,
    fontFamily: font.sans,
    fontSize: type.body,
    colorScheme: color.colorScheme,
  },
});

/** Writes theme + density classes and data attributes on <html> (style guide 2.5). */
export function applyToDocument(theme: Theme, density: Density, el: HTMLElement = document.documentElement): void {
  const { className } = stylex.props(s.root, theme === 'light' && lightTheme, density === 'comfortable' && comfortableTheme);
  el.className = className ?? '';
  el.dataset.theme = theme;
  el.dataset.density = density;
}
