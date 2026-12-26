import { Outcome, PRIMARY, SECONDARY } from './kit';

interface Props { dirty: boolean; busy?: boolean; label: string; onDiscard: () => void; problem?: string; done?: string; className?: string }

/** Saves a long form. It follows the reader only while there is something to save or something to say about it. */
export default function SaveBar({ dirty, busy, label, onDiscard, problem, done, className = '' }: Props) {
  const said = dirty ? undefined : done, follows = dirty || busy || !!problem || !!said;
  return (
    <div className={`rounded-2xl border border-(--line) bg-(--card) p-3 ${follows ? 'sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 shadow-lg lg:bottom-3' : ''} ${className}`}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy || !dirty} className={PRIMARY}>{busy ? 'Guardando' : label}</button>
        {dirty && !busy && <button type="button" onClick={onDiscard} className={SECONDARY}>Descartar</button>}
        {!dirty && !said && !busy && <p className="px-1 text-sm text-(--soft)">Sin cambios por guardar.</p>}
      </div>
      <Outcome problem={problem} done={said} />
    </div>
  );
}
