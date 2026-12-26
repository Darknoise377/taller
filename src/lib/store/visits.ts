/** What a visit does in the store, for the statistics of the panel. Only how many visits, never who. */
export type Step = 'visita' | 'repuesto' | 'carrito' | 'checkout' | 'whatsapp';

/** After half an hour without moving, whoever comes back is another visit. */
const PAUSE = 30 * 60_000;

function tell(path: string, label?: string) {
  const body = JSON.stringify({ path, label });
  // A beacon arrives even when the visitor is already on the way to WhatsApp.
  if (navigator.sendBeacon?.('/api/analytics/pageview', new Blob([body], { type: 'application/json' }))) return;
  fetch('/api/analytics/pageview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true })
    .catch(() => { /* A visit that is not counted changes nothing for the visitor. */ });
}

/** Counts a step once per visit. */
export function countStep(step: Step, now = Date.now()) {
  let fresh: Step[];
  try {
    const visit = JSON.parse(sessionStorage.getItem('visita') ?? 'null') as { last: number; steps: Step[] } | null;
    const known = visit && now - visit.last < PAUSE ? visit.steps : [];
    fresh = [...new Set<Step>(['visita', step])].filter((done) => !known.includes(done));
    sessionStorage.setItem('visita', JSON.stringify({ last: now, steps: [...known, ...fresh] }));
  } catch {
    return; // Without that memory, each page would count as another visit.
  }
  for (const done of fresh) tell(`/${done}`);
}

/** Counts every time that a part or a combo is opened. */
export function countOpened(path: string, name: string) {
  countStep('repuesto');
  tell(path, name);
}

export const isContact = (target: EventTarget | null) => !!(target as Element | null)?.closest?.('a[href^="https://wa.me"]');
