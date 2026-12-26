import type { CatalogueItem } from '@/lib/panel/catalogue';
import { download } from '../ui/download';

export async function saveCatalogue(items: CatalogueItem[], owner: boolean) {
  const { catalogueWorkbook } = await import('@/lib/panel/catalogueFile');
  download(`repuestos-${new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10)}.xlsx`, await (await catalogueWorkbook(items, owner)).xlsx.writeBuffer());
}
