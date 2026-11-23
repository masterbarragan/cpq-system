import * as stylex from '@stylexjs/stylex';
import { color, font, radius, space, type } from '../tokens.stylex';
import { Button, ToggleChip } from './Button';
import { ui } from './ui';

const s = stylex.create({
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: space.s16 },
  brand: { display: 'flex', alignItems: 'center', gap: space.s10, fontWeight: type.wXBold, fontSize: type.h2, letterSpacing: '-0.02em' },
  mark: { width: 26, height: 26, borderRadius: radius.brand, backgroundColor: color.accent, display: 'inline-block' },
  nav: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: color.divider,
    borderRadius: radius.pill,
    paddingBlock: space.s6,
    paddingInlineStart: space.s6,
    paddingInlineEnd: space.s10,
  },
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', alignItems: 'center', gap: space.s10 },
  step: { display: 'flex', alignItems: 'center', gap: space.s10, textDecoration: 'none', borderRadius: radius.pill, paddingBlock: space.s4, paddingInlineStart: space.s4, paddingInlineEnd: space.s8, color: color.text },
  stepCurrent: { backgroundColor: color.accent, color: color.onAccent, paddingInlineEnd: space.s16 },
  stepLater: { color: color.textMuted },
  num: { width: 28, height: 28, borderRadius: radius.pill, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: font.mono, fontWeight: type.wMedium, fontSize: type.small, borderWidth: 2, borderStyle: 'solid', borderColor: 'transparent' },
  numCurrent: { backgroundColor: color.onAccent, color: color.accent },
  numNext: { borderColor: color.accent, color: color.accentText },
  numLater: { borderColor: color.border, color: color.textMuted },
  text: { display: 'flex', flexDirection: 'column', lineHeight: 1.15 },
  title: { fontWeight: type.wBold, fontSize: type.body },
  titleCurrent: { fontWeight: type.wXBold },
  sub: { fontWeight: type.wMedium, fontSize: type.caps, color: color.textMuted },
  subCurrent: { fontWeight: type.wSemi, color: color.onAccent },
  lineDone: { width: space.s36, height: 2, borderRadius: 2, backgroundImage: `linear-gradient(90deg, ${color.accent}, ${color.border})` },
  lineLater: { width: space.s36, height: 0, borderTopWidth: 2, borderTopStyle: 'dashed', borderTopColor: color.border },
  actions: { display: 'flex', gap: space.s8 },
});

export interface HeaderProps {
  theme: 'dark' | 'light';
  density: 'compact' | 'comfortable';
  empty: boolean;
  productCount: number;
  errorCount: number;
  onTheme: () => void;
  onDensity: () => void;
  onEmpty: (v: boolean) => void;
}

export function AppHeader({ theme, density, empty, productCount, errorCount, onTheme, onDensity, onEmpty }: HeaderProps) {
  const catalogSub = `${productCount} products${errorCount > 0 ? ` · ${errorCount} errors` : ''}`;
  return (
    <header {...stylex.props(s.header)}>
      <div {...stylex.props(s.brand)}>
        <span {...stylex.props(s.mark)} aria-hidden="true" />
        quoteworks
      </div>
      <nav aria-label="CPQ workflow" {...stylex.props(s.nav)}>
        <ol {...stylex.props(s.list)}>
          <li>
            <a href="#catalog" aria-current="step" data-testid="step-catalog" {...stylex.props(s.step, s.stepCurrent, ui.focusRing)}>
              <span aria-hidden="true" {...stylex.props(s.num, s.numCurrent)}>01</span>
              <span {...stylex.props(s.text)}>
                <span {...stylex.props(s.title, s.titleCurrent)}>Catalog</span>
                <span {...stylex.props(s.sub, s.subCurrent)}>{catalogSub}</span>
              </span>
            </a>
          </li>
          <li aria-hidden="true" {...stylex.props(s.lineDone)} />
          <li>
            <a href="#price-books" {...stylex.props(s.step, ui.focusRing)}>
              <span aria-hidden="true" {...stylex.props(s.num, s.numNext)}>02</span>
              <span {...stylex.props(s.text)}>
                <span {...stylex.props(s.title)}>Price books</span>
                <span {...stylex.props(s.sub)}>Up next {'·'} 1 book</span>
              </span>
            </a>
          </li>
          <li aria-hidden="true" {...stylex.props(s.lineLater)} />
          <li>
            <a href="#pricing" {...stylex.props(s.step, s.stepLater, ui.focusRing)}>
              <span aria-hidden="true" {...stylex.props(s.num, s.numLater)}>03</span>
              <span {...stylex.props(s.text)}>
                <span {...stylex.props(s.title)}>Pricing</span>
                <span {...stylex.props(s.sub)}>Rules &amp; preview</span>
              </span>
            </a>
          </li>
        </ol>
      </nav>
      <div {...stylex.props(s.actions)}>
        <Button variant="surface" size="chip" data-testid="toggle-theme" onPress={onTheme} aria-label={`Theme: ${theme}. Switch to ${theme === 'dark' ? 'light' : 'dark'}`}>
          <span aria-hidden="true">{theme === 'dark' ? '●' : '○'}</span> {theme === 'dark' ? 'Dark' : 'Light'}
        </Button>
        <Button variant="surface" size="chip" data-testid="toggle-density" onPress={onDensity} aria-label={`Density: ${density}. Switch to ${density === 'compact' ? 'comfortable' : 'compact'}`}>
          <span aria-hidden="true">{density === 'compact' ? '▤' : '▥'}</span> {density === 'compact' ? 'Compact' : 'Comfortable'}
        </Button>
        <ToggleChip data-testid="toggle-empty" isSelected={empty} onChange={onEmpty}>
          <span aria-hidden="true">{empty ? '▣' : '□'}</span> Empty state
        </ToggleChip>
      </div>
    </header>
  );
}
