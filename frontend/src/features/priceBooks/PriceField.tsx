import * as stylex from '@stylexjs/stylex';
import { useId, type Ref } from 'react';
import { FieldError, Input, Label, Text, TextField } from 'react-aria-components';
import { Req } from '../../components/form/Req';
import { f } from '../../components/form/formStyles';
import { color, space, type } from '../../design/tokens.stylex';
import { ui } from '../../design/ui';

const s = stylex.create({
  row: { display: 'flex', alignItems: 'center', gap: space.s8 },
  input: { flexGrow: 1, minWidth: 0, textAlign: 'right' },
  currency: { flexShrink: 0, fontSize: type.caps, color: color.textMuted },
});

interface Props {
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  error: string | undefined;
  /** Code of the chosen currency, shown after the field; null while none is chosen. */
  currency: string | null;
  isReadOnly: boolean;
  inputRef: Ref<HTMLInputElement>;
}

/** The "List price" field: a decimal typed as text (never `type="number"`), mono and right-aligned, then the currency. */
export function PriceField({ value, onChange, onBlur, error, currency, isReadOnly, inputRef }: Props) {
  const currencyId = useId();
  return (
    <TextField
      value={value}
      isReadOnly={isReadOnly}
      onChange={onChange}
      onBlur={onBlur}
      isRequired
      isInvalid={error !== undefined}
      validationBehavior="aria"
      autoComplete="off"
      inputMode="decimal"
      aria-describedby={currency === null ? undefined : currencyId}
      data-testid="field-list-price"
      {...stylex.props(f.field)}
    >
      <Label data-testid="field-list-price-label" {...stylex.props(f.label)}>
        List price
        <Req id="field-list-price" />
      </Label>
      <div data-testid="field-list-price-row" {...stylex.props(s.row)}>
        <Input
          ref={inputRef}
          data-testid="field-list-price-input"
          {...stylex.props(f.input, f.mono, s.input, error !== undefined && f.invalid, ui.focusRing)}
        />
        {currency !== null && (
          <span id={currencyId} data-testid="field-list-price-currency" {...stylex.props(f.mono, s.currency)}>
            {currency}
          </span>
        )}
      </div>
      <Text slot="description" data-testid="field-list-price-hint" {...stylex.props(f.hint)}>
        Up to 4 decimals, e.g. 1249.99
      </Text>
      <FieldError data-testid="field-list-price-error" {...stylex.props(f.error)}>
        {error}
      </FieldError>
    </TextField>
  );
}
