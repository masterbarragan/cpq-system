import { useEffect, useRef, type PointerEvent } from 'react';

/**
 * Blur errors that wait for a click to finish. A blur error adds a line and moves everything below it; if that
 * happened between pointer-down and pointer-up on a button, the click would be lost. So while the pointer is down on
 * anything but a text field, blur results are held back until the pointer is released.
 */
export function useDeferredBlur<F extends string>(apply: (fields: F[]) => void) {
  const applyRef = useRef(apply);
  useEffect(() => {
    applyRef.current = apply;
  });
  const suppress = useRef(false);
  const pressing = useRef(false);
  const held = useRef<Set<F>>(new Set());

  function handleBlur(field: F) {
    if (suppress.current) return;
    if (pressing.current) held.current.add(field);
    else applyRef.current([field]);
  }

  function pointerDown(e: PointerEvent<HTMLElement>) {
    if (e.target instanceof Element && e.target.closest('input, textarea')) return;
    pressing.current = true;
    const release = () => {
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      setTimeout(() => {
        pressing.current = false;
        const fields = [...held.current];
        held.current.clear();
        if (fields.length > 0) applyRef.current(fields);
      }, 0);
    };
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
  }

  return {
    handleBlur,
    pointerDown,
    /** Forget held blurs (Save validates everything itself; a deferred blur must not fire on a form we reset). */
    clearHeld: () => held.current.clear(),
    /** Run `fn` (a programmatic focus move) without its blur raising an error. */
    withoutBlur: (fn: () => void) => {
      suppress.current = true;
      fn();
      suppress.current = false;
    },
  };
}
