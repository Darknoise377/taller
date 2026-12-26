import { campaignInSeason, DEFAULT_SEASONAL_CAMPAIGN, validCampaignDates, type SeasonalCampaignConfig, type SeasonalThemeKey, type SeasonalVisualIntensity, type ShippingConfig, type ShippingRegion } from '@/config/shippingRates';
import { dayName } from './period';

export const SEASONS: { value: SeasonalThemeKey; label: string }[] = [
  { value: 'navidad', label: 'Navidad' }, { value: 'amor_amistad', label: 'Amor y amistad' }, { value: 'halloween', label: 'Halloween' }, { value: 'black_week', label: 'Semana de descuentos' },
  { value: 'independencia', label: 'Independencia' }, { value: 'mundial_2026', label: 'Mundial 2026' },
];
export const INTENSITIES: { value: SeasonalVisualIntensity; label: string }[] = [{ value: 'subtle', label: 'Poca' }, { value: 'medium', label: 'Media' }, { value: 'full', label: 'Toda' }];

const written = (day: string) => dayName(Date.parse(`${day}T12:00:00Z`));

/** Whether the buyers see the campaign today (`today` as «2026-12-25»). */
export function campaignState(campaign: SeasonalCampaignConfig, today: string): { label: string; tone: 'good' | 'warn' | 'calm' } {
  const { enabled, key, startsOn, endsOn } = campaign;
  if (!enabled || key === 'none') return { label: 'Apagada', tone: 'calm' };
  if (campaignInSeason(campaign, today)) {
    const last = endsOn ? written(endsOn) : key === 'navidad' ? '6 de enero' : undefined;
    return { label: `Se ve en la tienda${last ? ` hasta el ${last}` : ''}`, tone: 'good' };
  }
  if (startsOn && today < startsOn) return { label: `Empieza el ${written(startsOn)}`, tone: 'warn' };
  return endsOn && today > endsOn ? { label: `Terminó el ${written(endsOn)}`, tone: 'calm' } : { label: 'Vuelve el 1 de noviembre', tone: 'warn' };
}

/** A department written in two regions pays the first one, so it is only shown there. */
export function withoutRepeated(regions: ShippingRegion[]): ShippingRegion[] {
  const seen = new Set<string>();
  return regions.map((region) => ({ ...region, departments: region.departments.filter((name) => !seen.has(name) && seen.add(name)) }));
}

const amount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** The settings as they were sent, or what is wrong with them. */
export function readShipping(body: Partial<ShippingConfig>): { data: ShippingConfig } | { error: string } {
  const { freeShippingAll = false, freeShippingThreshold, contraentregaSurcharge, regions, seasonalCampaign } = body;
  if (!freeShippingAll && !amount(freeShippingThreshold)) return { error: 'Escribe desde qué monto el envío es gratis.' };
  if (!Array.isArray(regions) || !regions.length) return { error: 'Faltan las tarifas por región.' };
  for (const { label, baseRate } of regions) if (!amount(baseRate)) return { error: `Escribe la tarifa de ${label}.` };
  const campaign = { ...DEFAULT_SEASONAL_CAMPAIGN, ...seasonalCampaign };
  if (!validCampaignDates(campaign)) return { error: 'La campaña tiene que terminar después de empezar.' };
  return { data: { freeShippingAll: !!freeShippingAll, freeShippingThreshold: amount(freeShippingThreshold) ? freeShippingThreshold : 0, contraentregaSurcharge: amount(contraentregaSurcharge) ? contraentregaSurcharge : 0, regions, seasonalCampaign: campaign } };
}
