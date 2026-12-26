import { useEffect } from 'react';

/** Counts a visit to the page of a part or a combo, for the panel. */
export function useVisit(path: string, label: string) {
  useEffect(() => {
    fetch('/api/analytics/pageview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, label }),
    }).catch(() => { /* A visit that is not counted changes nothing for the visitor. */ });
  }, [path, label]);
}
