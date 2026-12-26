'use client';

import { useCallback, useEffect, useState } from 'react';
import { asItem, rowChanges, rowProblem, saveEach, type CatalogueItem, type RowEdit } from '@/lib/panel/catalogue';
import { askPanel, PanelError } from '../ui/usePanelData';
import { useUnsaved } from '../ui/useUnsaved';

/** What was written in the list and not saved. It waits while the panel stays open. */
let kept: Record<string, RowEdit> = {};
const without = <T,>(record: Record<string, T>, id: string) => Object.fromEntries(Object.entries(record).filter(([other]) => other !== id));

/** Several parts written in the list and saved together. `onItem` receives what the store has of each one. */
export function useRowEdits(items: CatalogueItem[], onItem: (item: CatalogueItem) => void) {
  const [edits, setEdits] = useState(() => kept), [problems, setProblems] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<{ done: number; total: number }>(), [done, setDone] = useState<string>();
  const changed = items.flatMap((item) => { const changes = edits[item.id] && rowChanges(item, edits[item.id]); return changes ? [{ item, changes, problem: rowProblem(edits[item.id]) }] : []; });

  useEffect(() => { kept = edits; }, [edits]);
  useUnsaved(changed.length > 0);

  const edit = useCallback((id: string, written: RowEdit) => {
    setDone(undefined);
    setEdits((before) => ({ ...before, [id]: written }));
    setProblems((before) => without(before, id));
  }, []);

  const save = async () => {
    const incomplete = changed.filter(({ problem }) => problem), ready = changed.filter(({ problem }) => !problem);
    setDone(undefined);
    setProblems(Object.fromEntries(incomplete.map(({ item, problem }) => [item.id, problem!])));
    setProgress({ done: 0, total: ready.length });
    const failed = await saveEach(ready, async ({ item, changes }) => {
      try {
        const after = asItem(await askPanel<CatalogueItem>(`/api/products/${item.id}`, { method: 'PUT', body: JSON.stringify(changes) }), item);
        setEdits((before) => without(before, item.id));
        onItem(after);
      } catch (failure) {
        // A sale came in meanwhile: the next attempt starts from the units that are left.
        const stock = failure instanceof PanelError ? failure.answer?.stock : undefined;
        if (typeof stock === 'number') onItem({ ...item, stock });
        throw failure;
      }
    }, (count) => setProgress({ done: count, total: ready.length }));
    setProblems((before) => ({ ...before, ...Object.fromEntries(failed.map(({ item: { item }, message }) => [item.id, message])) }));
    setProgress(undefined);
    const saved = ready.length - failed.length;
    if (saved) setDone(saved === 1 ? 'Guardamos 1 repuesto.' : `Guardamos ${saved} repuestos.`);
  };
  const discard = () => { setEdits({}); setProblems({}); setDone(undefined); };

  return { edits, problems, progress, done, count: changed.length, edit, save, discard };
}
