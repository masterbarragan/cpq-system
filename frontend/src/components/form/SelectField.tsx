import * as stylex from '@stylexjs/stylex';
import type { Ref } from 'react';
import { Button as RacButton, FieldError, Label, ListBox, ListBoxItem, Popover, Select, SelectValue } from 'react-aria-components';
import { ui } from '../../design/ui';
import { Button } from '../Button';
import { f } from './formStyles';
import { Req } from './Req';

export interface SelectOption<K extends string | number> {
  key: K;
  /** Shown in the list and in the trigger; typing jumps by it. */
  label: string;
  /** Stable part of the option's test id. */
  testKey: string;
}

interface Props<K extends string | number> {
  /** `product`: the test ids are `field-product`, `field-product-trigger`, ... */
  name: string;
  label: string;
  options: readonly SelectOption<K>[];
  selected: K | null;
  onChange: (key: K | null) => void;
  onBlur: () => void;
  error: string | undefined;
  isDisabled: boolean;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  placeholder: string;
  loadingText: string;
  failedText: string;
  /** The request answered, but there is nothing to choose. */
  emptyText: string;
  triggerRef: Ref<HTMLButtonElement>;
}

/** A required RAC `Select` whose options come from the API: loading, failed (with Retry) and empty notices below it. */
export function SelectField<K extends string | number>({
  name,
  label,
  options,
  selected,
  onChange,
  onBlur,
  error,
  isDisabled,
  loading,
  failed,
  onRetry,
  placeholder,
  loadingText,
  failedText,
  emptyText,
  triggerRef,
}: Props<K>) {
  const id = `field-${name}`;
  const empty = !loading && !failed && options.length === 0;
  return (
    <div data-testid={`${id}-group`} {...stylex.props(f.field)}>
      <Select
        selectedKey={selected}
        onSelectionChange={(key) => onChange(options.find((o) => o.key === key)?.key ?? null)}
        onBlur={onBlur}
        isRequired
        isDisabled={isDisabled}
        isInvalid={error !== undefined}
        validationBehavior="aria"
        placeholder={loading ? loadingText : failed ? 'Unavailable' : placeholder}
        data-testid={id}
        {...stylex.props(f.field)}
      >
        <Label data-testid={`${id}-label`} {...stylex.props(f.label)}>
          {label}
          <Req id={id} />
        </Label>
        <RacButton
          ref={triggerRef}
          data-testid={`${id}-trigger`}
          className={({ isDisabled: disabled }) =>
            stylex.props(f.input, f.trigger, error !== undefined && f.invalid, disabled && f.inputDisabled, ui.focusRing).className ?? ''
          }
        >
          <SelectValue data-testid={`${id}-value`} {...stylex.props(f.triggerValue)} />
          <span aria-hidden="true" data-testid={`${id}-caret`}>
            ▾
          </span>
        </RacButton>
        <FieldError data-testid={`${id}-error`} {...stylex.props(f.error)}>
          {error}
        </FieldError>
        <Popover data-testid={`${id}-popover`} {...stylex.props(f.popover)}>
          <ListBox
            items={options.map((o) => ({ ...o, id: o.key }))}
            aria-label={label}
            renderEmptyState={() => (
              <div data-testid={`${id}-listbox-empty`} {...stylex.props(f.option)}>
                {loading ? loadingText : failed ? failedText : emptyText}
              </div>
            )}
            data-testid={`${id}-listbox`}
            {...stylex.props(f.listbox)}
          >
            {(o) => (
              <ListBoxItem
                id={o.key}
                textValue={o.label}
                data-testid={`${id}-option-${o.testKey}`}
                className={({ isFocused, isSelected }) =>
                  stylex.props(f.option, isFocused && f.optionFocused, isSelected && f.optionSelected).className ?? ''
                }
              >
                {o.label}
              </ListBoxItem>
            )}
          </ListBox>
        </Popover>
      </Select>
      {loading && (
        <p role="status" data-testid={`${id}-loading`} {...stylex.props(f.notice)}>
          {loadingText}
        </p>
      )}
      {failed && (
        <div role="alert" data-testid={`${id}-load-error`} {...stylex.props(f.notice, f.noticeError)}>
          <span data-testid={`${id}-load-error-text`}>{failedText}</span>
          <Button variant="secondary" size="chip" data-testid={`${id}-retry`} onPress={onRetry}>
            Retry
          </Button>
        </div>
      )}
      {empty && (
        <p data-testid={`${id}-empty`} {...stylex.props(f.notice)}>
          {emptyText}
        </p>
      )}
    </div>
  );
}
