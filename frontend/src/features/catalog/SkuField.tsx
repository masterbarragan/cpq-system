import * as stylex from '@stylexjs/stylex';
import { useRef, type CompositionEvent, type RefObject } from 'react';
import { FieldError, Input, Label, Text, TextField } from 'react-aria-components';
import { Req } from '../../components/form/Req';
import { f } from '../../components/form/formStyles';
import { ui } from '../../design/ui';
import { uppercaseSku } from './productForm';

interface Props {
  value: string;
  /** Receives the already upper-cased text. */
  onChange: (value: string) => void;
  onBlur: () => void;
  error: string | undefined;
  isReadOnly?: boolean;
  inputRef: RefObject<HTMLInputElement>;
}

/**
 * The SKU field of the product forms (create and edit): mono, auto-uppercase while typing (caret and IME safe),
 * same hint, error slot and test ids. The API stays strict; the conversion lives here only.
 */
export function SkuField({ value, onChange, onBlur, error, isReadOnly, inputRef }: Props) {
  const composing = useRef(false);

  /**
   * React rewrites a controlled input's value (and moves the caret to the end) after the event, even when the
   * converted text equals the current state and nothing re-renders. So the caret is put back after that, in a microtask.
   */
  function restoreCaret(el: HTMLInputElement, caret: number | null) {
    if (caret === null) return;
    queueMicrotask(() => {
      if (el.isConnected) el.setSelectionRange(caret, caret);
    });
  }

  function change(raw: string) {
    if (composing.current) {
      onChange(raw); // IME in progress: leave the text alone, convert on compositionend
      return;
    }
    const el = inputRef.current;
    if (el) restoreCaret(el, el.selectionStart);
    onChange(uppercaseSku(raw));
  }

  function endComposition(e: CompositionEvent<HTMLInputElement>) {
    composing.current = false;
    const el = e.currentTarget;
    const up = uppercaseSku(el.value);
    if (up !== el.value) {
      // Order matters: React renders this update in its own microtask, so the caret restore must be queued after it.
      const caret = el.selectionStart;
      onChange(up);
      restoreCaret(el, caret);
    }
  }

  return (
    <TextField
      value={value}
      isReadOnly={isReadOnly}
      onChange={change}
      onBlur={onBlur}
      isRequired
      isInvalid={error !== undefined}
      validationBehavior="aria"
      autoComplete="off"
      data-testid="field-sku"
      {...stylex.props(f.field)}
    >
      <Label data-testid="field-sku-label" {...stylex.props(f.label)}>
        SKU
        <Req id="field-sku" />
      </Label>
      <Input
        ref={inputRef}
        autoCapitalize="characters"
        spellCheck={false}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={endComposition}
        data-testid="field-sku-input"
        {...stylex.props(f.input, f.mono, error !== undefined && f.invalid, ui.focusRing)}
      />
      <Text slot="description" data-testid="field-sku-hint" {...stylex.props(f.hint)}>
        A–Z, 0–9 and single hyphens, 3–20 characters
      </Text>
      <FieldError data-testid="field-sku-error" {...stylex.props(f.error)}>
        {error}
      </FieldError>
    </TextField>
  );
}
