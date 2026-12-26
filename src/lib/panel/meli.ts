import type { ListingRow, MeliConfig, MeliOrderRow } from '@/app/admin/meli/types';
import { comboOffer } from '@/lib/catalog/combo';
import { inTransit } from '@/lib/meli/dispatch';
import { orderAmounts } from '@/lib/meli/orderAmounts';
import { comboBasis, priceBasis, quoteListing } from '@/lib/meli/priceModel';
import { hasForbiddenWords } from '@/utils/meliSanitizer';
import type { PanelCombo } from './combos';
import { momentWords } from './period';

/** The parts of Mercado Libre, by what they are for. The address of the screen names them: `?ver=despachos`. */
export const MELI_AREAS = [
  { id: 'publicaciones', label: 'Publicaciones', parts: [{ id: 'productos', label: 'Productos' }, { id: 'corregir', label: 'Corregir' }, { id: 'combos', label: 'Combos' }, { id: 'fichas', label: 'Fichas' }] },
  { id: 'ventas', label: 'Ventas', parts: [{ id: 'ventas', label: 'Todas las ventas' }, { id: 'despachos', label: 'Despachos' }, { id: 'devoluciones', label: 'Devoluciones' }, { id: 'atencion', label: 'Atención' }] },
  { id: 'resultados', label: 'Resultados', parts: [{ id: 'control', label: 'Control' }, { id: 'plan', label: 'Plan' }, { id: 'reporte', label: 'Reporte' }, { id: 'campanas', label: 'Campañas' }] },
  { id: 'ajustes', label: 'Ajustes', parts: [{ id: 'ajustes', label: 'Ajustes' }] },
] as const;
export type MeliArea = (typeof MELI_AREAS)[number];
export type MeliPart = MeliArea['parts'][number]['id'];

export const areaOf = (part: MeliPart): MeliArea => MELI_AREAS.find(({ parts }) => parts.some(({ id }) => id === part))!;
export const partFrom = (value: string | null): MeliPart => MELI_AREAS.flatMap(({ parts }): { id: MeliPart }[] => [...parts]).find(({ id }) => id === value)?.id ?? 'productos';

type Tone = 'good' | 'warn' | 'bad' | 'calm';
type State = { label: string; tone: Tone };
const SALES: Record<string, State> = {
  cancelled: { label: 'Cancelada', tone: 'calm' }, refunded: { label: 'Reembolsada', tone: 'warn' }, partially_refunded: { label: 'Reembolso parcial', tone: 'warn' }, pending_cancel: { label: 'Por cancelar', tone: 'warn' },
  payment_required: { label: 'Sin pagar', tone: 'warn' }, confirmed: { label: 'Sin pagar', tone: 'warn' }, payment_in_process: { label: 'Pago en proceso', tone: 'warn' }, partially_paid: { label: 'Pago incompleto', tone: 'warn' },
};
const SHIPMENTS: Record<string, State> = {
  pending: { label: 'Por preparar', tone: 'warn' }, handling: { label: 'Por preparar', tone: 'warn' }, ready_to_ship: { label: 'Por entregar al transportador', tone: 'warn' }, shipped: { label: 'En camino', tone: 'good' }, delivered: { label: 'Entregada', tone: 'good' },
  not_delivered: { label: 'No se pudo entregar', tone: 'bad' }, cancelled: { label: 'Envío cancelado', tone: 'calm' }, to_be_agreed: { label: 'Se acuerda con el comprador', tone: 'calm' },
};
/** How a sale of Mercado Libre is. A paid one with money given back is not a whole sale. */
export function saleState(order: Pick<MeliOrderRow, 'status' | 'rawPayload'>): State {
  const status = order.status.toLowerCase();
  if (status === 'paid') return orderAmounts(order, null).paid ? { label: 'Pagada', tone: 'good' } : { label: 'Con reembolso', tone: 'warn' };
  return SALES[status] ?? { label: 'Sin estado', tone: 'calm' };
}
export function shipmentState(shipment?: { status?: string; substatus?: string } | null): State {
  const { status, substatus } = shipment ?? {};
  return SHIPMENTS[status && inTransit({ status, substatus }) ? 'shipped' : status ?? ''] ?? { label: 'Sin consultar', tone: 'calm' };
}
const KEPT: Record<string, { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Activa', tone: 'good' }, PAUSED: { label: 'Pausada', tone: 'calm' }, UNDER_REVIEW: { label: 'En revisión', tone: 'warn' }, CLOSED: { label: 'Cerrada', tone: 'bad' }, ERROR: { label: 'Con un problema', tone: 'bad' },
};
const HEALTH: Record<string, Tone> = { ok: 'good', warning: 'warn', error: 'bad', unknown: 'calm' };

