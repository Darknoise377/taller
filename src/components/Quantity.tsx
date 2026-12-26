const STEP = 'grid size-11 place-items-center text-xl font-bold transition hover:bg-slate-100 disabled:opacity-35 dark:hover:bg-slate-800';

/** How many units, never more than there are. With one there is nothing to choose. */
export default function Quantity({ value, stock = Infinity, of = '', onChange }: { value: number; stock?: number; of?: string; onChange: (next: number) => void }) {
  if (stock < 2) return null;
  const label = (action: string) => `${action}${of && ` de ${of}`}`;
  return (
    <div role="group" aria-label={label('Cantidad')} className="flex shrink-0 items-center overflow-hidden rounded-xl border border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900">
      <button type="button" aria-label={label('Quitar una unidad')} disabled={value <= 1} onClick={() => onChange(value - 1)} className={STEP}>−</button>
      <span aria-live="polite" className="w-8 text-center font-bold tabular-nums">{value}</span>
      <button type="button" aria-label={label('Añadir una unidad')} disabled={value >= stock} onClick={() => onChange(value + 1)} className={STEP}>+</button>
    </div>
  );
}
