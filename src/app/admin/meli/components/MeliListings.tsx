'use client';

import { memo, useMemo, useState } from 'react';
import { RefreshCw, Send } from 'lucide-react';
import { readableName, shortName } from '@/lib/catalog/partName';
import { LISTING_VIEWS, listingPrice, listingProfit, listingWords } from '@/lib/panel/meli';
import { searchKey } from '@/lib/search/productSearch';
import { formatCurrency } from '@/utils/formatCurrency';
import { plural } from '../../ui/charts';
import { Empty, Field, FIELD, FOCUS, LINK, Photo, Pill, PRIMARY, SECONDARY } from '../../ui/kit';
import type { ListingRow, MeliConfig } from '../types';

/** What came of sending several. */
export interface SentReport { sent: number; failures: { productId: string; name: string; error: string }[] }

interface Props {
  listings: ListingRow[];
  config?: MeliConfig;
  connected: boolean;
  view: (typeof LISTING_VIEWS)[number];
  search: string;
  refreshing: boolean;
  /** How many of the changes have been sent. */
  sending?: { done: number; total: number };
  report?: SentReport;
  onView: (id: string) => void;
  onSearch: (text: string) => void;
  onOpen: (productId: string) => void;
  onRefresh: () => void;
  onSend: (rows: ListingRow[]) => void;
  /** Where they are published and moved several at a time. */
  onCorregir: () => void;
  onSettings: () => void;
}

// The groups that are solved together in «Corregir».
const TOGETHER: Record<string, { text: string; button: string }> = {
  seccion: { text: 'Mercado Libre muestra menos lo que está en otra sección.', button: 'Moverlos en conjunto' },
  publicar: { text: 'Ya están marcados para venderse allá y falta publicarlos.', button: 'Publicarlos en conjunto' },
  fuera: { text: 'Estos repuestos solo se venden en tu tienda.', button: 'Elegir cuáles publicar' },
};

const LINE = 'grid w-full grid-cols-[3rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-4 py-3.5 text-left text-sm @4xl:grid-cols-[3rem_minmax(0,1fr)_6.5rem_6.5rem_4.5rem_15rem] @4xl:items-center @4xl:gap-x-4 @4xl:py-2.5';
const PAGE = 60;

const Listing = memo(function Listing({ row, config, onOpen }: { row: ListingRow; config?: MeliConfig; onOpen: (id: string) => void }) {
  const { label, tone, needs } = listingWords(row), there = listingPrice(row, config), profit = config && listingProfit(row, config);
  return (
    <button type="button" onClick={() => onOpen(row.productId)} className={`${LINE} transition-colors hover:bg-(--faint) ${FOCUS} focus-visible:ring-inset`}>
      <Photo src={row.imageUrl ?? null} className="size-12" />
      <span className="min-w-0"><span className="line-clamp-2 font-medium">{shortName(row.productName, 100)}</span> <span className="block truncate tabular-nums text-(--soft)">{row.stock > 0 ? plural(row.stock, 'unidad', 'unidades') : 'Agotado'}, {formatCurrency(row.basePrice)} en tu tienda</span></span>{' '}
      <span className="text-right tabular-nums">{there ? <span className={there.published ? 'font-semibold' : 'text-(--soft)'}>{!there.published && <span className="block text-xs @4xl:inline">saldría en </span>}{formatCurrency(there.price)}</span> : null}</span>{' '}
      <span className="col-span-2 col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums @4xl:contents">
        <span className="order-1 @4xl:order-none @4xl:text-right">{typeof profit === 'object' ? <span className={profit.left < 0 ? 'font-medium text-(--bad)' : ''}><span className="@4xl:sr-only">{profit.left < 0 ? 'Pierdes ' : 'Te quedan '}</span>{formatCurrency(profit.left)}</span> : profit === 'sin-costo' && row.meliItemId ? <span className="text-(--warn)">Sin costo</span> : null}</span>{' '}
        <span className="order-1 @4xl:order-none @4xl:text-right">{row.meliVisitsTotal != null && <>{row.meliVisitsTotal.toLocaleString('es-CO')}<span className="@4xl:sr-only"> {row.meliVisitsTotal === 1 ? 'visita' : 'visitas'}</span></>}</span>{' '}
        <span className="min-w-0"><Pill tone={tone}>{label}</Pill>{needs && <span className="mt-1 block text-(--warn)">{needs}</span>}</span>
      </span>
    </button>
  );
});

