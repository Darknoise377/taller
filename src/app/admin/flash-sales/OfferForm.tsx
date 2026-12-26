'use client';

import { useState } from 'react';
import { DAY, localDay } from '@/lib/meli/analytics';
import type { CatalogueItem } from '@/lib/panel/catalogue';
import { offerFromClock, offerNotes, offerToClock, priceWith, type PanelOffer } from '@/lib/panel/offers';
import { profitWords } from '@/lib/panel/partForm';
import { formatCurrency } from '@/utils/formatCurrency';
import { Pesos } from '../ui/inputs';
import { Choice, Field, FIELD } from '../ui/kit';
import PartsField from '../ui/PartsField';
import ScopeFields, { Percentage } from '../ui/ScopeFields';
import SheetForm, { Check, Warnings } from '../ui/SheetForm';

interface Props {
  /** Without it, the offer is new. */
  offer?: PanelOffer;
  parts: CatalogueItem[];
  now: number;
  onSave: (offer: PanelOffer) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
}

const newOffer = (now: number): PanelOffer => ({
  id: '', name: '', description: null, mode: 'REAL', discount: 10, startTime: new Date(now).toISOString(), endTime: new Date(localDay(now) + 8 * DAY - 60_000).toISOString(), isActive: true, appliesTo: 'PRODUCT', targetCategories: [], targetProductIds: [], products: [],
});

export default function OfferForm({ offer: saved, parts, now, onSave, onDelete }: Props) {
  const [offer, setOffer] = useState(() => saved ?? newOffer(now)), [written, setWritten] = useState<Record<string, number | null>>(() => Object.fromEntries((saved?.products ?? []).map(({ productId, targetPrice }) => [productId, targetPrice])));
  const change = (changes: Partial<PanelOffer>) => setOffer((before) => ({ ...before, ...changes }));

  const priced = offer.mode === 'FIXED_PRICE', set = (id: string, price: number | null) => setWritten((before) => ({ ...before, [id]: price }));
  // A price of its own shows the usual one crossed out, so it carries no percentage.
  const current: PanelOffer = priced ? { ...offer, discount: 0, appliesTo: 'PRODUCT', products: Object.entries(written).map(([productId, targetPrice]) => ({ productId, targetPrice: targetPrice ?? 0 })) } : { ...offer, products: [] };
  const notes = offerNotes({ ...current, products: current.products.filter(({ targetPrice }) => targetPrice > 0) }, parts, now);

  return (
    <SheetForm save={saved ? 'Guardar la oferta' : 'Crear la oferta'} onSave={() => onSave(current)} remove={saved && { question: 'Los repuestos vuelven a su precio normal y la oferta no se puede recuperar. Si puede servirte después, apágala.', yes: 'Sí, eliminarla', onYes: onDelete }}>
      <Field label="Nombre" hint="Es para ti: en la tienda no se ve."><input value={offer.name} onChange={({ target }) => change({ name: target.value })} required maxLength={120} autoComplete="off" className={FIELD} /></Field>
      <div>
        <p className="mb-1.5 font-medium">Qué hace</p>
        <Choice label="Qué hace la oferta" value={offer.mode} onChange={(mode) => change({ mode })}
          options={[{ value: 'REAL', label: 'Bajar un porcentaje' }, { value: 'FIXED_PRICE', label: 'Poner un precio' }, ...(saved?.mode === 'ANCHOR' ? [{ value: 'ANCHOR' as const, label: 'Solo tachar otro precio' }] : [])]} />
      </div>
      {priced ? (
        <PartsField ids={Object.keys(written)} parts={parts} onAdd={({ id }) => set(id, null)} onDrop={(id) => setWritten((before) => Object.fromEntries(Object.entries(before).filter(([other]) => other !== id)))}>
          {({ id, price, cost }, name) => <>
            <p className="tabular-nums text-(--soft)">Normal {formatCurrency(price)}</p>
            <div className="mt-2 max-w-44"><Pesos value={written[id]} onChange={(value) => set(id, value)} required aria-label={`Precio de oferta de ${name}`} placeholder="Precio de oferta" /></div>
            {!!written[id] && <p className="mt-1 text-(--soft)">{profitWords(written[id], cost ?? null)}</p>}
          </>}
        </PartsField>
      ) : <>
        <Percentage value={offer.discount} onChange={(discount) => change({ discount })} />
        <ScopeFields scope={offer} parts={parts} onChange={change} what="con la oferta" priceOf={(part) => priceWith(current, part).displayPrice} />
      </>}
      <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
        <Field label="Empieza"><input type="datetime-local" value={offerToClock(offer.startTime)} required onChange={({ target }) => { const startTime = offerFromClock(target.value); if (startTime) change({ startTime }); }} className={FIELD} /></Field>
        <Field label="Termina" hint={offer.endTime ? undefined : 'Sin fecha, sigue hasta que la apagues.'}><input type="datetime-local" value={offerToClock(offer.endTime)} onChange={({ target }) => change({ endTime: offerFromClock(target.value) })} className={FIELD} /></Field>
      </div>
      <Check label="Encendida" hint="Apagada, los repuestos quedan con su precio normal." checked={offer.isActive} onChange={(isActive) => change({ isActive })} />
      <Warnings notes={notes} />
    </SheetForm>
  );
}
