import { cache } from 'react';
import { prisma } from '@/lib/prisma';
import { PRODUCT_CATEGORIES, type ProductCategory } from '@/constants/productCategories';

/** The categories that have products, in the store's order. If the database does not answer, all: a menu is never left empty. */
export const getStoreCategories = cache(async (): Promise<readonly ProductCategory[]> => {
  try {
    const rows = await prisma.product.findMany({ distinct: ['category'], select: { category: true } });
    const used = new Set<string | null>(rows.map(({ category }) => category));
    return PRODUCT_CATEGORIES.filter((category) => used.has(category));
  } catch (error) {
    console.error('[tienda] No se pudo leer qué categorías tienen productos:', error);
    return PRODUCT_CATEGORIES;
  }
});
