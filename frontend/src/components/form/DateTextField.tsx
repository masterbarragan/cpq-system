import * as stylex from '@stylexjs/stylex';
import type { Ref } from 'react';
import { FieldError, Input, Label, Text, TextField } from 'react-aria-components';
import { color } from '../../design/tokens.stylex';
import { ui } from '../../design/ui';
import { f } from './formStyles';
import { Req } from './Req';

const s = stylex.create({
  input: { '::placeholder': { color: color.textMuted } },
});

interface Props {
  /** `valid-from`: the test ids are `field-valid-from`, `field-valid-from-input`, ... */
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  error: string | undefined;
  hint?: string;
  isRequired?: boolean;
  isReadOnly?: boolean;
  inputRef?: Ref<HTMLInputElement>;
}

/** A date typed as `YYYY-MM-DD` in a plain text field (style guide 4.8). The value stays the typed string. */
export function DateTextField({ name, label, value, onChange, onBlur, error, hint, isRequired, isReadOnly, inputRef }: Props) {
  const id = `field-${name}`;
  return (
    <TextField
      value={value}
      isReadOnly={isReadOnly}
      onChange={onChange}
      onBlur={onBlur}
      isRequired={isRequired}
      isInvalid={error !== undefined}
      validationBehavior="aria"
      autoComplete="off"
      inputMode="numeric"
      data-testid={id}
      {...stylex.props(f.field)}
    >
      <Label data-testid={`${id}-label`} {...stylex.props(f.label)}>
        {label}
        {isRequired && <Req id={id} />}
      </Label>
      <Input
        ref={inputRef}
        placeholder="YYYY-MM-DD"
        data-testid={`${id}-input`}
        {...stylex.props(f.input, f.mono, s.input, error !== undefined && f.invalid, ui.focusRing)}
      />
      {hint !== undefined && (
        <Text slot="description" data-testid={`${id}-hint`} {...stylex.props(f.hint)}>
          {hint}
        </Text>
      )}
      <FieldError data-testid={`${id}-error`} {...stylex.props(f.error)}>
        {error}
      </FieldError>
    </TextField>
  );
}
