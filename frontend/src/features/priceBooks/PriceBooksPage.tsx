import * as stylex from '@stylexjs/stylex';
import { useRef, useState } from 'react';
import { useMatch, useNavigate } from 'react-router-dom';
import { usePriceBooks } from '../../api/priceBooks';
import { Button } from '../../components/Button';
import { Panel } from '../../components/Panel';
import { StateBlock } from '../../components/StateBlock';
import { LoadingTable } from '../catalog/LoadingTable';
import { pg } from '../catalog/pageStyles';
import { priceBookCount } from './priceBookCount';
import { PriceBookForm } from './PriceBookForm';
import { PRICE_BOOK_SKELETON, PriceBookTable } from './PriceBookTable';

const LIST_URL = '/price-books';

/**
 * Price book list (slice 015), in the API's order, with the "New price book" panel (slice 016). The panel is a route
 * (/price-books/new) but this page stays mounted, so the table is never remounted when it opens or closes.
 */
export function PriceBooksPage() {
  const navigate = useNavigate();
  const formOpen = useMatch(`${LIST_URL}/new`) !== null;
  const newButton = useRef<HTMLButtonElement>(null);
  const [focusName, setFocusName] = useState(0);
  const priceBooks = usePriceBooks();
  const data = priceBooks.data;
  const showLoading = data === undefined && (priceBooks.isPending || priceBooks.isFetching);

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
          {data !== undefined && <PriceBookTable priceBooks={data.items} onNewPriceBook={openNew} />}
        </Panel>
      </div>
      {formOpen && <PriceBookForm onClose={closePanel} focusSignal={focusName} />}
    </div>
  );
}
