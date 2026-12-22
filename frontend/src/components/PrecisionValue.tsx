import * as stylex from '@stylexjs/stylex';
import { Focusable, Tooltip, TooltipTrigger } from 'react-aria-components';
import { color, font, radius, size, space, type } from '../design/tokens.stylex';
import { ui } from '../design/ui';

const s = stylex.create({
  trigger: {
    position: 'relative',
    display: 'inline-flex',
    alignItems: 'center',
    minHeight: size.target,
    borderRadius: radius.badge,
    cursor: 'help',
  },
  value: { textDecorationLine: 'underline', textDecorationStyle: 'dotted', textUnderlineOffset: space.s3 },
  tooltip: {
    backgroundColor: color.tooltipBg,
    color: color.tooltipText,
    fontFamily: font.mono,
    fontVariantNumeric: 'tabular-nums',
    fontSize: type.caps,
    borderRadius: radius.badge,
    paddingBlock: space.s5,
    paddingInline: space.s8,
    whiteSpace: 'nowrap',
  },
});

interface Props {
  /** The rounded text on screen. */
  display: string;
  /** The exact value, already grouped (`3,150.4950`). */
  exact: string;
  currency: string;
}

/**
 * A rounded value whose exact value opens on hover and keyboard focus (style guide 4.6). The one place for the
 * `role="button"` workaround `Focusable` needs.
 */
export function PrecisionValue({ display, exact, currency }: Props) {
  return (
    <TooltipTrigger delay={0} closeDelay={0}>
      <Focusable>
        <span role="button" tabIndex={0} data-testid="precision-trigger" {...stylex.props(s.trigger, ui.focusRing)}>
          <span data-testid="precision-value" {...stylex.props(s.value)}>
            {display}
          </span>
          <span data-testid="precision-exact-text" {...stylex.props(ui.srOnly)}>
            , exact value {exact} {currency}
          </span>
        </span>
      </Focusable>
      <Tooltip offset={8} data-testid="precision-tooltip" {...stylex.props(s.tooltip)}>
        {exact} {currency} exact
      </Tooltip>
    </TooltipTrigger>
  );
}
