import { comboOffer } from '@/lib/catalog/combo';
import { shortName } from '@/lib/catalog/partName';
import { formatCurrency } from '@/utils/formatCurrency';
import type { CatalogueItem } from './catalogue';
import { profitWords } from './partForm';
import { dayName } from './period';

export interface ComboPiece { productId: string; quantity: number }
/** A piece with what it costs and how many there are today. */
export interface ComboPart extends ComboPiece { product: { name: string; price: number; stock: number; cost?: number | null; imageUrl?: string | null } }
export interface PanelCombo {
  id: string; slug: string; name: string; description: string; price: number; /** The cover. */ imageUrl: string | null; images: string[]; isActive: boolean; isFeatured: boolean; stock: number; expiresAt: string | null;
  items: ComboPart[]; surpriseGift: { giftName: string; hint: string | null } | null; sold: number;
  meliExport: boolean; meliTitle: string | null; meliListingType: string; meliListing: { meliItemId: string; status: string; meliPermalink: string | null } | null;
}

/** Whether buyers see it, with the same rule as the store. */
export function comboState({ isActive, expiresAt, price, stock, items }: PanelCombo, now: number): { shown: boolean; label: string; tone: 'good' | 'bad' | 'calm' } {
  const end = expiresAt ? Date.parse(expiresAt) : undefined;
  if (!isActive) return { shown: false, label: 'Apagado', tone: 'calm' };
  if (end !== undefined && end <= now) return { shown: false, label: `Terminó el ${dayName(end)}`, tone: 'calm' };
  if (stock <= 0) return { shown: false, label: 'Sin unidades', tone: 'bad' };
  if (comboOffer({ price, stock, items }).stock <= 0) return { shown: true, label: 'Agotado', tone: 'bad' };
  return { shown: true, label: end === undefined ? 'En la tienda' : `En la tienda hasta el ${dayName(end)}`, tone: 'good' };
}

export const priceApart = (items: ComboPart[]) => items.reduce((sum, { quantity, product }) => sum + quantity * product.price, 0);
/** How many can be put together with what there is. */
export const canBuild = (items: ComboPart[]) => items.length ? Math.max(0, Math.min(...items.map(({ quantity, product }) => Math.floor(product.stock / quantity)))) : 0;
/** Only when the cost of every piece is known. */
export const comboCost = (items: ComboPart[]) => items.length && items.every(({ product }) => product.cost) ? items.reduce((sum, { quantity, product }) => sum + quantity * (product.cost ?? 0), 0) : null;

/** What the buyer saves, as the store says it. */
export function comboWords({ price, items }: Pick<PanelCombo, 'price' | 'items'>): string | undefined {
  const apart = priceApart(items), saved = apart - price;
  return price > 0 && saved > 0 ? `Por separado cuesta ${formatCurrency(apart)}: se ahorran ${formatCurrency(saved)}, el ${Math.round(saved / apart * 100)}\u00a0%.` : undefined;
}

/** What keeps it from selling, or makes it lose money. */
export function comboNotes({ price, items }: Pick<PanelCombo, 'price' | 'items'>): string[] {
  const apart = priceApart(items), cost = comboCost(items), notes: string[] = [];
  if (price > 0 && items.length && price > apart) notes.push(`Cuesta ${formatCurrency(price - apart)} más que comprar sus piezas por separado.`);
  if (price > 0 && items.length && price === apart) notes.push('Cuesta lo mismo que sus piezas por separado.');
  if (cost && price > 0 && price < cost) notes.push(profitWords(price, cost)!);
  return [...notes, ...items.filter(({ quantity, product }) => product.stock < quantity).map(({ product }) => `Falta «${shortName(product.name, 60)}»: no se puede armar.`)];
}

/** The pieces of a combo with what the catalogue says of them today. */
export function withParts(items: ComboPiece[], parts: CatalogueItem[]): ComboPart[] {
  const known = new Map(parts.map((part) => [part.id, part]));
  return items.flatMap(({ productId, quantity }) => { const product = known.get(productId); return product ? [{ productId, quantity, product }] : []; });
}

