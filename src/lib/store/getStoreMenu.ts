import { cache } from 'react';
import { PRODUCT_CATEGORIES } from '@/constants/productCategories';
import type { StoreMenu } from '@/hooks/useStoreMenu';
import { getCategoriesForSeo, getModelsForHome } from '@/lib/seo/queries';

/** The motorcycles and the types of part that the store has today. If the database does not answer, every type: a menu is never left empty. */
export const getStoreMenu = cache(async (): Promise<StoreMenu> => {
  try {
    const [found, models] = await Promise.all([getCategoriesForSeo(), getModelsForHome()]);
    const used = new Set(found.map(({ slug }) => slug));
    return {
      categories: PRODUCT_CATEGORIES.filter((category) => used.has(category)),
      models: models.map(({ slug, name, count }) => ({ slug, name, count })),
    };
  } catch (error) {
    console.error('[tienda] No se pudo leer qué motos y categorías tienen productos:', error);
    return { categories: PRODUCT_CATEGORIES, models: [] };
  }
});
