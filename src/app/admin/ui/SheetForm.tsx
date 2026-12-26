'use client';

import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Trash2, TriangleAlert } from 'lucide-react';
import { Ask, FOCUS, LINK, Outcome, PRIMARY, SECONDARY } from './kit';
import type { Written } from './useDraft';
import { useAction } from './usePanelData';

interface Props {
  /** What the button that finishes it does, and what it says meanwhile. */
  save: string;
  busy?: string;
  /** Asked before doing it, when it cannot be undone. */
  ask?: { question: string; yes: string };
  /** Without it, there is nothing to save. */
  ready?: boolean;
  /** What is being written, when it has to survive closing the sheet by mistake. */
  written?: Written;
  /** Answers when the store has it, and then the sheet closes. */
  onSave: () => Promise<unknown>;
  remove?: { question: string; yes: string; onYes: () => Promise<unknown> };
  children: ReactNode;
}

/** Yes or no, with what it changes. */
export const Check = ({ label, hint, checked, disabled, onChange }: { label: string; hint?: ReactNode; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) => (
  <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm has-disabled:cursor-default has-disabled:opacity-60">
    <input type="checkbox" checked={checked} disabled={disabled} onChange={({ target }) => onChange(target.checked)} className={`size-5 shrink-0 accent-(--brand) ${FOCUS}`} />
    <span>{label}{hint && <span className="block text-(--soft)">{hint}</span>}</span>
  </label>
);

/** What is better known before saving. It does not stop anyone. */
export const Warnings = ({ notes }: { notes: string[] }) => notes.length > 0 && (
  <ul className="grid gap-1.5 rounded-xl bg-(--warn-faint) p-3.5 text-sm font-medium text-(--warn)">{notes.map((note) => <li key={note} className="flex gap-2"><TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{note}</li>)}</ul>
);

/** A form in a sheet: its fields, and what finishes it always in sight. */
export default function SheetForm({ save, busy = 'Guardando', ask, ready = true, written, onSave, remove, children }: Props) {
  const form = useRef<HTMLFormElement>(null), saving = useAction(), removing = useAction(), [asking, setAsking] = useState(false);
  // Closed by the sheet itself, so the focus returns to what opened it.
  const leave = () => { written?.forget(); form.current?.closest('dialog')?.close(); };
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (ask && !asking) { setAsking(true); return; }
    setAsking(false);
    void saving.run(async () => { await onSave(); leave(); });
  };
  return (
    <form ref={form} onSubmit={send} className="flex flex-1 flex-col pt-2">
      {written?.recovered && written.dirty && (
        <p role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-(--warn-faint) px-3.5 py-2.5 text-sm font-medium text-(--warn)">
          Recuperamos lo que no habías guardado.
          <button type="button" onClick={written.discard} className={`${LINK} min-h-9`}>Descartarlo</button>
        </p>
      )}
      <div className="grid gap-5 pb-6 text-sm">{children}</div>
      {remove && (
        <div className="border-t border-(--line) py-5">
          <Ask label={<><Trash2 aria-hidden="true" className="size-4" />Eliminar</>} question={remove.question} yes={remove.yes} onYes={() => removing.run(async () => { await remove.onYes(); leave(); })} />
          <Outcome problem={removing.problem} />
        </div>
      )}
      <footer className="sticky bottom-0 -mx-4 mt-auto border-t border-(--line) bg-white px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 dark:bg-[#0b1220]">
        {asking && <p role="status" className="mb-3 text-sm font-medium">{ask?.question}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={saving.busy || !ready} className={`${PRIMARY} flex-1 sm:flex-none sm:px-6`}>{saving.busy ? busy : asking ? ask?.yes : save}</button>
          <button type="button" disabled={saving.busy} onClick={asking ? () => setAsking(false) : leave} className={SECONDARY}>{asking ? 'No, volver' : written?.dirty ? 'Descartar' : 'Cerrar'}</button>
        </div>
        <Outcome problem={saving.problem} />
      </footer>
    </form>
  );
}
