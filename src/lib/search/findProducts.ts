import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { isProductCategory } from '@/constants/productCategories';
import { searchProducts } from '@/lib/search/productSearch';
import { applyFlashSalesToProducts } from '@/lib/store/productPrices';
import { formatCurrency } from '@/utils/formatCurrency';

/** Ids of the products that answer a search, the best first, among the ones that `where` allows. */
export async function findProductIds(query: string, where: Prisma.ProductWhereInput = {}): Promise<{ exact: boolean; ids: string[] }> {
  const products = await prisma.product.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, brand: true, sku: true, category: true, description: true, tags: true, colors: true },
  });
  const { exact, items } = searchProducts(products, query);
  return { exact, ids: items.map(({ id }) => id) };
}

export interface AssistantSearch {
  found: boolean;
  message?: string;
  total?: number;
  products: { id: string; name: string; price: string; category: string; stock: number; sku: string | null; url: string }[];
}

/** What the assistants of the store, WhatsApp and Messenger know of the products in stock: the same answer as the catalogue, with today's price. */
export async function searchForAssistant({ query, category, maxResults = 3 }: { query: string; category?: string; maxResults?: number }, site = ''): Promise<AssistantSearch> {
  try {
    const { exact, ids } = await findProductIds(query, { stock: { gt: 0 }, ...(category && isProductCategory(category) && { category }) });
    const chosen = ids.slice(0, maxResults);
    if (!chosen.length) return { found: false, message: 'No se encontraron productos con ese criterio.', products: [] };

    const products = await prisma.product.findMany({
      where: { id: { in: chosen } },
      select: { id: true, name: true, price: true, currency: true, category: true, stock: true, sku: true, slug: true },
    });
    const prices = await applyFlashSalesToProducts(products);
    return {
      found: true,
      ...(!exact && { message: 'Ninguno coincide con todo lo que pidió. Son los más parecidos: dilo y confirma la pieza y la moto antes de ofrecerlos.' }),
      total: products.length,
      products: products.sort((a, b) => chosen.indexOf(a.id) - chosen.indexOf(b.id)).map(product => ({
        id: product.id,
        name: product.name,
        price: formatCurrency(prices.get(product.id)!.price, product.currency as 'COP'),
        category: product.category,
        stock: product.stock,
        sku: product.sku,
        url: `${site}/products/${product.slug ?? product.id}`,
      })),
    };
  } catch (error) {
    console.error('[search] assistant:', error);
    return { found: false, message: 'Error al consultar el catálogo.', products: [] };
  }
}
