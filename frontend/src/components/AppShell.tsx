import * as stylex from '@stylexjs/stylex';
import { Fragment } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { usePriceBooks } from '../api/priceBooks';
import { useProducts } from '../api/products';
import { color, font, radius, size, space, type } from '../design/tokens.stylex';
import { ui } from '../design/ui';
import { priceBookCount } from '../features/priceBooks/priceBookCount';
import { usePreferences } from '../state/preferences';
import { Button } from './Button';

const s = stylex.create({
  page: { minHeight: '100vh', display: 'flex', flexDirection: 'column', gap: space.s18, paddingBlock: space.s18, paddingInline: space.s24 },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: space.s16 },
  brand: { display: 'flex', alignItems: 'center', gap: space.s10, fontWeight: type.wXBold, fontSize: type.h2, letterSpacing: '-0.02em' },
  mark: { width: size.brandMark, height: size.brandMark, borderRadius: radius.brand, backgroundColor: color.accent, display: 'inline-block' },
  nav: {
    backgroundColor: color.surface,
    borderWidth: size.border,
    borderStyle: 'solid',
    borderColor: color.divider,
    borderRadius: radius.pill,
    paddingBlock: space.s6,
    paddingInlineStart: space.s6,
    paddingInlineEnd: space.s10,
  },
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', alignItems: 'center', gap: space.s10 },
  step: {
    display: 'flex',
    alignItems: 'center',
    gap: space.s10,
    textDecoration: 'none',
    borderRadius: radius.pill,
    paddingBlock: space.s4,
    paddingInlineStart: space.s4,
    paddingInlineEnd: space.s8,
    color: color.text,
  },
  stepCurrent: { backgroundColor: color.accent, color: color.onAccent, paddingInlineEnd: space.s16 },
  stepLater: { color: color.textMuted },
  num: {
    width: size.stepNum,
    height: size.stepNum,
    borderRadius: radius.pill,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: font.mono,
    fontWeight: type.wMedium,
    fontSize: type.small,
    borderWidth: size.borderStrong,
    borderStyle: 'solid',
    borderColor: 'transparent',
  },
  numCurrent: { backgroundColor: color.onAccent, color: color.accent },
  numNext: { borderColor: color.accent, color: color.accentText },
  numLater: { borderColor: color.border, color: color.textMuted },
  text: { display: 'flex', flexDirection: 'column', lineHeight: 1.15 },
  title: { fontWeight: type.wBold, fontSize: type.body },
  titleCurrent: { fontWeight: type.wXBold },
  sub: { fontWeight: type.wMedium, fontSize: type.caps, color: color.textMuted },
  subCurrent: { fontWeight: type.wSemi, color: color.onAccent },
  lineDone: {
    width: space.s36,
    height: size.borderStrong,
    borderRadius: size.borderStrong,
    backgroundImage: `linear-gradient(90deg, ${color.accent}, ${color.border})`,
  },
  lineLater: { width: space.s36, height: 0, borderTopWidth: size.borderStrong, borderTopStyle: 'dashed', borderTopColor: color.border },
  actions: { display: 'flex', gap: space.s8 },
  main: { flexGrow: 1, display: 'flex', flexDirection: 'column', gap: space.s18 },
});

interface StepDef {
  id: 'catalog' | 'price-books' | 'pricing';
  num: string;
  title: string;
  to: string;
}

const STEPS: readonly StepDef[] = [
  { id: 'catalog', num: '01', title: 'Catalog', to: '/catalog' },
  { id: 'price-books', num: '02', title: 'Price books', to: '/price-books' },
  { id: 'pricing', num: '03', title: 'Pricing', to: '/pricing' },
];

type StepState = 'current' | 'next' | 'later';

/** Steps before the current one use the "next" look (spec decision 4); only steps 2+ ahead are "later". */
export function stepState(index: number, currentIndex: number): StepState {
  if (index === currentIndex) return 'current';
  if (index < currentIndex || index === currentIndex + 1) return 'next';
  return 'later';
}

