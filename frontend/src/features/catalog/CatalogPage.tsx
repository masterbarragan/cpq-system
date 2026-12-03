import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useMatch, useNavigate, useSearchParams } from 'react-router-dom';
import { DEFAULT_QUERY, useProducts, type ProductQuery } from '../../api/products';
import { Button } from '../../components/Button';
import { Panel } from '../../components/Panel';
import { StateBlock } from '../../components/StateBlock';
import { color, size, space, type } from '../../design/tokens.stylex';
import { CatalogToolbar } from './CatalogToolbar';
import { parseCatalogParams, toCatalogParams } from './catalogUrl';
import { LoadingTable } from './LoadingTable';
import { ProductFormPanel } from './ProductFormPanel';
import { ProductTable } from './ProductTable';

const s = stylex.create({
  layout: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: space.s18 },
  tableCol: { flexGrow: 1, flexShrink: 1, flexBasis: `calc(${size.formPanel} * 1.5)`, minWidth: 0 },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space.s10, paddingInline: space.s12, paddingBottom: space.s10 },
  h1: { margin: 0, fontSize: type.h1, fontWeight: type.wXBold, letterSpacing: '-0.02em' },
  count: { color: color.textMuted, fontWeight: type.wSemi, fontSize: type.count },
});

const DEBOUNCE_MS = 250;

export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useMemo(() => parseCatalogParams(searchParams), [searchParams]);
  const navigate = useNavigate();
  const location = useLocation();
  const formOpen = useMatch('/catalog/new') !== null;
  const newProductButton = useRef<HTMLButtonElement>(null);
  const [focusSku, setFocusSku] = useState(0);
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
  }, [text, query, location.pathname]); // a pending commit must be re-armed against the new pathname

  // URL changed from outside (Back/Forward, direct link): show its q in the box.
  useEffect(() => {
    if (query.q !== committedQ.current) {
      committedQ.current = query.q;
      setText(query.q);
    }
  }, [query.q]);

  // The panel is a route (/catalog/new) but the page stays mounted; the search params travel with it.
  function openForm() {
    if (formOpen) setFocusSku((n) => n + 1);
    else navigate({ pathname: '/catalog/new', search: location.search });
  }
  function closeForm() {
    navigate({ pathname: '/catalog', search: location.search });
    newProductButton.current?.focus();
  }

  const products = useProducts(query);
  // Whole-catalog count for the stepper is a separate, unfiltered query (AppShell).
  // After Retry the query stays in the error state while refetching: show the skeleton, not the stale error.
  const showLoading = products.isPending || (products.isError && products.isFetching);
  const total = products.data?.total;

  return (
    <div data-testid="catalog-layout" {...stylex.props(s.layout)}>
      <div data-testid="catalog-table-column" {...stylex.props(s.tableCol)}>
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
              onNewProduct={openForm}
              newProductRef={newProductButton}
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
              onNewProduct={openForm}
              onClearSearch={() => {
                setText('');
                committedQ.current = '';
                commit({ ...query, q: '', status: DEFAULT_QUERY.status });
              }}
            />
          )}
        </Panel>
      </div>
      {formOpen && <ProductFormPanel onClose={closeForm} focusSignal={focusSku} />}
    </div>
  );
}
