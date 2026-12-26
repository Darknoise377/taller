'use client';

import { useCallback, useEffect, useState } from 'react';

/** A failure that says what happened. `answer` is all that the store said. */
export class PanelError extends Error {
  constructor(message: string, readonly answer?: Record<string, unknown>) { super(message); }
}

/** Asks the panel for something. The message of a failure is for the person who reads it. */
export async function askPanel<T>(url: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { cache: 'no-store', ...options, headers: { ...(options.body && { 'Content-Type': 'application/json' }), ...options.headers } });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new Error('No hay conexión con la tienda. Revisa tu internet.');
  }
  const answer = await response.json().catch(() => null);
  if (response.status === 401) throw new Error('Tu sesión terminó. Vuelve a entrar al panel.');
  if (!response.ok) throw new PanelError(typeof answer?.error === 'string' ? answer.error : 'La tienda no pudo responder. Intenta otra vez.', answer ?? undefined);
  return answer as T;
}

/** What a screen shows. Changing the question keeps the previous answer in sight until the new one arrives. */
export function usePanelData<T>(url: string) {
  const [state, set] = useState<{ url?: string; data?: T; error?: string }>({});
  const [turn, ask] = useState(0);
  useEffect(() => {
    const stop = new AbortController();
    askPanel<T>(url, { signal: stop.signal })
      .then((data) => { if (!stop.signal.aborted) set({ url, data }); })
      .catch((error: Error) => { if (!stop.signal.aborted) set((before) => ({ ...before, url, error: error.message })); });
    return () => stop.abort();
  }, [url, turn]);
  const reload = useCallback(() => { set((before) => ({ data: before.data })); ask((count) => count + 1); }, []);
  /** What the screen has just saved, without asking for everything again. */
  const change = useCallback((update: (data: T) => T) => set((before) => before.data === undefined ? before : { ...before, data: update(before.data) }), []);
  return { data: state.data, error: state.url === url ? state.error : undefined, loading: state.url !== url, reload, change };
}

/** One thing is done at a time, and what came of it is said next to its button. `work` may answer with the words. */
export function useAction() {
  const [state, set] = useState<{ busy?: boolean; problem?: string; done?: string }>({});
  const run = useCallback(async (work: () => Promise<string | void>) => {
    set({ busy: true });
    try { set({ done: await work() || undefined }); return true; } catch (error) { set({ problem: (error as Error).message }); return false; }
  }, []);
  return { ...state, run };
}
