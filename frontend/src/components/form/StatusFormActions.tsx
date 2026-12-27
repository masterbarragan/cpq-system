import * as stylex from '@stylexjs/stylex';
import type { Ref } from 'react';
import { space } from '../../design/tokens.stylex';
import { Button } from '../Button';

const s = stylex.create({
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.s8 },
  group: { display: 'flex', flexWrap: 'wrap', gap: space.s8 },
});

interface Props {
  /** The record's current state: it picks "Deactivate" or "Reactivate". */
  active: boolean;
  /** A request is running: every button is disabled. */
  pending: boolean;
  saveDisabled: boolean;
  statusRef: Ref<HTMLButtonElement>;
  saveRef: Ref<HTMLButtonElement>;
  onDeactivate: () => void;
  onReactivate: () => void;
  onCancel: () => void;
}

/**
 * Footer of an edit panel with a status action (slices 006, 020, 022; style guide 4.8): the status button on the left,
 * Cancel + Save on the right. Save submits the surrounding form.
 */
export function StatusFormActions({ active, pending, saveDisabled, statusRef, saveRef, onDeactivate, onReactivate, onCancel }: Props) {
  return (
    <div data-testid="form-actions" {...stylex.props(s.actions)}>
      {/* One element for both labels, so focus stays on it when the state changes. */}
      <Button
        ref={statusRef}
        variant="secondary"
        size="field"
        data-testid={active ? 'deactivate' : 'reactivate'}
        isDisabled={pending}
        onPress={active ? onDeactivate : onReactivate}
      >
        {active ? 'Deactivate' : 'Reactivate'}
      </Button>
      <div data-testid="form-actions-main" {...stylex.props(s.group)}>
        <Button variant="secondary" size="field" data-testid="form-cancel" isDisabled={pending} onPress={onCancel}>
          Cancel
        </Button>
        <Button ref={saveRef} variant="primary" size="field" type="submit" data-testid="form-save" isDisabled={saveDisabled}>
          Save
        </Button>
      </div>
    </div>
  );
}
