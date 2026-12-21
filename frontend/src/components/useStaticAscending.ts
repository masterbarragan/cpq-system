import { useEffect, type RefObject } from 'react';

/**
 * Fixed-order tables (style guide 4.3): announce the order column as sorted ascending. RAC does not forward aria-* to
 * headers, so it is set on the element, and again when RAC (re)builds the table.
 */
export function useStaticAscending(tableRef: RefObject<HTMLTableElement | null>, columnTestId: string) {
  useEffect(() => {
    const table = tableRef.current;
    if (!table) return;
    const apply = () => table.querySelector(`[data-testid="${columnTestId}"]`)?.setAttribute('aria-sort', 'ascending');
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(table, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [tableRef, columnTestId]);
}
