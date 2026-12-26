'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import Image from 'next/image';
import { ImageOff, RotateCw } from 'lucide-react';
import IntentLink from '@/components/IntentLink';

export const FOCUS = 'focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]/70';
const BUTTON = `inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50 ${FOCUS}`;
export const PRIMARY = `${BUTTON} bg-(--brand) text-white hover:bg-(--brand-over)`;
export const SECONDARY = `${BUTTON} border border-(--line) bg-(--card) text-(--ink) hover:bg-(--faint)`;
export const DANGER = `${BUTTON} border border-(--line) bg-(--card) text-(--bad) hover:bg-(--bad-faint)`;
export const LINK = `rounded font-semibold text-(--link) underline-offset-4 hover:underline ${FOCUS}`;
export const FIELD = `min-h-11 w-full rounded-xl border border-(--line) bg-(--card) px-3 text-base text-(--ink) placeholder:text-(--soft) aria-invalid:border-(--bad) sm:text-sm ${FOCUS}`;

/** The name of the screen, what it is for when the name does not say it, and what can be done from it. */
export function PageHeader({ title, text, children }: { title: string; text?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 sm:mb-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight sm:text-[1.75rem]">{title}</h1>
        {text && <p className="mt-1 max-w-2xl text-sm text-(--soft)">{text}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}

export function Card({ title, text, action, children, className = '' }: { title?: string; text?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={title && id} className={`min-w-0 rounded-2xl border border-(--line) bg-(--card) p-4 sm:p-5 ${className}`}>
      {title && (
        <header className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <h2 id={id} className="text-base font-semibold">{title}</h2>
            {text && <p className="mt-0.5 text-sm text-(--soft)">{text}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

/** The few figures that a screen opens with. */
export const Figures = ({ children }: { children: ReactNode }) => <dl className="grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-4 lg:gap-x-6">{children}</dl>;

/** One figure with what it is, and what it means next to another one. */
export function Figure({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-(--soft)">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-[1.625rem]">{value}</dd>
      {children && <dd className="mt-1 text-sm text-(--soft)">{children}</dd>}
    </div>
  );
}

export interface Row { key: string; href?: string; onOpen?: () => void; title: ReactNode; /** What is read at the right. */ side?: ReactNode; note?: ReactNode }

/** Things one under the other. The ones that open do it whole, wherever they are touched. */
export function Rows({ rows }: { rows: Row[] }) {
  const LINE = 'relative block rounded-xl px-2 py-3 sm:px-3';
  return (
    <ul className="-mx-2 divide-y divide-(--line) sm:-mx-3">
      {rows.map(({ key, href, onOpen, title, side, note }) => {
        const inside = (
          <>
            <span className="flex items-baseline justify-between gap-4 text-sm"><span className="line-clamp-2 min-w-0 font-medium">{title}</span> <span className="shrink-0 font-semibold tabular-nums">{side}</span></span>
            {note && <span className="mt-0.5 block text-sm text-(--soft)">{note}</span>}
          </>
        );
        const OPENS = `${LINE} w-full text-left transition-colors hover:bg-(--faint) ${FOCUS}`;
        return <li key={key}>{onOpen ? <button type="button" onClick={onOpen} className={OPENS}>{inside}</button> : href ? <IntentLink href={href} className={OPENS}>{inside}</IntentLink> : <div className={LINE}>{inside}</div>}</li>;
      })}
    </ul>
  );
}

const TONES = {
  good: 'bg-(--good-faint) text-(--good)', warn: 'bg-(--warn-faint) text-(--warn)', bad: 'bg-(--bad-faint) text-(--bad)', calm: 'bg-(--faint) text-(--soft)',
};
export type Tone = keyof typeof TONES;
export const Pill = ({ tone = 'calm', children }: { tone?: Tone; children: ReactNode }) => (
  <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>
);

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="rounded-xl border border-dashed border-(--line) px-4 py-8 text-center">
    <p className="font-semibold">{title}</p>
    {children && <div className="mx-auto mt-1 max-w-md text-sm text-(--soft)">{children}</div>}
  </div>
);

export const Failure = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-(--line) bg-(--bad-faint) p-4 text-(--bad)">
    <p className="text-sm font-medium">{message}</p>
    <button type="button" onClick={onRetry} className={SECONDARY}><RotateCw aria-hidden="true" className="size-4" />Reintentar</button>
  </div>
);

/** What came of pressing a button, next to it. */
export const Outcome = ({ problem, done }: { problem?: string; done?: string }) => problem ? <p role="alert" className="mt-3 rounded-xl bg-(--bad-faint) px-3 py-2 text-sm font-medium text-(--bad)">{problem}</p>
  : done ? <p role="status" className="mt-3 rounded-xl bg-(--good-faint) px-3 py-2 text-sm font-medium text-(--good)">{done}</p> : null;

/** A button that asks before doing something that cannot be undone. */
export function Ask({ label, question, yes, onYes, className = DANGER }: { label: ReactNode; question: ReactNode; yes: string; onYes: () => Promise<unknown>; className?: string }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), button = useRef<HTMLButtonElement>(null), id = useId();
  const close = () => { setOpen(false); setBusy(false); button.current?.focus(); };
  return (
    <div className={open ? 'w-full' : 'max-w-full'}>
      <button ref={button} type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)} className={className}>{label}</button>
      {open && (
        <div id={id} className="mt-2 rounded-xl border border-(--line) bg-(--faint) p-3.5">
          <p className="text-sm font-medium">{question}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => { setBusy(true); void onYes().finally(close); }} className={className === DANGER ? `${BUTTON} bg-[#b4232f] text-white hover:bg-[#971c27]` : PRIMARY}>{yes}</button>
            <button type="button" autoFocus disabled={busy} onClick={close} className={SECONDARY}>No, volver</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** What is wrong with a field, under it. */
export const Problem = ({ children }: { children?: ReactNode }) => children ? <span role="alert" className="mt-1 block text-sm font-medium text-(--bad)">{children}</span> : null;

/** A field with its name above it and, when it is not obvious, what goes in it. */
export const Field = ({ label, hint, problem, children, className = '' }: { label: string; hint?: ReactNode; problem?: string; children: ReactNode; className?: string }) => (
  <label className={`block min-w-0 text-sm ${className}`}><span className="mb-1 block font-medium">{label}</span>{children}{hint && <span className="mt-1 block text-(--soft)">{hint}</span>}<Problem>{problem}</Problem></label>
);

/** The photo of a part next to its name, which already says what it is. */
export const Photo = ({ src, className = 'size-12' }: { src?: string | null; className?: string }) => src
  ? <Image src={src} alt="" width={96} height={96} className={`shrink-0 rounded-lg border border-(--line) bg-white object-cover ${className}`} />
  : <span className={`grid shrink-0 place-items-center rounded-lg border border-(--line) bg-(--faint) text-(--soft) ${className}`}><ImageOff aria-hidden="true" className="size-5" /></span>;

/** The space of what is coming, so the page does not jump when it arrives. */
export const Skeleton = ({ className }: { className: string }) => <div aria-hidden="true" className={`rounded-2xl bg-(--line)/60 motion-safe:animate-pulse ${className}`} />;

/** One choice among a few, all in sight: what does not fit goes down to another line. */
export function Choice<T extends string | number>({ label, options, value, disabled, onChange }: { label: string; options: readonly { value: T; label: string }[]; value: T; disabled?: boolean; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full flex-wrap gap-0.5 rounded-xl border border-(--line) bg-(--card) p-1 sm:gap-1">
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} disabled={disabled} onClick={() => onChange(option.value)}
          className={`min-h-9 rounded-lg px-2 text-sm font-medium transition-colors disabled:opacity-60 sm:px-3 ${FOCUS} focus-visible:ring-inset ${option.value === value ? 'bg-(--brand) text-white' : 'text-(--soft) hover:bg-(--faint) hover:text-(--ink)'}`}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** The parts of a screen. `count` is what waits in each one. Its content goes in a `tabpanel` with the id `parte-<id>`. */
export function Tabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: readonly { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = strip.current, open = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (box && open) box.scrollLeft = open.offsetLeft - (box.clientWidth - open.offsetWidth) / 2;
  }, [value]);
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = ({ ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 } as Record<string, number>)[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onChange(tabs[next].id);
    document.getElementById(`ver-${tabs[next].id}`)?.focus();
  };
  return (
    <div ref={strip} role="tablist" aria-label={label} className="relative flex max-w-full gap-1 overflow-x-auto border-b border-(--line) [scrollbar-width:none]">
      {tabs.map(({ id, label: name, count }, index) => (
        <button key={id} id={`ver-${id}`} type="button" role="tab" aria-selected={id === value} aria-controls={`parte-${id}`} tabIndex={id === value ? 0 : -1}
          onClick={() => onChange(id)} onKeyDown={(event) => move(event, index)}
          className={`-mb-px flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-2 text-sm font-semibold sm:px-3 transition-colors ${FOCUS} focus-visible:ring-inset ${id === value ? 'border-(--link) text-(--ink)' : 'border-transparent text-(--soft) hover:text-(--ink)'}`}>
          {name}
          {count !== undefined && <span className="rounded-full bg-(--faint) px-2 py-0.5 text-xs tabular-nums text-(--soft)">{count}</span>}
        </button>
      ))}
    </div>
  );
}
