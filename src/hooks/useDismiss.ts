import { useEffect, type RefObject } from 'react';

/** Closes what opened over the page when the visitor presses Escape or touches outside of it. `close` must not change on every render. */
export function useDismiss(inside: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Whatever had the focus leaves with the panel: the keyboard goes on from the button that opened it, not from the top of the page.
      inside.current?.querySelector<HTMLElement>('[aria-expanded]')?.focus();
      close();
    };
    const touch = (event: PointerEvent) => { if (!inside.current?.contains(event.target as Node)) close(); };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', touch);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', touch);
    };
  }, [inside, open, close]);
}