/** How a listing is, and the first thing that is wrong with it. */
export function listingWords({ meliItemId, meliExport, live, localStatus, resyncReasons }: ListingRow): { label: string; tone: Tone; needs?: string } {
  if (!meliItemId) return meliExport ? { label: 'Por publicar', tone: 'warn' } : { label: 'Sin publicar', tone: 'calm' };
  const state = live ? { label: live.statusLabel, tone: HEALTH[live.health] } : KEPT[localStatus ?? ''] ?? { label: 'Sin consultar', tone: 'calm' as const };
  const needs = resyncReasons[0] ?? live?.pauseReason ?? live?.statusDetail;
  return needs ? { ...state, needs } : state;
}

/** What can be sent of a part right now. */
export function listingAction({ meliItemId, syncState, resyncReasons }: ListingRow): 'Publicar' | 'Enviar los cambios' | undefined {
  if (!meliItemId) return syncState === 'pending' ? 'Publicar' : undefined;
  return syncState === 'out_of_sync' || resyncReasons.length ? 'Enviar los cambios' : undefined;
}

export interface ListingProfit { price: number; commission: number; shipping: number; fixed: number; cost: number; left: number; /** Whether Mercado Libre said the amounts, or the store estimates them. */ quoted: boolean }

/** What a sale leaves there, once everything is paid. */
export function listingProfit(row: ListingRow, config: MeliConfig): ListingProfit | 'sin-costo' | 'sin-ajustes' {
  if (!row.cost || row.cost <= 0) return 'sin-costo';
  if (!classified(config)) return 'sin-ajustes';
  const estimate = quoteListing(priceBasis(row.basePrice, row.cost), config, row.listingType), price = row.live?.livePrice ?? (row.meliItemId && row.meliPrice > 0 ? row.meliPrice : estimate.meliPrice);
  const said = row.quote?.meliPrice === price ? row.quote : undefined, provision = config.fixedCostMode === 'shipping' ? config.fixedCostCOP : 0;
  const commission = said?.fee ?? Math.round(price * estimate.meliCommissionRate / 100), fixed = said?.operating ?? estimate.fixedCostCOP;
  const shipping = said?.shipping ?? (price >= (config.freeShippingThresholdCOP ?? 60_000) ? Math.max(config.meliShippingCostCOP ?? 10_000, provision) : provision);
  return { price, commission, shipping, fixed, cost: row.cost, left: price - commission - shipping - fixed - row.cost, quoted: !!said };
}

/** The price that a part has there, or the one it would have. */
export function listingPrice(row: ListingRow, config?: MeliConfig): { price: number; published: boolean } | undefined {
  const published = row.live?.livePrice ?? (row.meliItemId && row.meliPrice > 0 ? row.meliPrice : undefined);
  if (published) return { price: published, published: true };
  if (!classified(config)) return undefined;
  return { price: quoteListing(priceBasis(row.basePrice, row.cost), config, row.listingType).meliPrice, published: false };
}

const classified = (config?: MeliConfig): config is MeliConfig => config?.fixedCostMode === 'operating' || config?.fixedCostMode === 'shipping';

export interface ComboListing { /** How many can be sold there with the pieces that there are. */ units: number; price?: number; label: string; tone: Tone; needs?: string; action?: 'Publicar' | 'Enviar los cambios' }

/** How a combo is there, and what can be sent of it. */
export function comboListing(combo: PanelCombo, config?: MeliConfig): ComboListing {
  const { meliListing, meliExport, meliTitle, name, items, meliListingType, price } = combo, units = items.length ? Math.max(0, comboOffer(combo).stock) : 0;
  const state = meliListing ? KEPT[meliListing.status] ?? { label: 'Sin consultar', tone: 'calm' as const } : meliExport ? { label: 'Por publicar', tone: 'warn' as const } : { label: 'No se vende allá', tone: 'calm' as const };
  const needs = !meliListing && !meliExport ? undefined : hasForbiddenWords(meliTitle || name) ? 'Su título tiene palabras que Mercado Libre no permite' : !meliListing && !units ? 'Sin unidades para publicarlo' : undefined;
  const action = meliListing ? 'Enviar los cambios' : meliExport && units ? 'Publicar' : undefined;
  return { units, ...(classified(config) && { price: quoteListing(comboBasis(price, items), config, meliListingType).meliPrice }), ...state, ...(needs && { needs }), ...(action && { action }) };
}