/** What the store has in Mercado Libre, and what is missing there. */
export default function MeliListings({ listings, config, connected, view, search, refreshing, sending, report, onView, onSearch, onOpen, onRefresh, onSend, onCorregir, onSettings }: Props) {
  const [shown, showMore] = useState(PAGE);
  const found = useMemo(() => {
    const words = searchKey(search).split(' ').filter(Boolean);
    return words.length ? listings.filter((row) => { const text = searchKey(`${row.productName} ${row.meliItemId ?? ''} ${row.meliCategoryName ?? ''}`); return words.every((word) => text.includes(word)); }) : listings;
  }, [listings, search]);
  const rows = found.filter(view.holds), changed = listings.filter(LISTING_VIEWS[1].holds), together = TOGETHER[view.id];
  return (
    <div className="grid gap-4">
      {connected && config?.fixedCostMode === 'unconfirmed' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-(--warn-faint) p-4 text-sm">
          <p className="min-w-0 flex-1 basis-60 font-medium text-(--warn)">Falta decir qué cubre el costo fijo. Hasta entonces no se envían precios a Mercado Libre ni se sabe cuánto te queda.</p>
          <button type="button" onClick={onSettings} className={SECONDARY}>Ir a Ajustes</button>
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Field label="Buscar" className="w-full sm:w-80"><input type="search" value={search} onChange={({ target }) => { onSearch(target.value); showMore(PAGE); }} placeholder="Nombre, código o sección" className={FIELD} /></Field>
        {connected && <button type="button" disabled={refreshing || !!sending} onClick={onRefresh} className={SECONDARY}><RefreshCw aria-hidden="true" className={`size-4 ${refreshing ? 'animate-spin motion-reduce:animate-none' : ''}`} />{refreshing ? 'Consultando Mercado Libre' : 'Actualizar estados y visitas'}</button>}
      </div>
      <div role="group" aria-label="Qué publicaciones ver" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {LISTING_VIEWS.map((one) => ({ ...one, count: found.filter(one.holds).length })).filter(({ id, count }) => count || id === view.id || id === 'todos').map(({ id, label, count }) => (
          <button key={id} type="button" aria-pressed={id === view.id} onClick={() => { onView(id); showMore(PAGE); }}
            className={`flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors ${FOCUS} ${id === view.id ? 'border-(--brand) bg-(--brand) text-white' : 'border-(--line) bg-(--card) hover:bg-(--faint)'}`}>
            {label}<span className={`tabular-nums ${id === view.id ? 'text-white/80' : 'text-(--soft)'}`}>{count}</span>
          </button>
        ))}
      </div>
      {connected && view.id === 'cambios' && changed.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-(--line) bg-(--card) p-4 text-sm">
          <p role="status" className="min-w-0 flex-1 basis-60">{sending ? `Enviando ${sending.done + 1} de ${sending.total}. Puedes seguir trabajando en otra parte.` : 'Allá se actualizan el precio y las unidades. El título, las fotos y la descripción quedan como están.'}</p>
          <button type="button" disabled={!!sending} onClick={() => onSend(changed)} className={PRIMARY}><Send aria-hidden="true" className="size-4" />{sending ? 'Enviando' : `Enviar los cambios de ${plural(changed.length, 'repuesto', 'repuestos')}`}</button>
        </div>
      )}
      {report && (
        <div role="status" className={`rounded-2xl border border-(--line) p-4 text-sm ${report.failures.length ? 'bg-(--warn-faint)' : 'bg-(--good-faint)'}`}>
          <p className={`font-medium ${report.failures.length ? 'text-(--warn)' : 'text-(--good)'}`}>{report.failures.length ? `Enviamos ${report.sent} y ${report.failures.length} no se ${report.failures.length === 1 ? 'pudo' : 'pudieron'}.` : `Listo. Enviamos los cambios de ${plural(report.sent, 'repuesto', 'repuestos')}.`}</p>
          {report.failures.length > 0 && <ul className="mt-2 grid gap-1.5">{report.failures.map(({ productId, name, error }) => <li key={productId}><button type="button" onClick={() => onOpen(productId)} className={`${LINK} text-left`}>{readableName(name)}</button> <span className="text-(--soft)">{error}</span></li>)}</ul>}
        </div>
      )}
      {connected && together && rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-(--line) bg-(--card) p-4 text-sm">
          <p className="min-w-0 flex-1 basis-60">{together.text}</p>
          <button type="button" onClick={onCorregir} className={PRIMARY}>{together.button}</button>
        </div>
      )}
      {rows.length ? (
        <div className="@container">
          <div aria-hidden="true" className="hidden px-4 pb-2 text-xs font-medium text-(--soft) @4xl:grid @4xl:grid-cols-[3rem_minmax(0,1fr)_6.5rem_6.5rem_4.5rem_15rem] @4xl:items-end @4xl:gap-x-4">
            {['', 'Repuesto', 'Precio allá', 'Te queda', 'Visitas en 30 días', 'Cómo está'].map((name, index) => <span key={name} className={index > 1 && index < 5 ? 'text-right' : ''}>{name}</span>)}
          </div>
          <ul className="divide-y divide-(--line) overflow-hidden rounded-2xl border border-(--line) bg-(--card)">{rows.slice(0, shown).map((row) => <li key={row.productId}><Listing row={row} config={config} onOpen={onOpen} /></li>)}</ul>
          {rows.length > shown && <button type="button" onClick={() => showMore(shown + PAGE)} className={`${SECONDARY} mt-4 w-full`}>Ver {Math.min(PAGE, rows.length - shown)} más, de {rows.length - shown} que faltan</button>}
        </div>
      ) : <Empty title={search.trim() ? `Nada coincide con «${search.trim()}»` : view.empty} />}
    </div>
  );
}
