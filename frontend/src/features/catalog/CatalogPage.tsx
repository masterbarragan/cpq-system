import * as stylex from '@stylexjs/stylex';
import { useProducts } from '../../api/products';
import { Button } from '../../components/Button';
import { Panel } from '../../components/Panel';
import { StateBlock } from '../../components/StateBlock';
import { color, space, type } from '../../design/tokens.stylex';
import { LoadingTable } from './LoadingTable';
import { ProductTable } from './ProductTable';

const s = stylex.create({
  head: { display: 'flex', alignItems: 'baseline', gap: space.s10, paddingInline: space.s12, paddingBottom: space.s10 },
  h1: { margin: 0, fontSize: type.h1, fontWeight: type.wXBold, letterSpacing: '-0.02em' },
  count: { color: color.textMuted, fontWeight: type.wSemi, fontSize: type.count },
});

export function CatalogPage() {
  const products = useProducts();
  // After Retry the query stays in the error state while refetching: show the skeleton, not the stale error.
  const showLoading = products.isPending || (products.isError && products.isFetching);
  const total = products.data?.total;

  return (
    <Panel labelledBy="catalog-title" testId="catalog-panel">
      <div {...stylex.props(s.head)}>
        <h1 id="catalog-title" {...stylex.props(s.h1)}>
          Catalog
        </h1>
        {total !== undefined && (
          <span data-testid="product-count" {...stylex.props(s.count)}>
            {total} {total === 1 ? 'product' : 'products'}
          </span>
        )}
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
      {products.isSuccess && <ProductTable products={products.data.items} />}
    </Panel>
  );
}
