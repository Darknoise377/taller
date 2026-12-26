'use client';

import { useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { readPesos, writePesos } from '@/lib/panel/partForm';
import { FIELD, FOCUS } from './kit';

type Amount = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> & { value: number | null; onChange: (value: number | null) => void };

/** Pesos as they are written here, «45.000». The dots come while typing, and the cursor stays after the same digit. */
export function Pesos({ value, onChange, className = '', ...rest }: Amount) {
  const field = useRef<HTMLInputElement>(null), right = useRef<number>(undefined), text = value === null ? '' : writePesos(value);
  useLayoutEffect(() => {
    if (right.current === undefined || !field.current) return;
    let place = text.length;
    for (let digits = right.current; digits > 0 && place > 0; place--) if (text[place - 1] !== '.') digits--;
    field.current.setSelectionRange(place, place);
    right.current = undefined;
  }, [text]);
  return (
    <span className="relative block">
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-(--soft)">$</span>
      <input {...rest} ref={field} inputMode="numeric" autoComplete="off" value={text} className={`${FIELD} pl-7! tabular-nums ${className}`}
        onChange={({ target }) => {
          right.current = target.value.slice(target.selectionStart ?? target.value.length).replace(/\D/g, '').length;
          onChange(readPesos(target.value));
        }} />
    </span>
  );
}

/** A number of units. */
export const Whole = ({ value, onChange, className = '', ...rest }: Amount) => (
  <input {...rest} inputMode="numeric" autoComplete="off" value={value ?? ''} className={`${FIELD} tabular-nums ${className}`}
    onChange={({ target }) => { const digits = target.value.replace(/\D/g, '').slice(0, 6); onChange(digits ? Number(digits) : null); }} />
);

/** The same with a button at each side, for one thumb. */
export function Units({ value, onChange, min = 0, what, ...rest }: Amount & { min?: number; /** Of what, for who does not see the screen. */ what: string }) {
  const STEP = `grid size-11 shrink-0 place-items-center rounded-xl border border-(--line) bg-(--card) hover:bg-(--faint) disabled:opacity-40 ${FOCUS}`;
  return (
    <span className="flex gap-1.5">
      <button type="button" aria-label={`Quitar una de ${what}`} disabled={(value ?? 0) <= min} onClick={() => onChange(Math.max(min, (value ?? 0) - 1))} className={STEP}><Minus aria-hidden="true" className="size-4" /></button>
      <Whole {...rest} value={value} onChange={onChange} className="min-w-0 text-center" />
      <button type="button" aria-label={`Agregar una a ${what}`} onClick={() => onChange((value ?? 0) + 1)} className={STEP}><Plus aria-hidden="true" className="size-4" /></button>
    </span>
  );
}

/** Several short texts. Each one is added with Enter, with a comma or by leaving the field. */
export function Words({ label, hint, values, options = [], placeholder, onChange }: { label: string; hint?: ReactNode; values: string[]; options?: string[]; placeholder?: string; onChange: (values: string[]) => void }) {
  const [text, setText] = useState(''), id = useId();
  const add = (written: string) => {
    const known = new Set(values.map((value) => value.toLowerCase()));
    const more = written.split(',').map((word) => word.replace(/\s+/g, ' ').trim()).filter((word) => word && !known.has(word.toLowerCase()) && known.add(word.toLowerCase()));
    if (more.length) onChange([...values, ...more]);
    setText('');
  };
  return (
    <div className="min-w-0 text-sm">
      <label htmlFor={id} className="mb-1 block font-medium">{label}</label>
      {values.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {values.map((value) => (
            <li key={value} className="inline-flex min-w-0 items-center rounded-full border border-(--line) bg-(--faint) pl-3">
              <span className="min-w-0 [overflow-wrap:anywhere]">{value}</span>
              <button type="button" aria-label={`Quitar ${value}`} onClick={() => onChange(values.filter((other) => other !== value))} className={`grid size-9 shrink-0 place-items-center rounded-full text-(--soft) hover:text-(--bad) ${FOCUS}`}><X aria-hidden="true" className="size-4" /></button>
            </li>
          ))}
        </ul>
      )}
      <input id={id} value={text} list={options.length ? `${id}-opciones` : undefined} placeholder={placeholder} autoComplete="off" enterKeyHint="done" className={FIELD}
        onChange={({ target }) => target.value.includes(',') ? add(target.value) : setText(target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(text); } }}
        onBlur={() => { if (text) add(text); }} />
      {options.length > 0 && <datalist id={`${id}-opciones`}>{options.map((option) => <option key={option} value={option} />)}</datalist>}
      {hint && <p className="mt-1 text-(--soft)">{hint}</p>}
    </div>
  );
}
