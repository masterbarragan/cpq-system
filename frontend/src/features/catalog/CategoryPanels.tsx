import * as stylex from '@stylexjs/stylex';
import { useCategory, isNotFound } from '../../api/categories';
import { Button } from '../../components/Button';
import { StateBlock } from '../../components/StateBlock';
import { f } from '../../components/form/formStyles';
import { ui } from '../../design/ui';
import { CategoryForm } from './CategoryForm';

/** "New category" panel: nothing to load. */
export function CategoryNewPanel({ onClose, focusSignal }: { onClose: () => void; focusSignal: number }) {
  return <CategoryForm category={null} onClose={onClose} focusSignal={focusSignal} />;
}

interface EditProps {
  /** null: the id in the URL is not a number. */
  id: number | null;
  onClose: () => void;
  /** Changes when the row already being edited is opened again: focus Name. */
  focusSignal: number;
}

/**
 * "Edit category" panel. The page keys it by the id in the URL, so switching rows starts with a clean slate:
 * the query is keyed by id too (no previous data shown), and replies for the previous category find no component.
 */
export function CategoryEditPanel({ id, onClose, focusSignal }: EditProps) {
  const query = useCategory(id);
  const missing = id === null || isNotFound(query.error);

  if (missing) {
    return (
      <section aria-label="Category not found" data-testid="category-not-found" {...stylex.props(ui.panel, f.panel)}>
        <StateBlock
          role="alert"
          data-testid="category-not-found-state"
          tone="error"
          glyph="?"
          title="Category not found"
          text="It may have been removed, or the link is wrong."
        >
          <Button variant="secondary" data-testid="category-back" onPress={onClose}>
            Back to categories
          </Button>
        </StateBlock>
      </section>
    );
  }
  if (query.data !== undefined) return <CategoryForm category={query.data} onClose={onClose} focusSignal={focusSignal} />;
  if (query.isError && !query.isFetching) {
    return (
      <section aria-label="Edit category" data-testid="category-form-error" {...stylex.props(ui.panel, f.panel)}>
        <StateBlock
          role="alert"
          data-testid="category-form-error-state"
          tone="error"
          glyph="!"
          title="Could not load the category"
          text={query.error instanceof Error ? query.error.message : 'Something went wrong.'}
        >
          <Button variant="secondary" data-testid="category-form-retry" onPress={() => void query.refetch()}>
            Retry
          </Button>
          <Button variant="secondary" data-testid="category-form-close" onPress={onClose}>
            Close
          </Button>
        </StateBlock>
      </section>
    );
  }
  return (
    <section aria-label="Edit category" aria-busy="true" data-testid="category-form-loading" {...stylex.props(ui.panel, f.panel)}>
      <p role="status" data-testid="category-form-loading-status" {...stylex.props(f.hint)}>
        Loading category…
      </p>
    </section>
  );
}
