import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { Focusable, Tooltip, TooltipTrigger } from 'react-aria-components';
import { color, font, radius, space, type } from '../tokens.stylex';
import { ui } from './ui';

const s = stylex.create({
  trigger: {
    // WCAG 2.2 target size (2.5.8): 24px minimum hit area; layout is not affected visually.
    display: 'inline-flex',
    alignItems: 'center',
    minHeight: 24,
    textDecoration: 'underline dotted',
    textUnderlineOffset: space.s3,
    cursor: 'help',
    borderRadius: radius.badge,
  },
  tooltip: {
    fontFamily: font.mono,
    fontSize: type.caps,
    backgroundColor: color.tooltipBg,
    color: color.tooltipText,
    paddingBlock: space.s4,
    paddingInline: space.s10,
    borderRadius: radius.badge,
    fontVariantNumeric: 'tabular-nums',
  },
});

/**
 * Displays a value rounded to the currency's minor units. When `exact` is
 * given, the full-precision string is shown in a tooltip on hover AND keyboard
 * focus (React Aria TooltipTrigger + Focusable) and is also available to
 * screen readers as visually hidden text. `exact` is precomputed by the API.
 */
export function PrecisionValue({ children, exact, currency }: { children: ReactNode; exact?: string; currency: string }) {
  if (!exact) return <>{children}</>;
  return (
    <TooltipTrigger delay={0} closeDelay={0}>
      <Focusable>
        <span role="button" {...stylex.props(s.trigger, ui.focusRing)} data-testid="precision-trigger">
          {children}
          <span {...stylex.props(ui.srOnly)}>{`, exact value ${exact} ${currency}`}</span>
        </span>
      </Focusable>
      <Tooltip offset={8} {...stylex.props(s.tooltip)}>
        {exact} {currency} exact
      </Tooltip>
    </TooltipTrigger>
  );
}
