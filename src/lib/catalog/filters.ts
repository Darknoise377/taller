import { getProductCategoryLabel, isProductCategory } from '@/constants/productCategories';

const KNOWN = ['q', 'model', 'category', 'inStock', 'minPrice', 'maxPrice', 'sort'];
export const ORDERS = { newest: 'Más recientes', 'price-asc': 'Precio: de menor a mayor', 'price-desc': 'Precio: de mayor a menor' };

/** The filters of an address of the catalogue, always in the same order. An advertisement adds its own marks, which are not filters. */
export function readFilters(address: URLSearchParams): string {
  const filters = new URLSearchParams();
  for (const name of KNOWN) {
    const value = (address.get(name) ?? (name === 'q' ? address.get('search') : null))?.trim();
    if (value && (name !== 'sort' || value in ORDERS)) filters.set(name, value);
  }
  return filters.toString();
}

/** What the visitor is looking at, in the words of the store. */
export function catalogTitle(filters: string, page?: string): string {
  const read = new URLSearchParams(filters);
  const words = read.get('q');
  const model = read.get('model');
  const category = page ?? read.get('category') ?? '';
  const label = isProductCategory(category) ? getProductCategoryLabel(category) : null;
  if (words && !model && !label) return `Resultados para «${words}»`;
  const what = words ? `«${words}»` : label ?? 'Repuestos';
  if (model) return `${what} para ${model}`;
  return words ? `${what} en ${label}` : `${what} para moto`;
}
