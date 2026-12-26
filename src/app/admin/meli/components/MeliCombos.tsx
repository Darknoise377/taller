'use client';

import { ExternalLink } from 'lucide-react';
import IntentLink from '@/components/IntentLink';
import { readableName } from '@/lib/catalog/partName';
import type { PanelCombo } from '@/lib/panel/combos';
import { comboListing, sentWords, type SentAnswer } from '@/lib/panel/meli';
import { formatCurrency } from '@/utils/formatCurrency';
import { Ask, Empty, Failure, LINK, Outcome, Photo, Pill, PRIMARY, SECONDARY, Skeleton } from '../../ui/kit';
import { askPanel, useAction, usePanelData } from '../../ui/usePanelData';
import type { MeliConfig } from '../types';

interface Props { combos: PanelCombo[]; config?: MeliConfig; connected: boolean; onSend: (id: string) => Promise<string>; onFicha: (key: string) => void }

function Line({ combo, config, connected, onSend, onFicha }: Omit<Props, 'combos'> & { combo: PanelCombo }) {
  const { busy, problem, done, run } = useAction(), { units, price, label, tone, needs, action } = comboListing(combo, config), listing = combo.meliListing;
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 py-4 text-sm sm:gap-x-4">
      <Photo src={combo.imageUrl} className="size-16 sm:row-span-2 sm:size-20" />
      <div className="min-w-0">
        <p className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5"><IntentLink href={`/admin/combos?combo=${combo.id}`} className={`${LINK} min-w-0 flex-1 basis-52`}>{readableName(combo.name)}</IntentLink> <Pill tone={tone}>{label}</Pill></p>
        <p className="mt-1.5 flex flex-wrap items-baseline gap-x-5 gap-y-0.5 text-(--soft)">
          <span>{units} para vender</span>{' '}
          {price !== undefined && <span>Allá saldría en <span className="font-semibold tabular-nums text-(--ink)">{formatCurrency(price)}</span></span>}{' '}
          <span className="tabular-nums">{formatCurrency(combo.price)} en tu tienda</span>
        </p>
        {needs && <p className="mt-1 text-(--warn)">{needs}</p>}
      </div>
      <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-2">
        {connected && (listing || combo.meliExport) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {action && (action === 'Publicar' ? <Ask label={busy ? 'Publicando' : action} question="Queda a la venta apenas Mercado Libre lo acepte. ¿Publicarlo?" yes="Sí, publicar" className={PRIMARY} onYes={() => run(() => onSend(combo.id))} />
              : <button type="button" disabled={busy} onClick={() => void run(() => onSend(combo.id))} className={needs ? PRIMARY : SECONDARY}>{busy ? 'Enviando' : action}</button>)}
            <button type="button" onClick={() => onFicha(`combo:${combo.id}`)} className={SECONDARY}>Abrir su ficha</button>
            {listing?.meliPermalink && <a href={listing.meliPermalink} target="_blank" rel="noopener noreferrer" className={SECONDARY}><ExternalLink aria-hidden="true" className="size-4" />Ver en Mercado Libre</a>}
          </div>
        )}
        <Outcome problem={problem} done={done} />
      </div>
    </li>
  );
}

/** The combos of the store, and how each one is in Mercado Libre. */
export function MeliCombosView({ combos, ...rest }: Props) {
  if (!combos.length) return <Empty title="Aún no hay combos">Arma uno en Combos y márcalo para venderlo también en Mercado Libre.</Empty>;
  return (
    <>
      <p className="mb-2 text-sm text-(--soft)">Para vender uno allá, ábrelo en Combos y marca «Venderlo también en Mercado Libre».</p>
      <ul className="divide-y divide-(--line) rounded-2xl border border-(--line) bg-(--card) px-4 sm:px-5">{combos.map((combo) => <Line key={combo.id} combo={combo} {...rest} />)}</ul>
    </>
  );
}

export default function MeliCombos(props: Pick<Props, 'config' | 'connected' | 'onFicha'>) {
  const { data, error, reload } = usePanelData<PanelCombo[]>('/api/admin/combos');
  const send = async (id: string) => { const answer = await askPanel<SentAnswer>(`/api/meli/sync/combo/${id}`, { method: 'POST' }); reload(); return sentWords(answer); };
  if (error) return <Failure message={error} onRetry={reload} />;
  return data ? <MeliCombosView {...props} combos={data} onSend={send} /> : <div role="status" aria-label="Cargando los combos"><Skeleton className="h-72" /></div>;
}
