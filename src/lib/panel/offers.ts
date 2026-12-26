import { getProductCategoryLabel, isProductCategory } from '@/constants/productCategories';
import { shortName } from '@/lib/catalog/partName';
import { priceToday, saleAppliesToProduct } from '@/lib/store/saleAppliesToProduct';
import type { DiscountMode } from '@/utils/formatCurrency';
import { formatCurrency } from '@/utils/formatCurrency';
import type { CatalogueItem } from './catalogue';
import { dayName, hourWords } from './period';

export type OfferScope = 'ALL' | 'CATEGORY' | 'PRODUCT';
export interface PanelOffer extends Scope {
  id: string;
  name: string;
  description: string | null;
  mode: DiscountMode;
  discount: number;
  startTime: string;
  endTime: string | null;
  isActive: boolean;
  targetPrice?: number | null;
  /** What each part costs while it lasts, when the offer is a price and not a percentage. */
  products: { productId: string; targetPrice: number }[];
}

const BOGOTA = 5 * 3_600_000;
/** What a date field of the browser shows, with the clock of Colombia wherever the computer is. */
export const offerToClock = (moment: string | null) => moment ? new Date(Date.parse(moment) - BOGOTA).toISOString().slice(0, 16) : '';
export const offerFromClock = (written: string) => written ? new Date(Date.parse(`${written}:00Z`) + BOGOTA).toISOString() : null;

/** «31 de diciembre, 3:00 p. m.». What ends at midnight ended the day before. */
const ending = (time: number) => /T(?:00:00|23:59)/.test(new Date(time - BOGOTA).toISOString()) ? dayName(time - 60_000) : `${dayName(time)}, ${hourWords(time)}`;

/** How an offer is today: turned on is not the same as running. */
export function offerState({ isActive, startTime, endTime }: Pick<PanelOffer, 'isActive' | 'startTime' | 'endTime'>, now: number): { id: 'en-curso' | 'programada' | 'terminada'; label: string; tone: 'good' | 'warn' | 'calm' } {
  const start = Date.parse(startTime), end = endTime ? Date.parse(endTime) : Infinity;
  if (end < now) return { id: 'terminada', label: `Terminó el ${ending(end)}`, tone: 'calm' };
  if (!isActive) return { id: 'terminada', label: 'Apagada', tone: 'calm' };
  if (start > now) return { id: 'programada', label: `Empieza el ${dayName(start)}`, tone: 'warn' };
  return { id: 'en-curso', label: endTime ? `Hasta el ${ending(end)}` : 'En curso', tone: 'good' };
}

const several = (count: number) => count === 1 ? '1 repuesto' : `${count} repuestos`;
const list = (words: string[]) => words.length > 1 ? `${words.slice(0, -1).join(', ')} y ${words.at(-1)}` : words[0] ?? '';
export const scopeWords = ({ appliesTo, targetCategories, targetProductIds }: Scope, all = 'toda la tienda') =>
  appliesTo === 'ALL' ? all : appliesTo === 'CATEGORY' ? list(targetCategories.map((category) => isProductCategory(category) ? getProductCategoryLabel(category) : category)) : several(targetProductIds.length);

export function offerWords(offer: PanelOffer): string {
  if (offer.mode === 'FIXED_PRICE') return `Precio especial en ${several(offer.products.length)}`;
  return offer.mode === 'ANCHOR' ? `Precio normal con otro tachado, en ${scopeWords(offer)}` : `${offer.discount} % menos en ${scopeWords(offer)}`;
}

/** What a buyer pays for a part with this offer alone, and the price that is shown crossed out. */
export const priceWith = (offer: PanelOffer, part: Pick<CatalogueItem, 'id' | 'category' | 'price'>) => priceToday(part, [{ ...offer, targetPrice: offer.targetPrice ?? null }]);

/** What is wrong with a new price, part by part: dearer than the usual one, or below what the part costs. */
export function priceNotes(parts: CatalogueItem[], priceOf: (part: CatalogueItem) => number): string[] {
  const losses: string[] = [], dearer: string[] = [];
  for (const part of parts) {
    const price = priceOf(part), name = shortName(part.name, 50);
    if (price > part.price) dearer.push(`${name} queda en ${formatCurrency(price)}, más caro que su precio normal de ${formatCurrency(part.price)}.`);
    else if (part.cost && price < part.cost) losses.push(`Pierdes ${formatCurrency(part.cost - price)} en cada unidad de ${name}.`);
  }
  const first = (notes: string[], more: (count: number) => string) => notes.length > 2 ? [notes[0], more(notes.length - 1)] : notes;
  return [
    ...first(dearer, (count) => `Otros ${count} repuestos también quedan más caros que su precio normal.`),
    ...first(losses, (count) => `Otros ${count} repuestos también quedan por debajo de lo que te cuestan.`),
  ];
}

