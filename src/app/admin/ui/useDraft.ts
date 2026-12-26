'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useUnsaved } from './useUnsaved';

/** What was written and not saved in each form. It waits while the panel stays open. */
const waiting = new Map<string, unknown>();

export interface Written { dirty: boolean; /** It comes from another time that the form was open. */ recovered: boolean; discard: () => void; /** It was saved, or it is not wanted. */ forget: () => void }

/** A form that survives closing it by mistake. Only what was touched is kept, over what the store says today. */
export function useDraft<T extends object>(key: string, base: T) {
  const [touched, touch] = useState(() => (waiting.get(key) ?? {}) as Partial<T>), [recovered, setRecovered] = useState(() => waiting.has(key)), finished = useRef(false);
  const edited = Object.fromEntries(Object.entries(touched).filter(([name, value]) => JSON.stringify(value) !== JSON.stringify(base[name as keyof T]))) as Partial<T>, dirty = Object.keys(edited).length > 0;
  useUnsaved(dirty);
  useEffect(() => {
    if (dirty && !finished.current) waiting.set(key, edited);
    else waiting.delete(key);
  });
  const change = useCallback((changes: Partial<T> | ((now: T) => Partial<T>)) => touch((before) => ({ ...before, ...(typeof changes === 'function' ? changes({ ...base, ...before }) : changes) })), [base]);
  const written: Written = { dirty, recovered, discard: () => { touch({}); setRecovered(false); }, forget: () => { finished.current = true; waiting.delete(key); } };
  return { value: { ...base, ...touched } as T, edited, change, written };
}
