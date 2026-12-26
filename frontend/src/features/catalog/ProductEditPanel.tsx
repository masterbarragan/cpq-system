import * as stylex from '@stylexjs/stylex';
import type { MutableRefObject } from 'react';
import { isNotFound } from '../../api/categories';
import { useProduct } from '../../api/products';
import { Button } from '../../components/Button';
import { StateBlock } from '../../components/StateBlock';
import { f } from '../../components/form/formStyles';
import { color, radius, size, space } from '../../design/tokens.stylex';
import { ui } from '../../design/ui';
import { ProductEditForm } from './ProductEditForm';
import type { DraftState } from './productForm';

const s = stylex.create({
  skeleton: { display: 'flex', flexDirection: 'column', gap: space.s6 },
  skelLabel: { display: 'block', width: '30%', height: space.s10, borderRadius: radius.badge, backgroundColor: color.surfaceDisabled },
  skelInput: { display: 'block', width: '100%', height: size.target, borderRadius: radius.control, backgroundColor: color.surfaceDisabled },
});

interface Props {
  /** null: the id in the URL is not a number. */
  id: number | null;
  onClose: () => void;
  /** Handed to the form: there is nothing to lose while loading, not found or failed (slice 025). */
  draftRef?: MutableRefObject<(() => DraftState) | null>;
}

/**
 * "Edit product" panel states (slice 005): skeleton while loading, "Product not found" for a 404 (or an id that is not
 * a number), a retry for any other failure, else the form. The page keys it by the id in the URL.
 */
export function ProductEditPanel({ id, onClose, draftRef }: Props) {
  const query = useProduct(id);

  if (id === null || isNotFound(query.error)) {
    return (
      <section aria-label="Product not found" data-testid="product-not-found" {...stylex.props(ui.panel, f.panel)}>
        <StateBlock
          role="alert"
          data-testid="error-state"
          tone="error"
          glyph="?"
          title="Product not found"
          text="It may have been removed, or the link is wrong."
        >
          <Button variant="secondary" data-testid="product-back" onPress={onClose}>
            Back to catalog
          </Button>
        </StateBlock>
      </section>
    );
  }
  if (query.data !== undefined) return <ProductEditForm product={query.data} onClose={onClose} draftRef={draftRef} />;
  if (query.isError && !query.isFetching) {
    return (
      <section aria-label="Edit product" data-testid="product-form-error" {...stylex.props(ui.panel, f.panel)}>
        <StateBlock
          role="alert"
          data-testid="product-form-error-state"
          tone="error"
          glyph="!"
          title="Could not load the product"
          text={query.error instanceof Error ? query.error.message : 'Something went wrong.'}
        >
          <Button variant="secondary" data-testid="product-form-retry" onPress={() => void query.refetch()}>
            Retry
          </Button>
          <Button variant="secondary" data-testid="product-form-close" onPress={onClose}>
            Close
          </Button>
        </StateBlock>
      </section>
    );
  }
  return (
    <section aria-label="Edit product" aria-busy="true" data-testid="product-form-loading" {...stylex.props(ui.panel, f.panel)}>
      <p role="status" data-testid="product-form-loading-status" {...stylex.props(ui.srOnly)}>
        Loading product…
      </p>
      <div aria-hidden="true" data-testid="product-form-skeleton" {...stylex.props(f.form)}>
        {['sku', 'name', 'category'].map((field) => (
          <div key={field} data-testid={`product-form-skeleton-${field}`} {...stylex.props(s.skeleton)}>
            <span {...stylex.props(s.skelLabel)} />
            <span {...stylex.props(s.skelInput)} />
          </div>
        ))}
      </div>
    </section>
  );
}
