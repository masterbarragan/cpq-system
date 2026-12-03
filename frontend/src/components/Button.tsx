import * as stylex from '@stylexjs/stylex';
import { forwardRef } from 'react';
import { Button as RacButton, ToggleButton as RacToggle, type ButtonProps, type ToggleButtonProps } from 'react-aria-components';
import { btn, ui } from '../design/ui';

type Variant = 'primary' | 'secondary' | 'surface';
type Size = 'toolbar' | 'field' | 'chip';

export const Button = forwardRef<
  HTMLButtonElement,
  Omit<ButtonProps, 'className' | 'style'> & { variant?: Variant; size?: Size }
>(function Button({ variant = 'secondary', size = 'toolbar', ...rest }, ref) {
  return (
    <RacButton
      {...rest}
      ref={ref}
      {...stylex.props(btn.base, btn[size], btn[variant], rest.isDisabled && btn.disabled, ui.focusRing)}
    />
  );
});

export function ToggleChip(props: Omit<ToggleButtonProps, 'className' | 'style'>) {
  return (
    <RacToggle
      {...props}
      className={({ isSelected }) =>
        stylex.props(btn.base, btn.chip, btn.surface, isSelected && btn.pressedAccent, ui.focusRing).className ?? ''
      }
    />
  );
}
