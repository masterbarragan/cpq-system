import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useMatch, useNavigate, useParams } from 'react-router-dom';
import { useCurrencies } from '../../api/currencies';
import { usePriceBook, usePrices } from '../../api/priceBooks';
import { ApiError } from '../../api/request';
import { StatusBadge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Panel } from '../../components/Panel';
import { StateBlock } from '../../components/StateBlock';
import { color, radius, size, space, type } from '../../design/tokens.stylex';
import { ui } from '../../design/ui';
import { hasHiddenPrecision } from '../../lib/money';
import { LoadingTable } from '../catalog/LoadingTable';
import { pg } from '../catalog/pageStyles';
import { PriceBookEditForm } from './PriceBookEditForm';
import { priceCount } from './priceCount';
import { PriceEditPanel } from './PriceEditPanel';
import { PriceForm } from './PriceForm';
import { VALIDITY_LABEL } from './PriceBookTable';
import { PRICE_SKELETON, PriceTable } from './PriceTable';

const LIST_URL = '/price-books';

const s = stylex.create({
  back: {
    display: 'inline-flex',
    alignItems: 'center',
    minHeight: size.target,
    marginInlineStart: space.s12,
    marginBottom: space.s6,
    borderRadius: radius.badge,
    color: color.accentText,
    fontSize: type.small,
    fontWeight: type.wSemi,
    textDecoration: 'none',
  },
  // A 60-character name without spaces wraps inside the header instead of pushing the buttons out.
  title: { borderRadius: radius.badge, minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere' },
  validity: { color: color.textMuted, fontSize: type.body },
  hint: { margin: 0, paddingInline: space.s12, paddingBottom: space.s8, color: color.textMuted, fontSize: type.small },
});

/** A book or price id from the URL: a positive integer, else null ("not found", nothing is requested). */
function parseId(raw: string | undefined): number | null {
  if (raw === undefined || !/^[1-9][0-9]*$/.test(raw)) return null;
  const id = Number(raw); // an id, not money
  return Number.isSafeInteger(id) ? id : null;
}

const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;

/**
 * One price book and its prices (slice 017), with the "Add price" (slice 018), "Edit price" (slice 019) and "Edit price
 * book" (slice 021) panels. The panels are routes (/prices/new, /prices/:priceId/edit, /edit) but this page stays
 * mounted, so the table is never remounted when one opens or closes. One panel at a time: opening another drops what
 * was typed, without asking.
 * Money is shown only once the currencies' decimals are known.
 */
export function PriceBookPage() {
  const navigate = useNavigate();
  const id = parseId(useParams().id);
  const book = usePriceBook(id);
  const prices = usePrices(id);
  const currencies = useCurrencies();
  const minorUnits = useMemo(() => new Map(currencies.data?.items.map((c) => [c.code, c.minor_units])), [currencies.data]);

  const notFound = id === null || isNotFound(book.error) || isNotFound(prices.error);
  const missing = [book, prices, currencies].filter((q) => q.data === undefined);
  // While a Retry is running the skeleton shows again, not the old error.
  const failed = missing.find((q) => q.isError && !q.isFetching);
  const ready = !notFound && missing.length === 0;
  const hasMarker = ready && (prices.data?.items.some((p) => {
    const n = minorUnits.get(p.currency);
    return n !== undefined && hasHiddenPrecision(p.list_price, n);
  }) ?? false);
  const header = notFound ? undefined : book.data;

  // The panel needs a book that exists: an unknown or invalid id on the /prices/new route only says "not found".
  const formOpen = useMatch(`${LIST_URL}/:id/prices/new`) !== null;
  const editRaw = useMatch(`${LIST_URL}/:id/prices/:priceId/edit`)?.params.priceId;
  const editId = parseId(editRaw);
  const detailsOpen = useMatch(`${LIST_URL}/:id/edit`) !== null;
  const busyRef = useRef(false); // set by the open panel while a request of it runs
  const addButton = useRef<HTMLButtonElement>(null);
  const [focusProduct, setFocusProduct] = useState(0);
  const detailsButton = useRef<HTMLButtonElement>(null);
  const [focusName, setFocusName] = useState(0);
  function openForm() {
    // As row clicks: leaving now would unmount the form and a failed save would go unseen.
    if (busyRef.current) return;
    if (formOpen) setFocusProduct((n) => n + 1);
    else navigate(`${LIST_URL}/${id}/prices/new`);
  }
  function closeForm() {
    navigate(`${LIST_URL}/${id}`);
    addButton.current?.focus();
  }
  function openDetails() {
    if (busyRef.current) return;
    // Already open: what is typed stays.
    if (detailsOpen) setFocusName((n) => n + 1);
    else navigate(`${LIST_URL}/${id}/edit`);
  }
  function closeDetails() {
    navigate(`${LIST_URL}/${id}`);
    detailsButton.current?.focus();
  }
  // No "unsaved changes" question between panels: out of scope (019, 021).
  function openEdit(priceId: number) {
    // The row already being edited, or a save in flight (as Cancel and Escape): nothing happens.
    if (priceId === editId || busyRef.current) return;
    navigate(`${LIST_URL}/${id}/prices/${priceId}/edit`);
  }
  /** Back to the row that opened the panel; "+ Add price" when there is no such row. */
  function closeEdit() {
    const row = editId === null ? null : document.querySelector<HTMLElement>(`[data-price-id="${editId}"]`);
    navigate(`${LIST_URL}/${id}`);
    (row ?? addButton.current)?.focus();
  }

  // The row that opened this page is gone, and its focus with it: move it to the title (again once the name replaces
  // the loading title). Not on a direct load, and never away from something the user has focused meanwhile.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const openedInApp = useLocation().key !== 'default';
  const named = header !== undefined;
  useEffect(() => {
    if (openedInApp && document.activeElement === document.body) titleRef.current?.focus();
  }, [openedInApp, named]);

  return (
    <div data-testid="price-book-layout" {...stylex.props(pg.layout)}>
      <div data-testid="price-book-table-column" {...stylex.props(pg.tableCol)}>
        <Panel labelledBy="price-book-title" testId="price-book-page">
          <Link to={LIST_URL} data-testid="back-to-price-books" {...stylex.props(s.back, ui.focusRing)}>
            ← Price books
          </Link>
          {header === undefined ? (
            <h1 ref={titleRef} tabIndex={-1} id="price-book-title" data-testid="price-book-title" {...stylex.props(ui.srOnly)}>
              Price book
            </h1>
          ) : (
            <div data-testid="price-book-head" {...stylex.props(pg.head)}>
              <h1 ref={titleRef} tabIndex={-1} id="price-book-title" data-testid="price-book-title" {...stylex.props(pg.h1, s.title, ui.focusRing)}>
                {header.name}
              </h1>
              <span data-testid="price-book-status">
                <StatusBadge active={header.is_active} />
              </span>
              <span data-testid="validity-line" {...stylex.props(s.validity)}>
                Valid {header.valid_from} → {header.valid_to ?? 'open-ended'} · {VALIDITY_LABEL[header.validity]}
              </span>
              {prices.data !== undefined && (
                <span data-testid="price-count" {...stylex.props(pg.count)}>
                  {priceCount(prices.data.total)}
                </span>
              )}
              <div data-testid="price-book-toolbar" {...stylex.props(pg.bar)}>
                <Button ref={detailsButton} variant="secondary" data-testid="edit-price-book" onPress={openDetails}>
                  Edit details
                </Button>
                <Button ref={addButton} variant="primary" data-testid="add-price" onPress={openForm}>
                  + Add price
                </Button>
              </div>
            </div>
          )}
          {notFound ? (
            <StateBlock data-testid="not-found" title="Price book not found" text="It may have been mistyped in the address.">
              <Button variant="secondary" data-testid="not-found-back" onPress={() => navigate(LIST_URL)}>
                Back to price books
              </Button>
            </StateBlock>
          ) : failed !== undefined ? (
            <StateBlock
              role="alert"
              data-testid="error-state"
              tone="error"
              glyph="!"
              title="Could not load prices"
              text={failed.error instanceof Error ? failed.error.message : 'Something went wrong.'}
            >
              <Button variant="secondary" data-testid="retry" onPress={() => missing.filter((q) => q.isError).forEach((q) => void q.refetch())}>
                Retry
              </Button>
            </StateBlock>
          ) : !ready || prices.data === undefined ? (
            <LoadingTable label="Loading prices" columns={PRICE_SKELETON} />
          ) : (
            <>
              {hasMarker && (
                <p data-testid="precision-hint" {...stylex.props(s.hint)}>
                  Dotted underline: hover or focus for the exact value
                </p>
              )}
              <PriceTable
                prices={prices.data.items}
                minorUnits={minorUnits}
                onAddPrice={openForm}
                editingId={editRaw === undefined ? null : editId}
                onOpen={openEdit}
              />
            </>
          )}
        </Panel>
      </div>
      {detailsOpen && header !== undefined && (
        <PriceBookEditForm key={header.id} book={header} onClose={closeDetails} focusSignal={focusName} busyRef={busyRef} />
      )}
      {formOpen && id !== null && header !== undefined && (
        <PriceForm key={id} bookId={id} onClose={closeForm} focusSignal={focusProduct} busyRef={busyRef} />
      )}
      {editRaw !== undefined && id !== null && header !== undefined && (
        <PriceEditPanel key={`${id}-${editRaw}`} bookId={id} priceId={editId} onClose={closeEdit} busyRef={busyRef} />
      )}
    </div>
  );
}
