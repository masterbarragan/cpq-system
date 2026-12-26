import * as stylex from '@stylexjs/stylex';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { ui } from '../../design/ui';
import { fieldsNeedFixing } from './serverIssues';
import { f } from './formStyles';

interface Props {
  /** `product-form`, `category-form`, `price-form`: also the prefix of the title test id. */
  testId: string;
  title: string;
  /** Success text for the always-mounted status region. */
  saved: string | null;
  /** Number of fields with an error, and whether the "N fields need fixing" line is due (after a Save attempt). */
  errorCount: number;
  showCount: boolean;
  /** Banner text that belongs to no field (unmapped server errors, 5xx, network, wrong-state 409). */
  formError: string | null;
  /** While true Escape does nothing: nobody leaves a panel with a request in flight. */
  pending: boolean;
  onClose: () => void;
  onPointerDownCapture: (e: PointerEvent<HTMLElement>) => void;
  children: ReactNode;
}

/**
 * Side-panel shell shared by the product, category, price book and price forms (slice 004, 007; the product edit form of 005 builds
 * on it): title, one always-mounted live region for the success message, the error banner, Escape to close.
 */
export function FormPanel({ testId, title, saved, errorCount, showCount, formError, pending, onClose, onPointerDownCapture, children }: Props) {
  const titleId = `${testId}-title`;
  function keyDown(e: KeyboardEvent<HTMLElement>) {
    // An open Select popover handles (and stops) its own Escape; only an unhandled Escape closes the panel.
    if (e.key === 'Escape' && !e.defaultPrevented && !e.nativeEvent.isComposing && !pending) onClose();
  }
  function pointerDown(e: PointerEvent<HTMLElement>) {
    onPointerDownCapture(e);
    // react-aria registers a press on a disabled button too and, as no click follows, focuses and clicks it itself
    // 80 ms later. If the request settled in between, that would move focus or close the panel: the press stops here.
    if (e.target instanceof Element && e.target.closest('button:disabled') !== null) e.stopPropagation();
  }
  return (
    <section aria-labelledby={titleId} data-testid={testId} onKeyDown={keyDown} onPointerDownCapture={pointerDown} {...stylex.props(ui.panel, f.panel)}>
      <h2 id={titleId} data-testid={titleId} {...stylex.props(f.title)}>
        {title}
      </h2>
      {/* One always-mounted live region announces the message once; the banner inside it is plain markup. */}
      <div role="status" data-testid="saved-status" {...stylex.props(f.live)}>
        {saved !== null && (
          <div data-testid="saved-banner" {...stylex.props(f.banner, f.bannerSaved)}>
            <p data-testid="saved-banner-text" {...stylex.props(f.bannerLine)}>
              {saved}
            </p>
          </div>
        )}
      </div>
      {(showCount || formError !== null) && (
        <div role="alert" data-testid="error-banner" {...stylex.props(f.banner, f.bannerError)}>
          {showCount && (
            <p data-testid="error-banner-count" {...stylex.props(f.bannerLine)}>
              {fieldsNeedFixing(errorCount)}
            </p>
          )}
          {formError !== null && (
            <p data-testid="error-banner-message" {...stylex.props(f.bannerLine)}>
              {formError}
            </p>
          )}
        </div>
      )}
      {children}
    </section>
  );
}
