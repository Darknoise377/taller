import { getProductCategoryLabel } from '@/constants/productCategories';
import { listingState, type CatalogueItem } from './catalogue';
import { addSheet, MONEY, newBook, type Column } from './sheet';

const PARTS: Column<CatalogueItem>[] = [
  { name: 'Repuesto', width: 58, value: ({ name }) => name },
  { name: 'Marca', width: 14, value: ({ brand }) => brand },
  { name: 'Referencia', width: 18, value: ({ sku }) => sku },
  { name: 'Categoría', width: 20, value: ({ category }) => getProductCategoryLabel(category) },
  { name: 'Precio', width: 13, format: MONEY, value: ({ price }) => price },
  { name: 'Unidades', width: 10, value: ({ stock }) => stock },
];
/** What a seller does not see. */
const OWNER: Column<CatalogueItem>[] = [
  { name: 'Costo', width: 13, format: MONEY, value: ({ cost }) => cost || null },
  { name: 'Ganancia por unidad', width: 19, format: MONEY, value: ({ price, cost }) => cost ? price - cost : null },
];
const WORTH: Column<CatalogueItem> = { name: 'Vale al precio', width: 16, format: MONEY, value: ({ price, stock }) => price * stock };
const CHANNEL: Column<CatalogueItem>[] = [
  { name: 'Vendidas en 90 días', width: 19, value: ({ sold }) => sold ?? 0 },
  { name: 'Mercado Libre', width: 17, value: ({ listing }) => listingState(listing).label },
];

/** The parts as the list shows them, one in each row. */
export async function catalogueWorkbook(items: CatalogueItem[], owner: boolean) {
  const book = await newBook();
  addSheet(book, 'Repuestos', owner ? [...PARTS, ...OWNER, WORTH, ...CHANNEL] : [...PARTS, WORTH], items);
  return book;
}
