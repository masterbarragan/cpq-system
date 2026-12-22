import * as stylex from '@stylexjs/stylex';
import { useRef, useState } from 'react';
import { useMatch, useNavigate } from 'react-router-dom';
import { usePriceBooks } from '../../api/priceBooks';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Panel } from '../../components/Panel';
import { StateBlock } from '../../components/StateBlock';
import { LoadingTable } from '../catalog/LoadingTable';
import { pg } from '../catalog/pageStyles';
import { priceBookCount } from './priceBookCount';
import { PriceBookForm } from './PriceBookForm';
import type { DraftState } from './priceBookRules';
import { PRICE_BOOK_SKELETON, PriceBookTable } from './PriceBookTable';

const LIST_URL = '/price-books';

/**
 * Price book list (slice 015), in the API's order, with the "New price book" panel (slice 016). The panel is a route
 * (/price-books/new) but this page stays mounted, so the table is never remounted when it opens or closes.
 * A row opens the book (slice 017); unsaved input in the panel is asked about first, as in slice 024.
 */
export function PriceBooksPage() {
  const navigate = useNavigate();
  const formOpen = useMatch(`${LIST_URL}/new`) !== null;
  const newButton = useRef<HTMLButtonElement>(null);
  const [focusName, setFocusName] = useState(0);
  const draftRef = useRef<(() => DraftState) | null>(null); // set by the open panel
  const [discardFor, setDiscardFor] = useState<number | null>(null); // row whose click is waiting for an answer
  const priceBooks = usePriceBooks();
  const data = priceBooks.data;
  const showLoading = data === undefined && (priceBooks.isPending || priceBooks.isFetching);

  // Nothing waits when the panel is gone (Back, stepper, ...): no stale dialog on the next "New price book".
  if (!formOpen && discardFor !== null) setDiscardFor(null);

  const goOpen = (id: number) => navigate(`${LIST_URL}/${id}`);
  function openBook(id: number) {
    const draft = formOpen ? draftRef.current?.() : undefined;
    if (draft?.saving) return; // the create request is running: same as Cancel and Escape
    if (draft?.dirty) setDiscardFor(id);
    else goOpen(id);
  }
  function keepEditing() {
    const id = discardFor;
    setDiscardFor(null);
    // RAC gives focus back to the opener when the dialog closes; the row is the fallback if the table was rebuilt.
    if (id !== null) {
      requestAnimationFrame(() => {
        if (!document.querySelector('[role="alertdialog"]')) document.querySelector<HTMLElement>(`[data-testid="price-book-row-${id}"]`)?.focus();
      });
    }
  }
  function discard() {
    const id = discardFor;
    setDiscardFor(null);
    if (id !== null) goOpen(id);
  }
  function openNew() {
    if (formOpen) setFocusName((n) => n + 1);
    else navigate(`${LIST_URL}/new`);
  }
  function closePanel() {
    navigate(LIST_URL);
    newButton.current?.focus();
  }

  return (
    <div data-testid="price-books-layout" {...stylex.props(pg.layout)}>
      <div data-testid="price-books-table-column" {...stylex.props(pg.tableCol)}>
        <Panel labelledBy="price-books-title" testId="price-books-page">
          <div data-testid="price-books-head" {...stylex.props(pg.head)}>
            <h1 id="price-books-title" data-testid="price-books-page-title" {...stylex.props(pg.h1)}>
              Price books
            </h1>
            {data !== undefined && (
              <span data-testid="price-book-count" {...stylex.props(pg.count)}>
                {priceBookCount(data.total)}
              </span>
            )}
            <div data-testid="price-books-toolbar" {...stylex.props(pg.bar)}>
              <Button ref={newButton} variant="primary" data-testid="new-price-book" onPress={openNew}>
                + New price book
              </Button>
            </div>
          </div>
          {showLoading && <LoadingTable label="Loading price books" columns={PRICE_BOOK_SKELETON} />}
          {data === undefined && priceBooks.isError && !priceBooks.isFetching && (
            <StateBlock
              role="alert"
              data-testid="error-state"
              tone="error"
              glyph="!"
              title="Could not load price books"
              text={priceBooks.error instanceof Error ? priceBooks.error.message : 'Something went wrong.'}
            >
              <Button variant="secondary" data-testid="retry" onPress={() => void priceBooks.refetch()}>
                Retry
              </Button>
            </StateBlock>
          )}
          {data !== undefined && <PriceBookTable priceBooks={data.items} onOpen={openBook} onNewPriceBook={openNew} />}
        </Panel>
      </div>
      {formOpen && <PriceBookForm onClose={closePanel} focusSignal={focusName} draftRef={draftRef} />}
      <ConfirmDialog
        isOpen={formOpen && discardFor !== null}
        title="Discard the new price book?"
        text="What you typed has not been saved and will be lost."
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        onCancel={keepEditing}
        onConfirm={discard}
      />
    </div>
  );
}
