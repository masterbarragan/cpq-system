import * as stylex from '@stylexjs/stylex';
import { Button as RacButton, ToggleButton as RacToggle, type ButtonProps, type ToggleButtonProps } from 'react-aria-components';
import { btn, ui } from '../design/ui';

type Variant = 'primary' | 'secondary' | 'surface';
type Size = 'toolbar' | 'field' | 'chip';

export function Button({
  variant = 'secondary',
  size = 'toolbar',
  ...rest
}: Omit<ButtonProps, 'className' | 'style'> & { variant?: Variant; size?: Size }) {
  return <RacButton {...rest} {...stylex.props(btn.base, btn[size], btn[variant], ui.focusRing)} />;
}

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
