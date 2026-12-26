'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';

type Changes = Record<string, string | number | null>;
const NONE = new URLSearchParams();

function write(changes: Changes, how: 'pushState' | 'replaceState') {
  const query = new URLSearchParams(window.location.search);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) query.delete(name);
    else query.set(name, String(value));
  }
  window.history[how](null, '', String(query) ? `?${query}` : window.location.pathname);
}

/** What a screen shows, kept in its address: it can be saved, shared and undone with the back button. The page needs a `Suspense` around it. */
export function useAddress() {
  const params = useSearchParams() ?? NONE, opened = useRef<string>(undefined);
  const show = useCallback((changes: Changes) => write(changes, 'pushState'), []);
  /** For what opens over the screen: the back button of a phone closes it. */
  const open = useCallback((name: string, value: string | number) => { opened.current = name; write({ [name]: value }, 'pushState'); }, []);
  const close = useCallback((name: string) => {
    if (opened.current === name) window.history.back();
    else write({ [name]: null }, 'replaceState');
    opened.current = undefined;
  }, []);
  // Closed with the back button of the browser.
  useEffect(() => { if (opened.current && !params.has(opened.current)) opened.current = undefined; }, [params]);
  return { params, show, open, close };
}
