import { formatCurrency } from '@/utils/formatCurrency';

/** What the form of a part holds while somebody writes it. */
export interface PartDraft {
  name: string;
  brand: string;
  category: string;
  description: string;
  sku: string;
  diagramNumber: string;
  price: number | null;
  cost: number | null;
  stock: number | null;
  /** The first one is the cover. */
  images: string[];
  videoUrl: string;
  /** The motorcycles it fits, and its measures. */
  sizes: string[];
  colors: string[];
  tags: string[];
  meliExport: boolean;
}

/** The same part as the store keeps it. */
export interface SavedPart {
  name: string;
  brand?: string | null;
  category: string;
  description?: string | null;
  sku?: string | null;
  diagramNumber?: string | null;
  price: number;
  cost?: number | null;
  stock: number;
  images?: readonly string[];
  imageUrl?: string | null;
  videoUrl?: string | null;
  sizes?: readonly string[];
  colors?: readonly string[];
  tags?: readonly string[];
  meliExport?: boolean;
}

export const NEW_PART: PartDraft = {
  name: '', brand: '', category: '', description: '', sku: '', diagramNumber: '', price: null, cost: null, stock: 1, images: [], videoUrl: '', sizes: [], colors: [], tags: [], meliExport: false,
};

export function draftOf(part: SavedPart): PartDraft {
  const { images = [], imageUrl } = part;
  return {
    name: part.name, brand: part.brand ?? '', category: part.category, description: part.description ?? '', sku: part.sku ?? '', diagramNumber: part.diagramNumber ?? '',
    price: part.price, cost: part.cost || null, stock: part.stock,
    images: images.length ? [...images] : imageUrl ? [imageUrl] : [], videoUrl: part.videoUrl ?? '',
    sizes: [...part.sizes ?? []], colors: [...part.colors ?? []], tags: [...part.tags ?? []], meliExport: Boolean(part.meliExport),
  };
}

/** Only what somebody touched. What was not touched is always what the store has now, like the units after a sale. */
export const editedFields = (draft: PartDraft, base: PartDraft): Partial<PartDraft> =>
  Object.fromEntries(Object.entries(draft).filter(([field, value]) => JSON.stringify(value) !== JSON.stringify(base[field as keyof PartDraft])));

/** As it travels to the store: without spare spaces, and what is empty as nothing. */
const written = ({ name, brand, sku, diagramNumber, videoUrl, description, cost, ...rest }: PartDraft) => {
  const line = (text: string) => text.replace(/\s+/g, ' ').trim();
  return { ...rest, name: line(name), description: description.trim(), brand: line(brand) || null, sku: line(sku) || null, diagramNumber: line(diagramNumber) || null, videoUrl: videoUrl.trim() || null, cost: cost || null, imageUrl: rest.images[0] ?? null };
};
export type PartPayload = Partial<ReturnType<typeof written>> & { expectedStock?: number };

/** A part that is not in the store yet. */
export const newPart = (draft: PartDraft): PartPayload => written(draft);

/** Only what was changed, so nobody writes over what somebody else saved meanwhile. The units go with the ones that were on the screen. */
export function changesOf(draft: PartDraft, saved: SavedPart): PartPayload {
  const before = written(draftOf(saved)), now = written(draft);
  const changed = Object.fromEntries(Object.entries(now).filter(([field, value]) => JSON.stringify(value) !== JSON.stringify(before[field as keyof typeof before]))) as PartPayload;
  return 'stock' in changed ? { ...changed, expectedStock: saved.stock } : changed;
}

/** What is missing, in the order of the form. */
export function problemsOf(draft: PartDraft, isNew: boolean): Partial<Record<keyof PartDraft, string>> {
  return {
    ...(isNew && !draft.images.length && { images: 'Agrega al menos una foto.' }),
    ...(!draft.name.trim() && { name: 'Escribe el nombre.' }),
    ...(!draft.price && { price: 'Escribe el precio.' }),
    ...(draft.stock === null && { stock: 'Escribe cuántas hay.' }),
    ...(!draft.category && { category: 'Elige la categoría.' }),
    ...(!draft.description.trim() && { description: 'Escribe la descripción.' }),
  };
}

export const writePesos = (value: number): string => String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, '.');

/** A dot separates thousands here, so only the cents after a comma are left out. */
export function readPesos(text: string): number | null {
  const digits = text.replace(/,\d{1,2}$/, '').replace(/\D/g, '').slice(0, 9);
  return digits ? Number(digits) : null;
}

/** What each unit leaves. The commission of Wompi is not known. */
export function profitWords(price: number | null, cost: number | null): string | undefined {
  if (!price || !cost) return undefined;
  if (price === cost) return 'Lo vendes a lo mismo que te cuesta.';
  if (price < cost) return `Pierdes ${formatCurrency(cost - price)} en cada unidad.`;
  return `Te quedan ${formatCurrency(price - cost)} por unidad, el ${Math.round((price - cost) / price * 100)}\u00a0% del precio.`;
}

/** `average`: what a shipping costs. `freeFrom`: the price from which the shop pays it. `always`: it pays them all. */
export interface ShippingRule { average: number; freeFrom: number; always: boolean }

/** The price that leaves a share of it as profit. It covers the shipping only when the shop pays for it. */
export function suggestedPrice(cost: number, share: number, { average, freeFrom, always }: ShippingRule) {
  const priceFor = (spent: number) => Math.ceil(spent / (1 - share / 100) / 100) * 100;
  const shipping = always || priceFor(cost) >= freeFrom ? average : 0;
  const price = priceFor(cost + shipping);
  return { price, shipping, profit: price - cost - shipping };
}
