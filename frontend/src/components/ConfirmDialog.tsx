import * as stylex from '@stylexjs/stylex';
import { useId } from 'react';
import { Dialog, Modal, ModalOverlay } from 'react-aria-components';
import { color, size, space, type } from '../design/tokens.stylex';
import { ui } from '../design/ui';
import { Button } from './Button';

const s = stylex.create({
  overlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 10,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.overlay,
  },
  modal: { width: size.dialogWidth, maxWidth: `calc(100% - ${space.s24})` },
  dialog: {
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    gap: space.s12,
    padding: space.s20,
    borderWidth: size.border,
    borderStyle: 'solid',
    borderColor: color.borderControl,
    outline: 'none',
    color: color.text,
  },
  title: { margin: 0, fontSize: type.h2, fontWeight: type.wXBold, letterSpacing: '-0.02em' },
  text: { margin: 0, fontSize: type.body, color: color.textMuted },
  actions: { display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: space.s8 },
});

interface Props {
  isOpen: boolean;
  title: string;
  text: string;
  confirmLabel: string;
  /** Label of the safe button (it takes the focus). Default "Cancel". */
  cancelLabel?: string;
  /** Safe button, Escape. The scrim does nothing (isDismissable is false). */
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Confirmation dialog (style guide 4.13): RAC ModalOverlay + Modal + Dialog with role="alertdialog". The safe
 * button takes the focus when it opens; RAC traps focus and gives it back to the opener when it closes.
 */
export function ConfirmDialog({ isOpen, title, text, confirmLabel, cancelLabel = 'Cancel', onCancel, onConfirm }: Props) {
  const titleId = useId();
  const textId = useId();
  return (
    <ModalOverlay
      isOpen={isOpen}
      isDismissable={false}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      data-testid="confirm-overlay"
      {...stylex.props(s.overlay)}
    >
      <Modal {...stylex.props(s.modal)}>
        <Dialog
          role="alertdialog"
          aria-labelledby={titleId}
          aria-describedby={textId}
          data-testid="confirm-dialog"
          {...stylex.props(ui.panel, s.dialog)}
        >
          <h2 id={titleId} data-testid="confirm-title" {...stylex.props(s.title)}>
            {title}
          </h2>
          <p id={textId} data-testid="confirm-text" {...stylex.props(s.text)}>
            {text}
          </p>
          <div data-testid="confirm-actions" {...stylex.props(s.actions)}>
            <Button autoFocus variant="secondary" size="field" data-testid="confirm-cancel" onPress={onCancel}>
              {cancelLabel}
            </Button>
            <Button variant="primary" size="field" data-testid="confirm-ok" onPress={onConfirm}>
              {confirmLabel}
            </Button>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