/** Live count under a step title; the same wording for every step while loading or after a failure. */
function countSubLabel(status: 'pending' | 'error' | 'success', total: number | undefined, label: (n: number) => string): string {
  if (status === 'success' && total !== undefined) return label(total);
  return status === 'error' ? 'Unavailable' : 'Loading…';
}

const productCount = (n: number) => `${n} ${n === 1 ? 'product' : 'products'}`;

export function AppShell() {
  const { theme, density, toggleTheme, toggleDensity } = usePreferences();
  const { pathname } = useLocation();
  const products = useProducts();
  const priceBooks = usePriceBooks();
  const currentIndex = STEPS.findIndex((st) => pathname === st.to || pathname.startsWith(`${st.to}/`));
  const sub: Record<StepDef['id'], string> = {
    catalog: countSubLabel(products.status, products.data?.total, productCount),
    'price-books': countSubLabel(priceBooks.status, priceBooks.data?.total, priceBookCount),
    pricing: 'Not available yet',
  };

  return (
    <div data-testid="app-shell" {...stylex.props(s.page)}>
      <header data-testid="app-header" {...stylex.props(s.header)}>
        <div data-testid="app-brand" {...stylex.props(s.brand)}>
          <span data-testid="app-brand-mark" {...stylex.props(s.mark)} aria-hidden="true" />
          <span data-testid="app-brand-name">CPQ</span>
        </div>
        <nav aria-label="CPQ workflow" data-testid="stepper" {...stylex.props(s.nav)}>
          <ol data-testid="stepper-list" {...stylex.props(s.list)}>
            {STEPS.map((step, i) => {
              const state = stepState(i, currentIndex);
              return (
                <Fragment key={step.id}>
                  {i > 0 && <li aria-hidden="true" data-testid={`step-line-${STEPS[i - 1]?.id ?? i}`} {...stylex.props(i - 1 === currentIndex ? s.lineDone : s.lineLater)} />}
                  <li data-testid={`step-item-${step.id}`}>
                    <NavLink
                      to={step.to}
                      aria-current={state === 'current' ? 'step' : undefined}
                      data-testid={`step-${step.id}`}
                      data-state={state}
                      {...stylex.props(s.step, state === 'current' && s.stepCurrent, state === 'later' && s.stepLater, ui.focusRing)}
                    >
                      <span
                        aria-hidden="true"
                        data-testid={`step-${step.id}-num`}
                        {...stylex.props(s.num, state === 'current' && s.numCurrent, state === 'next' && s.numNext, state === 'later' && s.numLater)}
                      >
                        {step.num}
                      </span>
                      <span data-testid={`step-${step.id}-text`} {...stylex.props(s.text)}>
                        <span data-testid={`step-${step.id}-title`} {...stylex.props(s.title, state === 'current' && s.titleCurrent)}>{step.title}</span>
                        <span data-testid={`step-${step.id}-sub`} {...stylex.props(s.sub, state === 'current' && s.subCurrent)}>{sub[step.id]}</span>
                      </span>
                    </NavLink>
                  </li>
                </Fragment>
              );
            })}
          </ol>
        </nav>
        <div data-testid="app-actions" {...stylex.props(s.actions)}>
          <Button
            variant="surface"
            size="chip"
            data-testid="toggle-theme"
            onPress={toggleTheme}
            aria-label={`Theme: ${theme}. Switch to ${theme === 'dark' ? 'light' : 'dark'}`}
          >
            <span aria-hidden="true">{theme === 'dark' ? '●' : '○'}</span> {theme === 'dark' ? 'Dark' : 'Light'}
          </Button>
          <Button
            variant="surface"
            size="chip"
            data-testid="toggle-density"
            onPress={toggleDensity}
            aria-label={`Density: ${density}. Switch to ${density === 'compact' ? 'comfortable' : 'compact'}`}
          >
            <span aria-hidden="true">{density === 'compact' ? '▤' : '▥'}</span> {density === 'compact' ? 'Compact' : 'Comfortable'}
          </Button>
        </div>
      </header>
      <main data-testid="app-main" {...stylex.props(s.main)}>
        <Outlet />
      </main>
    </div>
  );
}
