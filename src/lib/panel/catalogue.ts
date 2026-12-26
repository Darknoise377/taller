import type { ProductCategory } from '@/constants/productCategories';
import { readableName } from '@/lib/catalog/partName';
import { searchProducts } from '@/lib/search/productSearch';

/** A part as the list of the panel shows it. */
export interface CatalogueItem {
  id: string;
  slug: string | null;
  name: string;
  brand: string | null;
  sku: string | null;
  category: ProductCategory;
  imageUrl: string | null;
  price: number;
  stock: number;
  tags: string[];
  sizes: string[];
  createdAt: string;
  /** From here on, only for who runs the shop. */
  cost?: number | null;
  /** Units that left in the last three months, in both channels and also inside a combo. */
  sold?: number;
  listing?: { status: string; link: string | null } | null;
}

/** Published once and not closed: paused or in review, it is still there. */
const listed = ({ listing }: CatalogueItem) => !!listing && listing.status !== 'CLOSED';

/** What each list gathers. The ones marked `owner` read what a seller does not see. */
export const ITEM_VIEWS = [
  { id: 'todos', label: 'Todos', empty: 'Aún no hay repuestos', owner: false, has: () => true },
  { id: 'agotados', label: 'Agotados', empty: 'Ningún repuesto está agotado', owner: false, has: ({ stock }: CatalogueItem) => stock <= 0 },
  { id: 'ultima', label: 'Última unidad', empty: 'Ningún repuesto está en su última unidad', owner: false, has: ({ stock }: CatalogueItem) => stock === 1 },
  { id: 'sin-costo', label: 'Sin costo', empty: 'Todos los repuestos tienen su costo', owner: true, has: ({ cost }: CatalogueItem) => !cost || cost <= 0 },
  { id: 'sin-marca', label: 'Sin marca', empty: 'Todos los repuestos tienen su marca', owner: false, has: ({ brand }: CatalogueItem) => !brand?.trim() },
  { id: 'sin-publicar', label: 'Fuera de Mercado Libre', empty: 'Todo lo que tiene unidades está en Mercado Libre', owner: true, has: (item: CatalogueItem) => item.stock > 0 && !listed(item) },
] as const;
export type ItemView = (typeof ITEM_VIEWS)[number]['id'];
export const countItems = (items: CatalogueItem[]) => Object.fromEntries(ITEM_VIEWS.map(({ id, has }) => [id, items.filter(has).length])) as Record<ItemView, number>;

const ORDERS = {
  nuevos: (a, b) => b.createdAt.localeCompare(a.createdAt),
  nombre: (a, b) => a.name.localeCompare(b.name, 'es'),
  vendidos: (a, b) => (b.sold ?? 0) - (a.sold ?? 0),
  'menos-unidades': (a, b) => a.stock - b.stock,
  'mayor-precio': (a, b) => b.price - a.price,
  'menor-precio': (a, b) => a.price - b.price,
} satisfies Record<string, (a: CatalogueItem, b: CatalogueItem) => number>;
export type ItemOrder = keyof typeof ORDERS;
export const ITEM_ORDERS: { value: ItemOrder; label: string; owner?: boolean }[] = [
  { value: 'nuevos', label: 'Más recientes' }, { value: 'vendidos', label: 'Más vendidos', owner: true }, { value: 'menos-unidades', label: 'Menos unidades' },
  { value: 'nombre', label: 'Por nombre' }, { value: 'mayor-precio', label: 'Mayor precio' }, { value: 'menor-precio', label: 'Menor precio' },
];

/** What the list shows. A search puts first what is named like it, unless another order was chosen. */
export function arrange(items: CatalogueItem[], { view, search, category, sort }: { view: (typeof ITEM_VIEWS)[number]; search: string; category: string; sort: ItemOrder }) {
  const inside = items.filter((item) => view.has(item) && (!category || item.category === category));
  const ordered = [...inside].sort(ORDERS[sort]);
  if (!search.trim()) return ordered;
  const { exact, items: found } = searchProducts(ordered, search);
  if (!exact) return [];
  return sort === 'nuevos' ? found : ordered.filter((item) => found.includes(item));
}

/** What the store answers after saving a part, as the list shows it. What only the list knows stays. */
export function asItem({ id, slug, name, brand, sku, category, imageUrl, price, stock, tags, sizes, createdAt, cost }: CatalogueItem, before?: CatalogueItem): CatalogueItem {
  return { id, slug, name, brand, sku, category, imageUrl, price, stock, tags, sizes, createdAt, cost, sold: before?.sold ?? 0, listing: before?.listing ?? null };
}

/** The names that other parts already use, the most used first, so each thing is always written the same. */
export function knownNames(names: (string | null)[]): string[] {
  const uses = new Map<string, { name: string; count: number }>();
  for (const name of names) {
    const text = name?.trim();
    if (!text) continue;
    const known = uses.get(text.toLowerCase());
    if (known) known.count++;
    else uses.set(text.toLowerCase(), { name: readableName(text), count: 1 });
  }
  return [...uses.values()].sort((a, b) => b.count - a.count).map(({ name }) => name);
}

/** What somebody wrote in the list about one part, before saving it. */
export interface RowEdit { price?: number | null; cost?: number | null; stock?: number | null; brand?: string }

/** Only what is different from what the store has. The units go with the ones that were on the screen. */
export function rowChanges({ price, cost, stock, brand }: CatalogueItem, edit: RowEdit) {
  const changes = {
    ...(edit.price !== undefined && edit.price !== price && { price: edit.price }),
    ...(edit.cost !== undefined && (edit.cost || null) !== (cost || null) && { cost: edit.cost || null }),
    ...(edit.stock !== undefined && edit.stock !== stock && { stock: edit.stock, expectedStock: stock }),
    ...(edit.brand !== undefined && edit.brand.trim() !== (brand ?? '').trim() && { brand: edit.brand.trim() || null }),
  };
  return Object.keys(changes).length ? changes : undefined;
}

export const rowProblem = ({ price, stock }: RowEdit) => price === null || price === 0 ? 'Falta el precio.' : stock === null ? 'Faltan las unidades.' : undefined;

/** Saves them a few at a time. One that fails does not stop the others: it is returned with what happened. */
export async function saveEach<T>(items: T[], save: (item: T) => Promise<unknown>, step: (done: number) => void, together = 3) {
  const waiting = [...items], failed: { item: T; message: string }[] = [];
  let done = 0;
  await Promise.all(Array.from({ length: together }, async () => {
    while (waiting.length) {
      const item = waiting.shift()!;
      try { await save(item); } catch (error) { failed.push({ item, message: (error as Error).message }); }
      step(++done);
    }
  }));
  return failed;
}

/** How a part is in Mercado Libre, in words. */
export function listingState(listing: CatalogueItem['listing']): { label: string; tone: 'good' | 'warn' | 'bad' | 'calm' } {
  switch (listing?.status) {
    case 'ACTIVE': return { label: 'Publicado', tone: 'good' };
    case 'PAUSED': return { label: 'Pausado', tone: 'calm' };
    case 'UNDER_REVIEW': return { label: 'En revisión', tone: 'warn' };
    case 'ERROR': return { label: 'Con un problema', tone: 'bad' };
    default: return { label: 'Sin publicar', tone: 'calm' };
  }
}
