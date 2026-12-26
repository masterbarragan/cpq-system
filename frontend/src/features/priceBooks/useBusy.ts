import { useEffect, type MutableRefObject } from 'react';

/** Tells the page a save is running (it then ignores row clicks); cleared when the panel unmounts. */
export function useBusy(busyRef: MutableRefObject<boolean> | undefined, pending: boolean) {
  useEffect(() => {
    if (!busyRef) return;
    busyRef.current = pending;
    return () => {
      busyRef.current = false;
    };
  }, [busyRef, pending]);
}
