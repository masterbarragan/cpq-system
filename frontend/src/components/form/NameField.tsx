import * as stylex from '@stylexjs/stylex';
import type { Ref } from 'react';
import { FieldError, Input, Label, Text, TextField } from 'react-aria-components';
import { ui } from '../../design/ui';
import { f } from './formStyles';
import { Req } from './Req';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  error: string | undefined;
  /** "Up to 120 characters" */
  hint: string;
  isReadOnly?: boolean;
  inputRef?: Ref<HTMLInputElement>;
}

/** The Name text field of the product, category and price book forms: same labels, hint, error slot and test ids. */
export function NameField({ value, onChange, onBlur, error, hint, isReadOnly, inputRef }: Props) {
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
      data-testid="field-name"
      {...stylex.props(f.field)}
    >
      <Label data-testid="field-name-label" {...stylex.props(f.label)}>
        Name
        <Req id="field-name" />
      </Label>
      <Input ref={inputRef} data-testid="field-name-input" {...stylex.props(f.input, error !== undefined && f.invalid, ui.focusRing)} />
      <Text slot="description" data-testid="field-name-hint" {...stylex.props(f.hint)}>
        {hint}
      </Text>
      <FieldError data-testid="field-name-error" {...stylex.props(f.error)}>
        {error}
      </FieldError>
    </TextField>
  );
}
