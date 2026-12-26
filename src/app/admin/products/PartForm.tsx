'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ExternalLink, Link2, Share2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { shortName } from '@/lib/catalog/partName';
import type { CatalogueItem } from '@/lib/panel/catalogue';
import { changesOf, draftOf, editedFields, NEW_PART, newPart, problemsOf, type PartDraft, type PartPayload, type SavedPart } from '@/lib/panel/partForm';
import { Ask, LINK, Outcome, PRIMARY, SECONDARY } from '../ui/kit';
import { useAction } from '../ui/usePanelData';
import { useUnsaved } from '../ui/useUnsaved';
import PartFields, { type DraftChange } from './PartFields';

interface Props {
  /** What the store has. Without it, the part is new. */
  saved?: SavedPart & { id: string; slug?: string | null };
  listing?: CatalogueItem['listing'];
  brands: string[];
  motorcycles: string[];
  onSave: (part: PartPayload) => Promise<void>;
  onDelete?: () => Promise<void>;
  onCharge?: () => void;
}

/** What was written and not saved in each part. It waits while the panel stays open. */
const unsaved = new Map<string, Partial<PartDraft>>();

export default function PartForm({ saved, listing, brands, motorcycles, onSave, onDelete, onCharge }: Props) {
  const key = saved?.id ?? 'nuevo', form = useRef<HTMLFormElement>(null), finished = useRef(false);
  const base = useMemo(() => saved ? draftOf(saved) : NEW_PART, [saved]);
  const [written, write] = useState(() => unsaved.get(key) ?? {}), [recovered, setRecovered] = useState(() => unsaved.has(key)), [checked, setChecked] = useState(false);
  const draft = { ...base, ...written }, edited = editedFields(draft, base), dirty = Object.keys(edited).length > 0;
  const saving = useAction(), removing = useAction();

  useUnsaved(dirty);
  useEffect(() => {
    if (dirty && !finished.current) unsaved.set(key, edited);
    else unsaved.delete(key);
  });

  const change = useCallback((changes: DraftChange) => write((before) => ({ ...before, ...(typeof changes === 'function' ? changes({ ...base, ...before }) : changes) })), [base]);
  // Closed by the sheet itself, so the focus returns to what opened it.
  const leave = () => { finished.current = true; unsaved.delete(key); form.current?.closest('dialog')?.close(); };

  const save = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (Object.keys(problemsOf(draft, !saved)).length) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid=true], [data-missing]')?.focus());
      return;
    }
    const part = saved ? changesOf(draft, saved) : newPart(draft), name = shortName(draft.name, 60);
    void saving.run(async () => {
      if (Object.keys(part).length) {
        await onSave(part);
        toast.success(saved ? `Guardamos los cambios de «${name}»` : `«${name}» ya está en la tienda`);
      }
      leave();
    });
  };

  return (
    <form ref={form} noValidate onSubmit={save} className="flex flex-1 flex-col pt-2">
      {recovered && dirty && (
        <p role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-(--warn-faint) px-3.5 py-2.5 text-sm font-medium text-(--warn)">
          Recuperamos lo que no habías guardado.
          <button type="button" onClick={() => { write({}); setRecovered(false); }} className={`${LINK} min-h-9`}>Descartarlo</button>
        </p>
      )}
      <PartFields draft={draft} isNew={!saved} problems={checked ? problemsOf(draft, !saved) : {}} listing={listing} brands={brands} motorcycles={motorcycles} onChange={change} />
      {saved && (
        <div className="mt-5 flex flex-wrap gap-2 border-t border-(--line) pt-5">
          <a href={`/products/${saved.slug ?? saved.id}`} target="_blank" rel="noopener" className={SECONDARY}><ExternalLink aria-hidden="true" className="size-4" />Ver en la tienda</a>
          {onCharge && <button type="button" onClick={onCharge} className={SECONDARY}><Link2 aria-hidden="true" className="size-4" />Cobrar con un enlace</button>}
          <Link href={`/admin/meta?publicar=nueva&repuesto=${encodeURIComponent(saved.id)}`} className={SECONDARY}><Share2 aria-hidden="true" className="size-4" />Anunciarlo en redes</Link>
          {onDelete && <Ask label={<><Trash2 aria-hidden="true" className="size-4" />Eliminar</>} question="Sale de la tienda y no se puede recuperar. Si solo se acabó, déjalo en 0 unidades." yes="Sí, eliminarlo"
            onYes={() => removing.run(async () => { await onDelete(); leave(); })} />}
          <div className="w-full"><Outcome problem={removing.problem} /></div>
        </div>
      )}
      <footer className="sticky bottom-0 -mx-4 mt-auto border-t border-(--line) bg-white px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 dark:bg-[#0b1220]">
        <div className="flex gap-2">
          <button type="submit" disabled={saving.busy || (!!saved && !dirty)} className={`${PRIMARY} flex-1 sm:flex-none sm:px-6`}>{saving.busy ? 'Guardando' : saved ? 'Guardar los cambios' : 'Agregar el repuesto'}</button>
          <button type="button" disabled={saving.busy} onClick={leave} className={SECONDARY}>{dirty ? 'Descartar' : 'Cerrar'}</button>
        </div>
        <Outcome problem={saving.problem ?? (checked && Object.keys(problemsOf(draft, !saved)).length ? 'Faltan datos. Están marcados arriba.' : undefined)} />
      </footer>
    </form>
  );
}
