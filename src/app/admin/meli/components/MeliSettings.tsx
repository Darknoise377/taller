'use client';

import { useState, type FormEvent } from 'react';
import { FIXED_COST, LOGISTICS, MELI_COMMISSION_RATES, normalizeListingType, quoteListing } from '@/lib/meli/priceModel';
import { readMeliSettings, type MeliDraft } from '@/lib/panel/meli';
import { formatCurrency } from '@/utils/formatCurrency';
import { Pesos } from '../../ui/inputs';
import { Ask, Card, Field, FIELD, Outcome, Pill, PRIMARY } from '../../ui/kit';
import SaveBar from '../../ui/SaveBar';
import { useAction } from '../../ui/usePanelData';
import { useUnsaved } from '../../ui/useUnsaved';
import type { MeliConfig, MeliStatus } from '../types';

interface Props { status: MeliStatus; config: MeliConfig; onSave: (settings: MeliDraft) => Promise<unknown>; onDisconnect: () => Promise<unknown> }

const TYPES = [{ value: 'gold_special', name: 'Clásica' }, { value: 'gold_pro', name: 'Premium, con cuotas sin interés' }, { value: 'free', name: 'Gratuita' }];
const rate = (type: string) => `${String(MELI_COMMISSION_RATES[type]).replace('.', ',')}\u00a0%`;

function Account({ status, onDisconnect }: Pick<Props, 'status' | 'onDisconnect'>) {
  const { problem, run } = useAction();
  if (!status.connected) return (
    <Card title="Tu cuenta" text="Conéctala para publicar, recibir las ventas y mantener las unidades iguales en los dos lados.">
      <a href="/api/meli/auth" className={PRIMARY}>Conectar con Mercado Libre</a>
    </Card>
  );
  return (
    <Card title="Tu cuenta" action={<Pill tone="good">Conectada</Pill>}>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p>{status.nickname ? <strong>@{status.nickname}</strong> : 'Cuenta conectada'}</p>
        <Ask label="Desconectar" question="La tienda deja de recibir tus ventas de Mercado Libre y de enviar las unidades. Lo publicado sigue a la venta." yes="Sí, desconectar" onYes={() => run(async () => { await onDisconnect(); })} />
      </div>
      <Outcome problem={problem} />
    </Card>
  );
}

