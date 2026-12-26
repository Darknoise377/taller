'use client';

import { useState, type FormEvent } from 'react';
import type { SeasonalCampaignConfig, SeasonalThemeKey, ShippingConfig } from '@/config/shippingRates';
import { campaignState, INTENSITIES, readShipping, SEASONS, withoutRepeated } from '@/lib/panel/shipping';
import { formatCurrency } from '@/utils/formatCurrency';
import { Pesos } from '../ui/inputs';
import { Card, Choice, Field, FIELD, Pill } from '../ui/kit';
import SaveBar from '../ui/SaveBar';
import { Check } from '../ui/SheetForm';
import { useAction } from '../ui/usePanelData';
import { useUnsaved } from '../ui/useUnsaved';

type Amount = number | null;
/** While it is written, an amount may be empty. */
type Draft = Omit<ShippingConfig, 'freeShippingThreshold' | 'contraentregaSurcharge' | 'regions' | 'seasonalCampaign'> & {
  freeShippingThreshold: Amount; contraentregaSurcharge: Amount; regions: { label: string; baseRate: Amount; departments: string[] }[]; seasonalCampaign: SeasonalCampaignConfig;
};
interface Props { saved: ShippingConfig; today: string; onSave: (config: ShippingConfig) => Promise<unknown> }

export default function ShippingForm({ saved, today, onSave }: Props) {
  const start = saved as Draft, [draft, setDraft] = useState(start), { busy, problem, done, run } = useAction();
  const change = (changes: Partial<Draft>) => setDraft((before) => ({ ...before, ...changes }));
  const campaign = draft.seasonalCampaign, decorate = (changes: Partial<SeasonalCampaignConfig>) => change({ seasonalCampaign: { ...campaign, ...changes } });
  const dirty = JSON.stringify(draft) !== JSON.stringify(start), state = campaignState(campaign, today), shown = withoutRepeated(draft.regions as ShippingConfig['regions']);
  useUnsaved(dirty);

  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const read = readShipping(draft as ShippingConfig);
      if ('error' in read) throw new Error(read.error);
      await onSave(read.data);
      return 'Guardado. La tienda ya cobra así.';
    });
  };

  return (
    <form onSubmit={save} className="grid gap-4 xl:grid-cols-2 xl:items-start">
      <Card title="Envío" text={<>En la tienda se lee: <strong className="text-(--ink)">{draft.freeShippingAll ? 'Envío gratis en todas las compras' : `Envío gratis desde ${formatCurrency(draft.freeShippingThreshold ?? 0)}`}</strong></>}>
        <div className="grid gap-5 text-sm">
          <Choice label="Cuándo es gratis" value={draft.freeShippingAll ? 'siempre' : 'monto'} onChange={(value) => change({ freeShippingAll: value === 'siempre' })} options={[{ value: 'monto', label: 'Gratis desde un monto' }, { value: 'siempre', label: 'Siempre gratis' }]} />
          {!draft.freeShippingAll && <>
            <Field label="Gratis desde" className="max-w-52"><Pesos value={draft.freeShippingThreshold} onChange={(freeShippingThreshold) => change({ freeShippingThreshold })} /></Field>
            <fieldset>
              <legend className="font-medium">Lo que paga el comprador por debajo de ese monto</legend>
              <ul className="mt-2 divide-y divide-(--line)">
                {shown.map(({ label, departments }, index) => (
                  <li key={label} className="flex items-center justify-between gap-4 py-2.5">
                    <div className="min-w-0"><p className="font-medium">{label}</p>{departments.join() !== label && <p className="text-(--soft)">{departments.join(', ')}</p>}</div>
                    <div className="w-32 shrink-0"><Pesos value={draft.regions[index].baseRate} aria-label={`Tarifa de ${label}`} onChange={(baseRate) => change({ regions: draft.regions.map((region, place) => place === index ? { ...region, baseRate } : region) })} /></div>
                  </li>
                ))}
              </ul>
            </fieldset>
          </>}
          <Field label="Recargo por pagar al recibir" hint="Hoy la tienda no ofrece ese pago, así que no se cobra." className="max-w-80"><Pesos value={draft.contraentregaSurcharge} onChange={(contraentregaSurcharge) => change({ contraentregaSurcharge })} className="max-w-52" /></Field>
        </div>
      </Card>

      <Card title="Campaña de temporada" text="Cambia los colores y la decoración de la tienda." action={<Pill tone={state.tone}>{state.label}</Pill>}>
        <div className="grid gap-5 text-sm">
          <Check label="Encendida" checked={campaign.enabled && campaign.key !== 'none'} onChange={(enabled) => decorate({ enabled, ...(campaign.key === 'none' && { key: 'navidad' as const }) })} />
          <Field label="Temporada" className="max-w-72"><select value={campaign.key} onChange={({ target }) => decorate({ key: target.value as SeasonalThemeKey })} className={FIELD}>{campaign.key === 'none' && <option value="none">Ninguna</option>}{SEASONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select></Field>
          <div>
            <p className="mb-1.5 font-medium">Cuánta decoración</p>
            <Choice label="Cuánta decoración" options={INTENSITIES} value={campaign.intensity} onChange={(intensity) => decorate({ intensity })} />
          </div>
          <Check label="Con movimiento" hint="Luces y adornos que se mueven." checked={campaign.animationsEnabled !== false} onChange={(animationsEnabled) => decorate({ animationsEnabled })} />
          <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
            <Field label="Primer día"><input type="date" value={campaign.startsOn ?? ''} onChange={({ target }) => decorate({ startsOn: target.value })} className={FIELD} /></Field>
            <Field label="Último día" hint={campaign.key === 'navidad' && !campaign.endsOn ? 'Sin fecha, la Navidad va del 1 de noviembre al 6 de enero.' : undefined}><input type="date" value={campaign.endsOn ?? ''} onChange={({ target }) => decorate({ endsOn: target.value })} className={FIELD} /></Field>
          </div>
          <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
            <Field label="Enlace junto a los combos" hint="Se ve en la portada mientras dure la campaña."><input value={campaign.ctaLabel} onChange={({ target }) => decorate({ ctaLabel: target.value })} maxLength={40} placeholder="Ver todos" className={FIELD} /></Field>
            <Field label="A dónde lleva"><input value={campaign.ctaHref} onChange={({ target }) => decorate({ ctaHref: target.value.trim() })} maxLength={200} placeholder="/combos" pattern="/.*" title="Una dirección de la tienda, como /combos" className={FIELD} /></Field>
          </div>
        </div>
      </Card>

      <SaveBar dirty={dirty} busy={busy} problem={problem} done={done} label="Guardar los cambios" onDiscard={() => setDraft(start)} className="xl:col-span-2" />
    </form>
  );
}
