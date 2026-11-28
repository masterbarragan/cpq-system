import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DEFAULT_QUERY, useProducts, type ProductQuery } from '../../api/products';
import { Button } from '../../components/Button';
import { Panel } from '../../components/Panel';
import { StateBlock } from '../../components/StateBlock';
import { color, space, type } from '../../design/tokens.stylex';
import { CatalogToolbar } from './CatalogToolbar';
import { parseCatalogParams, toCatalogParams } from './catalogUrl';
import { LoadingTable } from './LoadingTable';
import { ProductTable } from './ProductTable';

const s = stylex.create({
  head: { display: 'flex', alignItems: 'center', gap: space.s10, paddingInline: space.s12, paddingBottom: space.s10 },
  h1: { margin: 0, fontSize: type.h1, fontWeight: type.wXBold, letterSpacing: '-0.02em' },
  count: { color: color.textMuted, fontWeight: type.wSemi, fontSize: type.count },
});

const DEBOUNCE_MS = 250;

export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useMemo(() => parseCatalogParams(searchParams), [searchParams]);
  const [text, setText] = useState(query.q);
  const committedQ = useRef(query.q);

  /** Each committed change pushes a history entry (Back restores the previous state). */
  function commit(next: ProductQuery, replace = false) {
    setSearchParams(toCatalogParams(next), { replace });
  }

  // Search typing: commit after 250 ms of silence. The first commit of a search pushes an entry; later edits
  // of the same search replace it, so Back leaves the search instead of stepping through every keystroke.
  useEffect(() => {
    const trimmed = text.trim();
    if (trimmed === query.q) return;
    const timer = setTimeout(() => {
      committedQ.current = trimmed;
      commit({ ...query, q: trimmed }, query.q !== '');
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, query]);

  // URL changed from outside (Back/Forward, direct link): show its q in the box.
  useEffect(() => {
    if (query.q !== committedQ.current) {
      committedQ.current = query.q;
      setText(query.q);
    }
  }, [query.q]);

  const products = useProducts(query);
  // Whole-catalog count for the stepper is a separate, unfiltered query (AppShell).
  // After Retry the query stays in the error state while refetching: show the skeleton, not the stale error.
  const showLoading = products.isPending || (products.isError && products.isFetching);
  const total = products.data?.total;

  return (
    <Panel labelledBy="catalog-title" testId="catalog-panel">
      <div data-testid="catalog-head" {...stylex.props(s.head)}>
        <h1 id="catalog-title" data-testid="catalog-title" {...stylex.props(s.h1)}>
          Catalog
        </h1>
        {total !== undefined && (
          <span data-testid="product-count" {...stylex.props(s.count)}>
            {total} {total === 1 ? 'product' : 'products'}
          </span>
        )}
        <CatalogToolbar
          text={text}
          onTextChange={setText}
          onTextClear={() => {
            setText('');
            if (query.q !== '') {
              committedQ.current = '';
              commit({ ...query, q: '' }, true);
            }
          }}
          status={query.status}
          onStatusChange={(status) => commit({ ...query, status })}
        />
      </div>
      {showLoading && <LoadingTable />}
      {products.isError && !products.isFetching && (
        <StateBlock
          role="alert"
          data-testid="error-state"
          tone="error"
          glyph="!"
          title="Could not load products"
          text={products.error instanceof Error ? products.error.message : 'Something went wrong.'}
        >
          <Button variant="secondary" data-testid="retry" isDisabled={products.isFetching} onPress={() => void products.refetch()}>
            Retry
          </Button>
        </StateBlock>
      )}
      {products.isSuccess && (
        <ProductTable
          products={products.data.items}
          query={query}
          busy={products.isFetching}
          onSortChange={(sort, order) => commit({ ...query, sort, order })}
          onClearSearch={() => {
            setText('');
            committedQ.current = '';
            commit({ ...query, q: '', status: DEFAULT_QUERY.status });
          }}
        />
      )}
    </Panel>
  );
}
