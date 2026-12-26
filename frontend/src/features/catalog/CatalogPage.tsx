import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useMatch, useNavigate, useSearchParams } from 'react-router-dom';
import { DEFAULT_QUERY, useProducts, type ProductQuery } from '../../api/products';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Panel } from '../../components/Panel';
import { StateBlock } from '../../components/StateBlock';
import { CatalogToolbar } from './CatalogToolbar';
import { parseCatalogParams, toCatalogParams } from './catalogUrl';
import { LoadingTable } from './LoadingTable';
import { parseProductId, type DraftState } from './productForm';
import { pg } from './pageStyles';
import { ProductEditPanel } from './ProductEditPanel';
import { ProductFormPanel } from './ProductFormPanel';
import { ProductTable } from './ProductTable';

const DEBOUNCE_MS = 250;

export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useMemo(() => parseCatalogParams(searchParams), [searchParams]);
  const navigate = useNavigate();
  const location = useLocation();
  const formOpen = useMatch('/catalog/new') !== null;
  const editMatch = useMatch('/catalog/:id/edit');
  const editRaw = editMatch?.params.id;
  const editId = parseProductId(editRaw);
  const newProductButton = useRef<HTMLButtonElement>(null);
  const [focusSku, setFocusSku] = useState(0);
  const [text, setText] = useState(query.q);
  const committedQ = useRef(query.q);
  const draftRef = useRef<(() => DraftState) | null>(null); // set by the open New / Edit product form
  const openPanel = formOpen ? 'new' : editMatch !== null ? `edit-${editRaw}` : null;
  // The row click waiting for an answer, and the panel it was asked about.
  const [ask, setAsk] = useState<{ row: number; panel: string | null; storedSku?: string } | null>(null);

  // Nothing waits when that panel is gone (Cancel, Escape, Back, ...): no stale dialog on the next one.
  if (ask !== null && ask.panel !== openPanel) setAsk(null);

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
  function goEdit(id: number) {
    navigate({ pathname: `/catalog/${id}/edit`, search: location.search });
  }
  function openEdit(id: number) {
    if (id === editId) return; // the row already being edited: nothing to ask, no second history entry
    // Slices 024 and 025: a row click must not silently throw away what is typed in the open product panel.
    const draft = draftRef.current?.();
    if (draft?.saving) return; // a request is running: same as Cancel and Escape (004)
    if (draft?.dirty) {
      setAsk({ row: id, panel: openPanel, storedSku: draft.storedSku });
      return;
    }
    goEdit(id);
  }
  function keepEditing() {
    const id = ask?.row;
    setAsk(null);
    // RAC gives focus back to the opener when the dialog closes; the row is the fallback if the table was rebuilt.
    if (id !== undefined) {
      requestAnimationFrame(() => {
        if (!document.querySelector('[role="alertdialog"]')) document.querySelector<HTMLElement>(`[data-product-id="${id}"]`)?.focus();
      });
    }
  }
  function discard() {
    const id = ask?.row;
    setAsk(null);
    if (id !== undefined) goEdit(id);
  }
  /** Closing returns focus to the row that opened the panel; "+ New product" for the new panel or an unknown id. */
  function closeForm() {
    const row = editId === null ? null : document.querySelector<HTMLElement>(`[data-product-id="${editId}"]`);
    navigate({ pathname: '/catalog', search: location.search });
    (row ?? newProductButton.current)?.focus();
  }

  const products = useProducts(query);
  // Whole-catalog count for the stepper is a separate, unfiltered query (AppShell).
  // After Retry the query stays in the error state while refetching: show the skeleton, not the stale error.
  const showLoading = products.isPending || (products.isError && products.isFetching);
  const total = products.data?.total;

  return (
    <div data-testid="catalog-layout" {...stylex.props(pg.layout)}>
      <div data-testid="catalog-table-column" {...stylex.props(pg.tableCol)}>
        <Panel labelledBy="catalog-title" testId="catalog-panel">
          <div data-testid="catalog-head" {...stylex.props(pg.head)}>
            <h1 id="catalog-title" data-testid="catalog-title" {...stylex.props(pg.h1)}>
              Catalog
            </h1>
            {total !== undefined && (
              <span data-testid="product-count" {...stylex.props(pg.count)}>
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
              editingId={editMatch !== null ? editId : null}
              onOpen={openEdit}
              onClearSearch={() => {
                setText('');
                committedQ.current = '';
                commit({ ...query, q: '', status: DEFAULT_QUERY.status });
              }}
            />
          )}
        </Panel>
      </div>
      {formOpen && <ProductFormPanel onClose={closeForm} focusSignal={focusSku} draftRef={draftRef} />}
      <ConfirmDialog
        isOpen={ask !== null && ask.panel === openPanel}
        title={ask?.storedSku === undefined ? 'Discard the new product?' : `Discard your changes to ${ask.storedSku}?`}
        text={`What you ${ask?.storedSku === undefined ? 'typed' : 'changed'} has not been saved and will be lost.`}
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        onCancel={keepEditing}
        onConfirm={discard}
      />
      {editMatch !== null && <ProductEditPanel key={editRaw} id={editId} onClose={closeForm} draftRef={draftRef} />}
    </div>
  );
}