/** What decides the prices there, and the account that is connected. */
export default function MeliSettings({ status, config, onSave, onDisconnect }: Props) {
  const start: MeliDraft = {
    defaultListingType: normalizeListingType(config.defaultListingType), freeInstallments: config.freeInstallments ?? 3, extraMarginPercent: config.extraMarginPercent, fixedCostMode: config.fixedCostMode ?? 'unconfirmed',
    logisticType: config.logisticType ?? null, fixedCostCOP: config.fixedCostCOP, meliShippingCostCOP: config.meliShippingCostCOP ?? 10_000, freeShippingThresholdCOP: config.freeShippingThresholdCOP ?? 60_000,
  };
  const [draft, setDraft] = useState(start), [base, setBase] = useState<number | null>(50_000), { busy, problem, done, run } = useAction();
  const change = (changes: Partial<MeliDraft>) => setDraft((before) => ({ ...before, ...changes })), dirty = JSON.stringify(draft) !== JSON.stringify(start), read = readMeliSettings(draft);
  const example = base && 'data' in read && draft.fixedCostMode !== 'unconfirmed' ? quoteListing(base, read.data as MeliConfig) : undefined;
  useUnsaved(dirty);
  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => { if ('error' in read) throw new Error(read.error); await onSave(read.data); return 'Guardado. Los precios de Mercado Libre se calculan así desde ahora.'; });
  };
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
      {!status.connected && <div className="xl:col-span-2"><Account status={status} onDisconnect={onDisconnect} /></div>}
      <form onSubmit={save} className="grid gap-4">
        <Card title="Cómo se calcula el precio" text="Al precio de tu tienda se le suma lo que cobra Mercado Libre, para que recibas lo mismo.">
          {draft.fixedCostMode === 'unconfirmed' && <p className="mb-5 rounded-xl bg-(--warn-faint) px-3.5 py-2.5 text-sm font-medium text-(--warn)">Falta decir qué cubre el costo fijo. Hasta entonces no se envían precios a Mercado Libre.</p>}
          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
            <Field label="Tipo de publicación" hint="La que se usa si el repuesto no tiene otra. La comisión es aproximada."><select value={draft.defaultListingType} onChange={({ target }) => change({ defaultListingType: target.value })} className={FIELD}>{TYPES.map(({ value, name }) => <option key={value} value={value}>{name}, {rate(value)}</option>)}</select></Field>
            <Field label="Ganancia adicional (%)" hint="Lo que quieres conservar de más en cada venta de allá."><input type="number" inputMode="decimal" min={0} max={79} step={0.5} value={draft.extraMarginPercent ?? ''} onChange={({ target }) => change({ extraMarginPercent: target.value === '' ? null : Number(target.value) })} className={FIELD} /></Field>
            <Field label="¿Qué cubre el costo fijo?"><select value={draft.fixedCostMode} onChange={({ target }) => change({ fixedCostMode: target.value as MeliDraft['fixedCostMode'] })} className={FIELD}><option value="unconfirmed" disabled>Elige una</option>{Object.entries(FIXED_COST).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></Field>
            <Field label="Costo fijo por venta" hint="Bolsa, caja o el envío, según lo que elegiste."><Pesos value={draft.fixedCostCOP} onChange={(fixedCostCOP) => change({ fixedCostCOP })} /></Field>
            <Field label="Mercado Libre exige envío gratis desde"><Pesos value={draft.freeShippingThresholdCOP} onChange={(freeShippingThresholdCOP) => change({ freeShippingThresholdCOP })} /></Field>
            <Field label="Lo que te descuentan por ese envío" hint="Lo que pagas en promedio cuando el envío es gratis."><Pesos value={draft.meliShippingCostCOP} onChange={(meliShippingCostCOP) => change({ meliShippingCostCOP })} /></Field>
            <Field label="Cómo entregas los paquetes" hint="Para las publicaciones nuevas."><select value={draft.logisticType ?? ''} onChange={({ target }) => change({ logisticType: target.value || null })} className={FIELD}><option value="">Elige una</option>{Object.entries({ ...(draft.logisticType && { [draft.logisticType]: draft.logisticType }), ...LOGISTICS }).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></Field>
          </div>
        </Card>
        <SaveBar dirty={dirty} busy={busy} problem={problem} done={done} label="Guardar los ajustes" onDiscard={() => setDraft(start)} />
      </form>
      <div className="grid gap-4">
        {status.connected && <Account status={status} onDisconnect={onDisconnect} />}
        <Card title="Prueba un precio">
          <Field label="Precio en tu tienda"><Pesos value={base} onChange={setBase} /></Field>
          <div aria-live="polite" className="mt-4 text-sm">
            {example ? <>
              <p className="text-(--soft)">Allá saldría en</p>
              <p className="mt-0.5 text-2xl font-semibold tracking-tight">{formatCurrency(example.meliPrice)}</p>
              <dl className="mt-3 divide-y divide-(--line)">{[{ name: 'Comisión', value: example.meliCommissionAmount }, { name: 'Envío', value: example.shippingCost }, { name: 'Costo fijo', value: example.fixedCostCOP }, { name: 'Recibes', value: example.netToSeller }].map(({ name, value }) => <div key={name} className="flex justify-between gap-4 py-2 last:font-semibold"><dt>{name}</dt><dd className="tabular-nums">{formatCurrency(value)}</dd></div>)}</dl>
            </> : <p className="text-(--soft)">{'error' in read ? read.error : draft.fixedCostMode === 'unconfirmed' ? 'Elige qué cubre el costo fijo para verlo.' : 'Escribe un precio.'}</p>}
          </div>
        </Card>
      </div>
    </div>
  );
}
