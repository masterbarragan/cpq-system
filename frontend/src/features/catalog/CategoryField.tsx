import * as stylex from '@stylexjs/stylex';
import type { RefObject } from 'react';
import { Button as RacButton, FieldError, Label, ListBox, ListBoxItem, Popover, Select, SelectValue } from 'react-aria-components';
import { Button } from '../../components/Button';
import { Req } from '../../components/form/Req';
import { f } from '../../components/form/formStyles';
import { ui } from '../../design/ui';

export interface CategoryOption {
  id: number;
  /** The label shown in the list and in the trigger. */
  name: string;
}

interface Props {
  options: readonly CategoryOption[];
  selectedId: number | null;
  onChange: (id: number | null) => void;
  onBlur: () => void;
  error: string | undefined;
  isDisabled: boolean;
  loading: boolean;
  failed: boolean;
  empty: boolean;
  onRetry: () => void;
  triggerRef: RefObject<HTMLButtonElement>;
}

/** The Category select of the product forms (create and edit): same trigger, list, notices and test ids. */
export function CategoryField({ options, selectedId, onChange, onBlur, error, isDisabled, loading, failed, empty, onRetry, triggerRef }: Props) {
  return (
    <div data-testid="field-category-group" {...stylex.props(f.field)}>
      <Select
        selectedKey={selectedId}
        onSelectionChange={(key) => onChange(typeof key === 'number' ? key : null)}
        onBlur={onBlur}
        isRequired
        isDisabled={isDisabled}
        isInvalid={error !== undefined}
        validationBehavior="aria"
        placeholder={loading ? 'Loading categories…' : failed ? 'Unavailable' : 'Select a category'}
        data-testid="field-category"
        {...stylex.props(f.field)}
      >
        <Label data-testid="field-category-label" {...stylex.props(f.label)}>
          Category
          <Req id="field-category" />
        </Label>
        <RacButton
          ref={triggerRef}
          data-testid="field-category-trigger"
          className={({ isDisabled: disabled }) =>
            stylex.props(f.input, f.trigger, error !== undefined && f.invalid, disabled && f.inputDisabled, ui.focusRing).className ?? ''
          }
        >
          <SelectValue data-testid="field-category-value" {...stylex.props(f.triggerValue)} />
          <span aria-hidden="true" data-testid="field-category-caret">
            ▾
          </span>
        </RacButton>
        <FieldError data-testid="field-category-error" {...stylex.props(f.error)}>
          {error}
        </FieldError>
        <Popover data-testid="category-popover" {...stylex.props(f.popover)}>
          <ListBox
            items={options}
            aria-label="Category"
            renderEmptyState={() => (
              <div data-testid="category-listbox-empty" {...stylex.props(f.option)}>
                {loading ? 'Loading categories…' : 'No categories to choose from'}
              </div>
            )}
            data-testid="category-listbox"
            {...stylex.props(f.listbox)}
          >
            {(c) => (
              <ListBoxItem
                id={c.id}
                textValue={c.name}
                data-testid={`category-option-${c.id}`}
                className={({ isFocused, isSelected }) =>
                  stylex.props(f.option, isFocused && f.optionFocused, isSelected && f.optionSelected).className ?? ''
                }
              >
                {c.name}
              </ListBoxItem>
            )}
          </ListBox>
        </Popover>
      </Select>
      {loading && (
        <p role="status" data-testid="category-loading" {...stylex.props(f.notice)}>
          Loading categories…
        </p>
      )}
      {failed && (
        <div role="alert" data-testid="category-load-error" {...stylex.props(f.notice, f.noticeError)}>
          <span data-testid="category-load-error-text">Could not load categories.</span>
          <Button variant="secondary" size="chip" data-testid="category-retry" onPress={onRetry}>
            Retry
          </Button>
        </div>
      )}
      {empty && (
        <p data-testid="category-empty" {...stylex.props(f.notice)}>
          There are no categories yet, so a product cannot be saved.
        </p>
      )}
    </div>
  );
}
