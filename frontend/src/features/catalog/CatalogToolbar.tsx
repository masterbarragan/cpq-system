import * as stylex from '@stylexjs/stylex';
import type { Ref } from 'react';
import { Button as RacButton, Input, SearchField, ToggleButtonGroup } from 'react-aria-components';
import { MAX_QUERY_LENGTH, type StatusFilter } from '../../api/products';
import { Button, ToggleChip } from '../../components/Button';
import { color, density, font, radius, size, space, type } from '../../design/tokens.stylex';
import { ui } from '../../design/ui';

const s = stylex.create({
  bar: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space.s10, marginInlineStart: 'auto' },
  field: { position: 'relative', display: 'flex', alignItems: 'center', width: size.searchWidth },
  input: {
    boxSizing: 'border-box',
    width: '100%',
    height: density.controlHeight,
    paddingInlineStart: space.s14,
    paddingInlineEnd: space.s36, // clears the × button (s4 inset + 24px target)
    borderRadius: radius.pill,
    borderWidth: size.border,
    borderStyle: 'solid',
    borderColor: color.borderControl,
    backgroundColor: 'transparent',
    color: color.text,
    fontFamily: font.sans,
    fontSize: type.body,
    // Hide the browser's own clear button for type="search"; the toolbar draws its own ×.
    '::-webkit-search-cancel-button': { appearance: 'none' },
  },
  clear: {
    position: 'absolute',
    insetInlineEnd: space.s4,
    width: size.target,
    height: size.target,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: color.textMuted,
    cursor: 'pointer',
    fontSize: type.body,
  },
  group: { display: 'flex', gap: space.s6 },
});

const STATUS_CHIPS: ReadonlyArray<{ id: StatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'inactive', label: 'Inactive' },
];

interface Props {
  text: string;
  onTextChange: (value: string) => void;
  /** Escape / clear button: apply immediately instead of waiting for the debounce. */
  onTextClear: () => void;
  status: StatusFilter;
  onStatusChange: (status: StatusFilter) => void;
  onNewProduct: () => void;
  /** Focus target when the form panel closes. */
  newProductRef?: Ref<HTMLButtonElement>;
}

/** Search + status chips, right of the H1 (style guide 4.3 / 4.5). */
export function CatalogToolbar({ text, onTextChange, onTextClear, status, onStatusChange, onNewProduct, newProductRef }: Props) {
  return (
    <div data-testid="catalog-toolbar" {...stylex.props(s.bar)}>
      <SearchField
        aria-label="Search products"
        data-testid="search"
        value={text}
        onChange={onTextChange}
        onClear={onTextClear}
        {...stylex.props(s.field)}
      >
        {({ isEmpty }) => (
          <>
            <Input
              data-testid="search-input"
              placeholder="Search SKU, name, category"
              maxLength={MAX_QUERY_LENGTH}
              {...stylex.props(s.input, ui.focusRing)}
            />
            {!isEmpty && (
              <RacButton aria-label="Clear text" data-testid="search-clear-text" {...stylex.props(s.clear, ui.focusRing)}>
                <span aria-hidden="true">×</span>
              </RacButton>
            )}
          </>
        )}
      </SearchField>
      <ToggleButtonGroup
        aria-label="Status"
        data-testid="status-filter"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[status]}
        onSelectionChange={(keys) => {
          const next = STATUS_CHIPS.find((c) => keys.has(c.id));
          if (next) onStatusChange(next.id);
        }}
        {...stylex.props(s.group)}
      >
        {STATUS_CHIPS.map((c) => (
          <ToggleChip key={c.id} id={c.id} data-testid={`status-${c.id}`}>
            {c.label}
          </ToggleChip>
        ))}
      </ToggleButtonGroup>
      <Button ref={newProductRef} variant="primary" data-testid="new-product" onPress={onNewProduct}>
        + New product
      </Button>
    </div>
  );
}
