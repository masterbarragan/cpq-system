import * as stylex from '@stylexjs/stylex';
import { useRef, useState } from 'react';
import { useMatch, useNavigate } from 'react-router-dom';
import { useCategories } from '../../api/categories';
import { Button } from '../../components/Button';
import { Panel } from '../../components/Panel';
import { StateBlock } from '../../components/StateBlock';
import { categoryCount, parseCategoryId } from './categoryRules';
import { CategoryEditPanel, CategoryNewPanel } from './CategoryPanels';
import { CategoryTable } from './CategoryTable';
import { CATEGORY_COLUMNS, LoadingTable } from './LoadingTable';
import { pg } from './pageStyles';

const LIST_URL = '/catalog/categories';

/**
 * Categories screen (slice 007). The panel is a route (/new, /:id/edit) but this page stays mounted, so the table
 * is never remounted or refetched when the panel opens, switches or closes.
 */
export function CategoriesPage() {
  const navigate = useNavigate();
  const newMatch = useMatch(`${LIST_URL}/new`);
  const editMatch = useMatch(`${LIST_URL}/:id/edit`);
  const editRaw = editMatch?.params.id;
  const editId = parseCategoryId(editRaw);
  const newButton = useRef<HTMLButtonElement>(null);
  const [focusName, setFocusName] = useState(0);
  const categories = useCategories('all');
  const data = categories.data;
  const showLoading = data === undefined && (categories.isPending || categories.isFetching);
  const total = data?.total;

  function openNew() {
    if (newMatch !== null) setFocusName((n) => n + 1);
    else navigate(`${LIST_URL}/new`);
  }
  function openEdit(id: number) {
    // The row already being edited: no second history entry, just back to Name.
    if (id === editId) setFocusName((n) => n + 1);
    else navigate(`${LIST_URL}/${id}/edit`);
  }
  /** Closing returns focus to the row that opened the panel; "+ New category" for the new panel or an unknown id. */
  function closePanel() {
    const row = editId === null ? null : document.querySelector<HTMLElement>(`[data-testid="category-row-${editId}"]`);
    navigate(LIST_URL);
    (row ?? newButton.current)?.focus();
  }

  return (
    <div data-testid="categories-layout" {...stylex.props(pg.layout)}>
      <div data-testid="categories-table-column" {...stylex.props(pg.tableCol)}>
        <Panel labelledBy="categories-title" testId="categories-panel">
          <div data-testid="categories-head" {...stylex.props(pg.head)}>
            <h1 id="categories-title" data-testid="categories-title" {...stylex.props(pg.h1)}>
              Categories
            </h1>
            {total !== undefined && (
              <span data-testid="category-count" {...stylex.props(pg.count)}>
                {categoryCount(total)}
              </span>
            )}
            <div data-testid="categories-toolbar" {...stylex.props(pg.bar)}>
              <Button ref={newButton} variant="primary" data-testid="new-category" onPress={openNew}>
                + New category
              </Button>
            </div>
          </div>
          {showLoading && <LoadingTable label="Loading categories" columns={CATEGORY_COLUMNS} />}
          {data === undefined && categories.isError && !categories.isFetching && (
            <StateBlock
              role="alert"
              data-testid="error-state"
              tone="error"
              glyph="!"
              title="Could not load categories"
              text={categories.error instanceof Error ? categories.error.message : 'Something went wrong.'}
            >
              <Button variant="secondary" data-testid="retry" isDisabled={categories.isFetching} onPress={() => void categories.refetch()}>
                Retry
              </Button>
            </StateBlock>
          )}
          {data !== undefined && (
            <CategoryTable categories={data.items} editingId={editMatch !== null ? editId : null} onOpen={openEdit} onNewCategory={openNew} />
          )}
        </Panel>
      </div>
      {newMatch !== null && <CategoryNewPanel onClose={closePanel} focusSignal={focusName} />}
      {editMatch !== null && <CategoryEditPanel key={editRaw} id={editId} onClose={closePanel} focusSignal={focusName} />}
    </div>
  );
}
