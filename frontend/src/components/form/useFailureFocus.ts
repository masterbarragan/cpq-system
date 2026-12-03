import { useEffect, useRef, useState, type RefObject } from 'react';

interface Options<F extends string> {
  /** A disabled control cannot take focus: placement waits until the request has settled. */
  pending: boolean;
  focusField: (field: F) => void;
  /** Where focus goes when the user was nowhere sensible any more (usually Save). */
  fallback: RefObject<HTMLElement | null>;
}

/**
 * After a failed save, once the form is editable again: focus goes to the first invalid field, else back to where
 * the user was (or the fallback), instead of falling to <body>.
 */
export function useFailureFocus<F extends string>({ pending, focusField, fallback }: Options<F>) {
  const [request, setRequest] = useState<{ target: F | 'restore'; n: number } | null>(null);
  const handled = useRef(0);
  const last = useRef<HTMLElement | null>(null);
  const focusRef = useRef(focusField);
  useEffect(() => {
    focusRef.current = focusField;
  });

  useEffect(() => {
    if (request === null || pending || handled.current === request.n) return;
    handled.current = request.n;
    if (request.target === 'restore') {
      const el = last.current;
      const target = el && el.isConnected && !el.hasAttribute('disabled') ? el : fallback.current;
      target?.focus();
    } else focusRef.current(request.target);
  }, [request, pending, fallback]);

  return {
    /** Call when a request starts: remembers the focused element. */
    remember: () => {
      last.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    },
    /** Call when it failed: `target` is a field, or 'restore' for "back where I was". */
    request: (target: F | 'restore') => setRequest((prev) => ({ target, n: (prev?.n ?? 0) + 1 })),
  };
}