/** The settings of the channel while they are written: an amount may be empty. */
export interface MeliDraft {
  defaultListingType: string; freeInstallments: number; extraMarginPercent: number | null; fixedCostMode: NonNullable<MeliConfig['fixedCostMode']>; logisticType: string | null;
  fixedCostCOP: number | null; meliShippingCostCOP: number | null; freeShippingThresholdCOP: number | null;
}
export function readMeliSettings(draft: MeliDraft): { data: MeliDraft } | { error: string } {
  if (draft.extraMarginPercent === null || draft.extraMarginPercent < 0 || draft.extraMarginPercent >= 80) return { error: 'La ganancia adicional va de 0 a 79.' };
  if (draft.fixedCostCOP === null) return { error: 'Escribe el costo fijo por venta. Si no tienes, pon 0.' };
  if (draft.meliShippingCostCOP === null) return { error: 'Escribe cuánto te descuentan por el envío gratis.' };
  if (draft.freeShippingThresholdCOP === null) return { error: 'Escribe desde qué precio Mercado Libre exige envío gratis.' };
  return { data: draft };
}

const counted = (count: number, one: string, more: string) => `${count} ${count === 1 ? one : more}`;

export interface SentAnswer { action: string; /** What was done with the text of the listing. */ text?: 'approved' | 'added' | 'kept'; notice?: string }
const TEXTS = {
  approved: 'Precio, unidades y la descripción que aprobaste, enviados.',
  added: 'Precio y unidades enviados. Se agregó la descripción que faltaba.',
  kept: 'Precio y unidades enviados. El texto publicado se conservó: para cambiarlo, abre su ficha.',
};
/** What came of sending one listing. */
export const sentWords = ({ action, text, notice }: SentAnswer): string => notice ?? (action === 'published' ? 'Publicado en Mercado Libre.' : TEXTS[text ?? 'kept']);

/** What came of bringing the sales and sending the units. */
export function syncWords({ syncedProducts = 0, syncedCombos = 0 }: { syncedProducts?: number; syncedCombos?: number }): string {
  const sent = [syncedProducts && counted(syncedProducts, 'repuesto', 'repuestos'), syncedCombos && counted(syncedCombos, 'combo', 'combos')].filter(Boolean).join(' y ');
  return sent ? `Revisamos tus ventas y enviamos las unidades de ${sent}.` : 'Revisamos tus ventas. Las unidades ya estaban al día.';
}
export function lastSyncWords(last: MeliConfig['lastRun'], now: number): string {
  const time = Date.parse(last?.timestamp ?? '');
  if (!last || !Number.isFinite(time)) return 'Aún no se ha sincronizado';
  return `Sincronizado ${momentWords(time, now)}${last.errorsCount ? `, con ${counted(last.errorsCount, 'aviso', 'avisos')}` : ''}`;
}

/** The groups of the list, from what waits for the owner to what is well. */
export const LISTING_VIEWS: { id: string; label: string; holds: (row: ListingRow) => boolean; empty: string }[] = [
  { id: 'todos', label: 'Todos', holds: () => true, empty: 'Aún no hay repuestos en la tienda' },
  { id: 'cambios', label: 'Faltan cambios', holds: ({ syncState }) => syncState === 'out_of_sync', empty: 'Lo publicado tiene tus precios y unidades de hoy' },
  { id: 'alertas', label: 'Con alertas', holds: ({ syncState }) => syncState === 'issues', empty: 'Ninguna publicación tiene alertas' },
  { id: 'seccion', label: 'En otra sección', holds: ({ categoryAudit }) => !!categoryAudit?.needsCorrection, empty: 'Todas están en su sección' },
  { id: 'publicar', label: 'Por publicar', holds: ({ syncState }) => syncState === 'pending', empty: 'No hay repuestos esperando para publicarse' },
  { id: 'dia', label: 'Al día', holds: ({ meliItemId, syncState }) => !!meliItemId && syncState === 'synced', empty: 'Aún no hay publicaciones al día' },
  { id: 'fuera', label: 'Sin publicar', holds: ({ meliItemId, meliExport }) => !meliItemId && !meliExport, empty: 'Todos tus repuestos están en Mercado Libre' },
];
