import * as stylex from '@stylexjs/stylex';
import { Link } from 'react-router-dom';
import { size, space, type } from '../design/tokens.stylex';
import { btn, ui } from '../design/ui';

const s = stylex.create({
  bar: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space.s8 },
  link: {
    minHeight: size.target,
    paddingBlock: space.s6,
    paddingInline: space.s12,
    textDecoration: 'none',
    fontSize: type.small,
    fontWeight: type.wSemi,
  },
  current: { fontWeight: type.wBold },
});

export interface SectionNavItem {
  to: string;
  label: string;
  testId: string;
  current: boolean;
}

/**
 * Secondary navigation inside a workflow step (style guide 4.12). Chips on `surface`; the current one takes the
 * pressed-chip look (accent border and text, bolder) and `aria-current="page"`.
 */
export function SectionNav({ label, testId, items }: { label: string; testId: string; items: readonly SectionNavItem[] }) {
  return (
    <nav aria-label={label} data-testid={testId} {...stylex.props(s.bar)}>
      {items.map((item) => (
        <Link
          key={item.testId}
          to={item.to}
          aria-current={item.current ? 'page' : undefined}
          data-testid={item.testId}
          {...stylex.props(btn.base, btn.surface, s.link, item.current && btn.pressedAccent, item.current && s.current, ui.focusRing)}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
