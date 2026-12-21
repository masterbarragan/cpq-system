import * as stylex from '@stylexjs/stylex';
import { usePriceBooks } from '../../api/priceBooks';
import { Button } from '../../components/Button';
import { Panel } from '../../components/Panel';
import { StateBlock } from '../../components/StateBlock';
import { LoadingTable } from '../catalog/LoadingTable';
import { pg } from '../catalog/pageStyles';
import { priceBookCount } from './priceBookCount';
import { PRICE_BOOK_SKELETON, PriceBookTable } from './PriceBookTable';

/** Price book list (slice 015): read-only, in the API's order. */
export function PriceBooksPage() {
  const priceBooks = usePriceBooks();
  const data = priceBooks.data;
  const showLoading = data === undefined && (priceBooks.isPending || priceBooks.isFetching);

  return (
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
      {data !== undefined && <PriceBookTable priceBooks={data.items} />}
    </Panel>
  );
}