export const LISTING_TYPES = [{ value: 'gold_special', label: 'Clásica' }, { value: 'gold_pro', label: 'Premium, con cuotas' }, { value: 'free', label: 'Gratuita' }];

export interface ComboData {
  name: string; description: string; price: number; stock: number; imageUrl: string; images: string[]; isActive: boolean; isFeatured: boolean; expiresAt: Date | null; meliExport: boolean; meliTitle: string | null; meliListingType: string;
}
type Read = { data: ComboData; items: ComboPiece[]; gift: { giftName: string; hint: string | null } | null } | { error: string };

const words = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const whole = (value: unknown, least: number): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= least;

/** A combo as it was sent, or what it lacks. */
export function readCombo(body: Record<string, unknown>): Read {
  const name = words(body.name), description = words(body.description), price = Math.round(Number(body.price)), gift = body.surpriseGift as { giftName?: unknown; hint?: unknown } | null | undefined;
  const images = [...new Set((Array.isArray(body.images) ? body.images : []).filter((url): url is string => typeof url === 'string' && !!url))];
  const pieces = new Map<string, number>();
  for (const { productId, quantity } of (Array.isArray(body.items) ? body.items : []) as ComboPiece[]) if (typeof productId === 'string' && whole(quantity, 1)) pieces.set(productId, (pieces.get(productId) ?? 0) + quantity);
  const end = body.expiresAt ? new Date(body.expiresAt as string) : null;

  if (!name) return { error: 'Escribe el nombre del combo.' };
  if (!images.length) return { error: 'Agrega al menos una foto.' };
  if (!pieces.size) return { error: 'Elige los repuestos que trae.' };
  if (!whole(price, 1)) return { error: 'Escribe el precio del combo.' };
  if (!whole(body.stock, 0)) return { error: 'Escribe cuántos combos vendes.' };
  if (end && Number.isNaN(end.getTime())) return { error: 'Revisa el último día.' };
  if (gift && !words(gift.giftName)) return { error: 'Escribe qué regalo lleva.' };
  if (!description) return { error: 'Escribe la descripción.' };
  return {
    data: {
      name, description, price, stock: body.stock, imageUrl: images[0], images, isActive: body.isActive !== false, isFeatured: body.isFeatured === true, expiresAt: end, meliExport: body.meliExport === true, meliTitle: words(body.meliTitle) || null,
      meliListingType: LISTING_TYPES.find(({ value }) => value === body.meliListingType)?.value ?? LISTING_TYPES[0].value,
    },
    items: [...pieces].map(([productId, quantity]) => ({ productId, quantity })), gift: gift ? { giftName: words(gift.giftName), hint: words(gift.hint) || null } : null,
  };
}

/** What the assistant is told to write about: only what the combo has, so it promises nothing else. */
export const comboPrompt = ({ items, gift }: { items: string[]; gift: boolean }) => `Escribe el nombre y la descripción de un combo de repuestos de moto para una tienda de Colombia.

El combo trae:
${items.map((item) => `- ${item}`).join('\n')}

Primera línea: el nombre, de 4 a 10 palabras, con lo que trae y la moto si aparece arriba. Sin adornos ni palabras como «oferta», «premium» o «increíble».
Después de una línea vacía, la descripción, de 50 a 80 palabras:
- Di qué trae, para qué sirve cada pieza y cuándo conviene cambiarlas juntas.
- Háblale al comprador de tú, claro y directo, sin emojis ni mayúsculas sostenidas.
- No inventes: ni motos compatibles, ni marcas, ni que sean originales, ni garantías, ni porcentajes, ni precios, ni que quedan pocos.
- ${gift ? 'Al final di que trae un regalo sorpresa, sin decir cuál.' : 'No menciones ningún regalo.'}

Responde solo con el nombre, la línea vacía y la descripción.`;
