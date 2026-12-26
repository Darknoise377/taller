'use client';

import { ExternalLink, FileText, Pencil, Shapes } from 'lucide-react';
import { readableName } from '@/lib/catalog/partName';
import { dayWords } from '@/lib/panel/period';
import { listingAction, listingPrice, listingProfit, listingWords } from '@/lib/panel/meli';
import { formatCurrency } from '@/utils/formatCurrency';
import { plural } from '../../ui/charts';
import { LINK, Outcome, Photo, Pill, PRIMARY, SECONDARY } from '../../ui/kit';
import { useAction } from '../../ui/usePanelData';
import type { ListingRow, MeliConfig } from '../types';

interface Props {
  row: ListingRow;
  config?: MeliConfig;
  connected: boolean;
  /** Sends the price and the units, or publishes it. Answers with what came of it. */
  onSend: () => Promise<string>;
  onSection: () => void;
  onFicha: () => void;
  onEdit: () => void;
}

const linkOf = ({ live, meliItemId = '' }: ListingRow) => live?.permalink ?? `https://articulo.mercadolibre.com.co/${meliItemId.replace(/^([A-Z]{3})(\d+)/, '$1-$2')}`;

/** One part in Mercado Libre: how it is, what it leaves and what can be done. */
export default function ListingView({ row, config, connected, onSend, onSection, onFicha, onEdit }: Props) {
  const { busy, problem, done, run } = useAction();
  const { label, tone, needs } = listingWords(row), action = listingAction(row), there = listingPrice(row, config), profit = config && listingProfit(row, config), checked = Date.parse(row.meliVisitsCheckedAt ?? '');
  const amounts = typeof profit === 'object' ? [
    { name: `Comisión${profit.quoted ? '' : ', calculada'}`, value: -profit.commission }, { name: 'Envío', value: -profit.shipping }, { name: 'Costo fijo de Ajustes', value: -profit.fixed }, { name: 'Lo que te costó', value: -profit.cost },
  ].filter(({ value }) => value) : [];
  return (
    <div className="flex flex-1 flex-col text-sm">
      <div className="grid gap-5 pb-6 pt-1">
        <div className="flex gap-3">
          <Photo src={row.imageUrl} className="size-16" />
          <div className="min-w-0">
            <p className="font-semibold">{readableName(row.productName)}</p>
            <p className="mt-0.5 text-(--soft)">{row.stock > 0 ? plural(row.stock, 'unidad', 'unidades') : 'Agotado'}, {formatCurrency(row.basePrice)} en tu tienda</p>
            <p className="mt-1.5"><Pill tone={tone}>{label}</Pill></p>
          </div>
        </div>
        {(row.resyncReasons.length > 1 ? row.resyncReasons : needs ? [needs] : []).map((reason) => <p key={reason} className="-mt-2 rounded-xl bg-(--warn-faint) px-3.5 py-2.5 font-medium text-(--warn)">{reason}</p>)}
        {row.priceProtected && <p className="-mt-2 text-(--soft)">El precio lo aprobaste en Plan y no cambia solo.</p>}

        {there && (
          <section aria-label="Cuánto te queda">
            <dl className="divide-y divide-(--line)">
              <div className="flex justify-between gap-4 py-2"><dt className="font-medium">{there.published ? 'Precio allá' : 'Precio con el que saldría'}</dt><dd className="font-semibold tabular-nums">{formatCurrency(there.price)}</dd></div>
              {amounts.map(({ name, value }) => <div key={name} className="flex justify-between gap-4 py-2 text-(--soft)"><dt>{name}</dt><dd className="tabular-nums">{formatCurrency(value)}</dd></div>)}
              {typeof profit === 'object' && <div className={`flex justify-between gap-4 py-2 font-semibold ${profit.left < 0 ? 'text-(--bad)' : ''}`}><dt>{profit.left < 0 ? 'Pierdes' : 'Te quedan'}</dt><dd className="tabular-nums">{formatCurrency(Math.abs(profit.left))}{profit.price > 0 && profit.left > 0 && <span className="font-normal text-(--soft)">, el {Math.round(profit.left / profit.price * 100)}&nbsp;%</span>}</dd></div>}
            </dl>
            {profit === 'sin-costo' && <p className="mt-2 text-(--soft)">Escribe cuánto te costó y aquí verás cuánto te queda. <button type="button" onClick={onEdit} className={LINK}>Escribir el costo</button></p>}
            {profit === 'sin-ajustes' && <p className="mt-2 text-(--soft)">En Ajustes falta decir qué cubre el costo fijo para saber cuánto te queda.</p>}
          </section>
        )}

        {row.meliItemId && (
          <dl className="grid gap-3">
            <div><dt className="font-medium">Sección</dt><dd className="mt-0.5 text-(--soft)">{row.meliCategoryPath || row.meliCategoryName || 'Sin leer'}</dd>{row.categoryAudit?.needsCorrection && <dd className="mt-1 text-(--warn)">{row.categoryAudit.reason}</dd>}</div>
            <div><dt className="font-medium">Visitas</dt><dd className="mt-0.5 text-(--soft)">{row.meliVisitsTotal == null ? 'Sin consultar. Actualiza los estados para verlas.' : `${plural(row.meliVisitsTotal, 'visita', 'visitas')} en 30 días${Number.isFinite(checked) ? `, consultadas ${dayWords(checked, Date.now()).replace(/^(\d)/, 'el $1')}` : ''}.`}</dd></div>
          </dl>
        )}

        <div className="flex flex-wrap gap-2">
          {row.meliItemId && <a href={linkOf(row)} target="_blank" rel="noopener noreferrer" className={SECONDARY}><ExternalLink aria-hidden="true" className="size-4" />Ver en Mercado Libre</a>}
          {connected && (row.meliItemId || row.meliExport) && <button type="button" onClick={onFicha} className={SECONDARY}><FileText aria-hidden="true" className="size-4" />Abrir su ficha</button>}
          {connected && row.meliItemId && <button type="button" onClick={onSection} className={SECONDARY}><Shapes aria-hidden="true" className="size-4" />Cambiar la sección</button>}
          <button type="button" onClick={onEdit} className={SECONDARY}><Pencil aria-hidden="true" className="size-4" />Editar el repuesto</button>
        </div>
      </div>
      {connected && (action || done || problem) && (
        <footer className="sticky bottom-0 -mx-4 mt-auto border-t border-(--line) bg-white px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 dark:bg-[#0b1220]">
          {action && <button type="button" disabled={busy} onClick={() => void run(onSend)} className={`${PRIMARY} w-full sm:w-auto`}>{busy ? 'Enviando' : action}</button>}
          {action === 'Publicar' && !busy && !done && <p className="mt-2 text-(--soft)">Queda a la venta apenas Mercado Libre lo acepte.</p>}
          <Outcome problem={problem} done={done} />
        </footer>
      )}
    </div>
  );
}
