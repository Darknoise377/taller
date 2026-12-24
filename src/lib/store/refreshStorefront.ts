import { revalidatePath } from 'next/cache';

/** Saved pages that show the price or the stock of a product. */
export function storefrontPaths(slugs: (string | null | undefined)[] = []): [path: string, type?: 'page'][] {
  const products = Array.from(new Set(slugs.filter(Boolean)), (slug): [string] => [`/products/${slug}`]);
  return [['/'], ['/products'], ['/products/category/[category]', 'page'], ['/repuestos/[modelo]', 'page'], ['/combos'], ['/combos/[slug]', 'page'], ['/api/search/catalog'], ...products];
}

/**
 * Drops the saved pages, so the next visitor reads the new price or stock instead of an old copy.
 * Next does it when the route finishes, so it can be called before the change is committed. Do not move it to after():
 * there it would wait for everything else left for later, such as the calls to Mercado Libre.
 */
export function refreshStorefront(slugs: (string | null | undefined)[] = []) {
  try {
    for (const [path, type] of storefrontPaths(slugs)) revalidatePath(path, type);
  } catch {
    // Tests and loose scripts run outside Next, where there are no saved pages.
  }
}
