'use client';

import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { CHANNELS, type Channel, type SalesSlice } from '@/lib/panel/sales';
import { formatCurrency } from '@/utils/formatCurrency';
import { FOCUS, LINK } from './kit';

export const plural = (count: number, one: string, more: string) => `${count.toLocaleString('es-CO')} ${count === 1 ? one : more}`;
const sales = (count: number) => plural(count, 'venta', 'ventas');

/** Round steps from zero to just above the highest value. */
export function scale(highest: number): number[] {
  if (highest <= 0) return [0];
  const raw = highest / 4, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((times) => times * power).find((size) => size >= raw)!;
  return Array.from({ length: Math.ceil(highest / step) + 1 }, (_, index) => index * step);
}

const brief = (value: number) => value >= 1_000_000 ? `$${(value / 1_000_000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M` : value >= 1_000 ? `$${Math.round(value / 1_000)} mil` : `$${value}`;

const INK: Record<Channel, string> = { web: 'bg-(--web)', meli: 'bg-(--meli)' };
export const ChannelMark = ({ channel }: { channel: Channel }) => <span aria-hidden="true" className={`inline-block size-2.5 shrink-0 rounded-[3px] ${INK[channel]}`} />;

/** What was sold in each day, week or month. The column that is pointed at, touched or reached with the arrows is read above, so nothing covers the chart. */
export function SalesChart({ slices, label }: { slices: SalesSlice[]; label: string }) {
  const [pointed, point] = useState<number>();
  const columns = useRef<HTMLDivElement>(null);
  const all = slices.map(({ web, meli }) => ({ value: web.value + meli.value, count: web.count + meli.count }));
  if (!all.some(({ count }) => count)) return <p className="rounded-xl bg-(--faint) px-4 py-8 text-center text-sm text-(--soft)">No hubo ventas en este tiempo.</p>;

  const at = Math.min(pointed ?? slices.length - 1, slices.length - 1), shown = slices[at];
  const ticks = scale(Math.max(...all.map(({ value }) => value))), top = ticks[ticks.length - 1] || 1;
  const many = slices.length > 7, every = Math.ceil(slices.length / 6);
  const move = (event: KeyboardEvent) => {
    const next = ({ ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: slices.length - 1 } as Record<string, number>)[event.key];
    if (next === undefined || !slices[next]) return;
    event.preventDefault();
    point(next);
    (columns.current?.children[next] as HTMLElement | undefined)?.focus();
  };

  return (
    <figure>
      <figcaption>
        <p className="text-sm text-(--soft)">{shown.title[0].toUpperCase() + shown.title.slice(1)}</p>
        <p className="text-lg font-semibold">{formatCurrency(all[at].value)} <span className="text-sm font-normal text-(--soft)">{all[at].count ? `en ${sales(all[at].count)}` : 'sin ventas'}</span></p>
        <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {(['web', 'meli'] as const).map((channel) => (
            <li key={channel} className="flex items-center gap-1.5"><ChannelMark channel={channel} /><span className="text-(--soft)">{CHANNELS[channel]}</span> {formatCurrency(shown[channel].value)}</li>
          ))}
        </ul>
      </figcaption>

      <div className="mt-4 grid grid-cols-[auto_1fr] gap-x-2 pb-6">
        <div aria-hidden="true" className="relative h-44 w-14 text-right text-xs text-(--soft)">
          {ticks.map((tick) => <span key={tick} className="absolute right-0 translate-y-1/2" style={{ bottom: `${tick / top * 100}%` }}>{brief(tick)}</span>)}
        </div>
        <div className="relative h-44">
          {ticks.map((tick) => <span key={tick} aria-hidden="true" className="absolute inset-x-0 h-px bg-(--grid)" style={{ bottom: `${tick / top * 100}%` }} />)}
          <div ref={columns} role="group" aria-label={`${label}. Con las flechas se pasa de una a otra.`} className="absolute inset-0 flex" onPointerLeave={(event) => { if (event.pointerType === 'mouse') point(undefined); }}>
            {slices.map(({ start, label: name, title, web, meli }, index) => (
              <button
                key={start} type="button" tabIndex={index === at ? 0 : -1} onKeyDown={move}
                onFocus={() => point(index)} onClick={() => point(index)} onPointerEnter={(event) => { if (event.pointerType === 'mouse') point(index); }}
                aria-label={`${title}: ${formatCurrency(all[index].value)} en ${sales(all[index].count)}. ${CHANNELS.web} ${formatCurrency(web.value)}, ${CHANNELS.meli} ${formatCurrency(meli.value)}`}
                className={`relative flex h-full min-w-0 flex-1 justify-center rounded-md px-px ${index === at ? 'bg-(--faint)' : ''} ${FOCUS}`}
              >
                <span className="flex h-full w-full max-w-6 flex-col justify-end gap-0.5">
                  {meli.value > 0 && <span className="min-h-0.5 rounded-t bg-(--meli)" style={{ height: `${meli.value / top * 100}%` }} />}
                  {web.value > 0 && <span className={`min-h-0.5 bg-(--web) ${meli.value ? '' : 'rounded-t'}`} style={{ height: `${web.value / top * 100}%` }} />}
                </span>
                {(slices.length - 1 - index) % every === 0 && (
                  <span className={`absolute top-full mt-1.5 whitespace-nowrap text-xs ${index === at ? 'font-semibold text-(--ink)' : 'text-(--soft)'} ${many && index === slices.length - 1 ? 'right-0' : many && index === 0 ? 'left-0' : 'left-1/2 -translate-x-1/2'}`}>{name}</span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      <TableView head={['Cuándo', CHANNELS.web, CHANNELS.meli, 'Total', 'Ventas']}
        rows={slices.map(({ start, title, web, meli }, index) => ({ key: String(start), cells: [title, formatCurrency(web.value), formatCurrency(meli.value), formatCurrency(all[index].value), String(all[index].count)] }))} />
    </figure>
  );
}

/** The figures of a chart in a table, for who does not see it or wants to copy them. */
function TableView({ head, rows }: { head: string[]; rows: { key: string; cells: string[] }[] }) {
  return (
    <details className="mt-2 text-sm">
      <summary className={`w-fit cursor-pointer ${LINK}`}>Ver en una tabla</summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-md border-collapse text-right tabular-nums">
          <thead><tr>{head.map((name, index) => <th key={name} scope="col" className={`border-b border-(--line) px-2 py-2 font-medium text-(--soft) ${index ? '' : 'text-left'}`}>{name}</th>)}</tr></thead>
          <tbody>
            {rows.map(({ key, cells: [name, ...values] }) => (
              <tr key={key}><th scope="row" className="border-b border-(--line) px-2 py-2 text-left font-normal">{name}</th>{values.map((value, index) => <td key={index} className="border-b border-(--line) px-2 py-2">{value}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export interface RankRow { key: string; name: string; href?: string; /** What is read at the right. */ value: ReactNode; /** What the bar draws. */ size: number; note?: ReactNode }

/** Things from more to less, each with its bar. */
export function RankRows({ rows }: { rows: RankRow[] }) {
  const top = Math.max(...rows.map(({ size }) => size), 1);
  return (
    <ol className="space-y-3.5">
      {rows.map(({ key, name, href, value, size, note }) => (
        <li key={key}>
          <div className="flex items-baseline justify-between gap-4 text-sm">
            {href ? <Link href={href} prefetch={false} className={`min-w-0 font-medium text-(--ink) underline-offset-4 hover:underline ${FOCUS} rounded`}>{name}</Link> : <span className="min-w-0 font-medium">{name}</span>}
            <span className="shrink-0 tabular-nums">{value}</span>
          </div>
          <span aria-hidden="true" className="mt-1.5 block h-1.5 rounded-full bg-(--faint)">{size > 0 && <span className="block h-full min-w-1 rounded-full bg-(--web)" style={{ width: `${size / top * 100}%` }} />}</span>
          {note && <div className="mt-1 text-xs text-(--soft)">{note}</div>}
        </li>
      ))}
    </ol>
  );
}
