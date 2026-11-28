import {
  DEFAULT_QUERY,
  MAX_QUERY_LENGTH,
  SORT_FIELDS,
  STATUS_FILTERS,
  type ProductQuery,
  type ProductSort,
  type SortOrder,
  type StatusFilter,
} from '../../api/products';

function oneOf<T extends string>(allowed: readonly T[], value: string | null, fallback: T): T {
  return allowed.find((a) => a === value) ?? fallback;
}

/** URL -> query. Unknown values fall back to the defaults, so an invalid value never reaches the API. */
export function parseCatalogParams(params: URLSearchParams): ProductQuery {
  return {
    q: (params.get('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH),
    sort: oneOf<ProductSort>(SORT_FIELDS, params.get('sort'), DEFAULT_QUERY.sort),
    order: oneOf<SortOrder>(['asc', 'desc'], params.get('order'), DEFAULT_QUERY.order),
    status: oneOf<StatusFilter>(STATUS_FILTERS, params.get('status'), DEFAULT_QUERY.status),
  };
}

/** Query -> URL. Defaults are omitted. */
export function toCatalogParams(query: ProductQuery): URLSearchParams {
  const params = new URLSearchParams();
  const q = query.q.trim();
  if (q !== '') params.set('q', q);
  if (query.sort !== DEFAULT_QUERY.sort) params.set('sort', query.sort);
  if (query.order !== DEFAULT_QUERY.order) params.set('order', query.order);
  if (query.status !== DEFAULT_QUERY.status) params.set('status', query.status);
  return params;
}
