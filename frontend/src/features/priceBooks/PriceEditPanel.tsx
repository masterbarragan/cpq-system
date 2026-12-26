import * as stylex from '@stylexjs/stylex';
import type { MutableRefObject } from 'react';
import { usePrice } from '../../api/priceBooks';
import { ApiError } from '../../api/request';
import { Button } from '../../components/Button';
import { StateBlock } from '../../components/StateBlock';
import { f } from '../../components/form/formStyles';
import { ui } from '../../design/ui';
import { PriceEditForm } from './PriceEditForm';

interface Props {
  bookId: number;
  /** null: the id in the URL is not a number. */
  priceId: number | null;
  onClose: () => void;
  busyRef: MutableRefObject<boolean>;
}

/**
 * "Edit price" panel states (slice 019): skeleton while loading, "Price not found" for a 404 (unknown, or another
 * book's price) or an id that is not a number, a retry for any other failure, else the form. The page keys it by the
 * ids in the URL, so nothing of one price, and no late reply for it, can reach another.
 */
export function PriceEditPanel({ bookId, priceId, onClose, busyRef }: Props) {
  const query = usePrice(bookId, priceId);
  const notFound = priceId === null || (query.error instanceof ApiError && query.error.status === 404);

  if (notFound) {
    return (
      <section aria-label="Price not found" data-testid="price-not-found" {...stylex.props(ui.panel, f.panel)}>
        <StateBlock
          role="alert"
          data-testid="error-state"
          tone="error"
          glyph="?"
          title="Price not found"
          text="It is not in this price book, or the link is wrong."
        >
          <Button variant="secondary" data-testid="price-back" onPress={onClose}>
            Back to price book
          </Button>
        </StateBlock>
      </section>
    );
  }
  // A failed re-read keeps the form, and what is typed in it.
  if (query.data !== undefined) return <PriceEditForm price={query.data} onClose={onClose} busyRef={busyRef} />;
  if (query.isError && !query.isFetching) {
    return (
      <section aria-label="Edit price" data-testid="price-form-error" {...stylex.props(ui.panel, f.panel)}>
        <StateBlock
          role="alert"
          data-testid="price-form-error-state"
          tone="error"
          glyph="!"
          title="Could not load the price"
          text={query.error instanceof Error ? query.error.message : 'Something went wrong.'}
        >
          <Button variant="secondary" data-testid="price-form-retry" onPress={() => void query.refetch()}>
            Retry
          </Button>
          <Button variant="secondary" data-testid="price-form-close" onPress={onClose}>
            Close
          </Button>
        </StateBlock>
      </section>
    );
  }
  return (
    <section aria-label="Edit price" aria-busy="true" data-testid="price-form-loading" {...stylex.props(ui.panel, f.panel)}>
      <p role="status" data-testid="price-form-loading-status" {...stylex.props(ui.srOnly)}>
        Loading price…
      </p>
      <div aria-hidden="true" data-testid="price-form-skeleton" {...stylex.props(f.form)}>
        {['product', 'currency', 'list-price'].map((field) => (
          <div key={field} data-testid={`price-form-skeleton-${field}`} {...stylex.props(f.skeleton)}>
            <span {...stylex.props(f.skelLabel)} />
            <span {...stylex.props(f.skelInput)} />
          </div>
        ))}
      </div>
    </section>
  );
}
