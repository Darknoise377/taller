import { useEffect } from 'react';
import { countOpened } from '@/lib/store/visits';

/** Counts a visit to the page of a part or a combo, for the panel. */
export function useVisit(path: string, label: string) {
  useEffect(() => countOpened(path, label), [path, label]);
}