/** What the owner should know before the buyers do. Nothing about an offer that no longer sells. */
export function offerNotes(offer: PanelOffer, parts: CatalogueItem[], now: number): string[] {
  if (offerState(offer, now).id === 'terminada') return [];
  return [
    ...priceNotes(parts.filter(({ id, category }) => saleAppliesToProduct(offer, id, category)), (part) => priceWith(offer, part).displayPrice),
    ...(offer.mode === 'ANCHOR' ? ['Muestra un precio tachado que nunca se cobró. Puede tomarse como publicidad engañosa (Ley 1480, artículo 30).'] : []),
    ...(offer.endTime ? [] : ['No tiene fecha de fin.']),
  ];
}

/** What an offer or a code lowers. */
export interface Scope { appliesTo: OfferScope; targetCategories: string[]; targetProductIds: string[] }

export const covers = ({ appliesTo, targetCategories, targetProductIds }: Scope, { id, category }: Pick<CatalogueItem, 'id' | 'category'>) =>
  appliesTo === 'ALL' || (appliesTo === 'CATEGORY' ? targetCategories.includes(category) : targetProductIds.includes(id));

/** The same as it was sent, without what its kind does not use. */
export function readScope(body: Record<string, unknown>): Scope | { error: string } {
  const texts = (value: unknown) => Array.isArray(value) ? [...new Set(value.map(String))] : [];
  const appliesTo: OfferScope = body.appliesTo === 'CATEGORY' || body.appliesTo === 'PRODUCT' ? body.appliesTo : 'ALL';
  const targetProductIds = appliesTo === 'PRODUCT' ? texts(body.targetProductIds) : [], targetCategories = appliesTo === 'CATEGORY' ? texts(body.targetCategories).filter(isProductCategory) : [];
  if (appliesTo === 'PRODUCT' && !targetProductIds.length) return { error: 'Elige al menos un repuesto.' };
  if (appliesTo === 'CATEGORY' && !targetCategories.length) return { error: 'Elige al menos una categoría.' };
  return { appliesTo, targetCategories, targetProductIds };
}

export interface OfferData extends Scope { name: string; description: string | null; discount: number; startTime: Date; endTime: Date | null; isActive: boolean; mode: DiscountMode; targetPrice: null }
type Read = { data: OfferData; prices: PanelOffer['products'] } | { error: string };

/** An offer as it was sent, or what is wrong with it. */
export function readOffer(body: Record<string, unknown>): Read {
  const name = String(body.name ?? '').trim(), discount = Number(body.discount), start = new Date(String(body.startTime)), end = body.endTime ? new Date(String(body.endTime)) : null;
  const mode: DiscountMode = body.mode === 'FIXED_PRICE' || body.mode === 'ANCHOR' ? body.mode : 'REAL', priced = mode === 'FIXED_PRICE';
  if (!name) return { error: 'Escribe el nombre de la oferta.' };
  // With a price of its own, the percentage comes out of the usual price: 0.
  if (!Number.isFinite(discount) || discount < (priced ? 0 : 1) || discount > 90) return { error: 'El descuento va de 1 a 90 %.' };
  if (Number.isNaN(start.getTime())) return { error: 'Revisa la fecha de inicio.' };
  if (end && Number.isNaN(end.getTime())) return { error: 'Revisa la fecha de fin.' };
  if (end && end <= start) return { error: 'La oferta tiene que terminar después de empezar.' };

  const prices = priced && Array.isArray(body.products) ? (body.products as PanelOffer['products']).map(({ productId, targetPrice }) => ({ productId: String(productId), targetPrice: Number(targetPrice) })) : [];
  const scope = readScope(priced ? { appliesTo: 'PRODUCT', targetProductIds: prices.map(({ productId }) => productId) } : body);
  if ('error' in scope) return scope;
  if (prices.some(({ targetPrice }) => !(targetPrice > 0))) return { error: 'Escribe el precio de cada repuesto.' };
  return { data: { name, description: String(body.description ?? '').trim() || null, discount, startTime: start, endTime: end, isActive: body.isActive !== false, mode, targetPrice: null, ...scope }, prices };
}
