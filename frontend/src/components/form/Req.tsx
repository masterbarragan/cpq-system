import * as stylex from '@stylexjs/stylex';
import { f } from './formStyles';

/** The " *" after a required label; hidden from AT because the input carries `required`. */
export function Req({ id }: { id: string }) {
  return (
    <span aria-hidden="true" data-testid={`${id}-required`} {...stylex.props(f.required)}>
      {' *'}
    </span>
  );
}
