import type { HomeSearchCatalogItem } from '@/lib/seo/searchSuggestions';
import { searchProducts } from '@/lib/search/productSearch';

const MAX_RESULTS = 8;

export interface Suggestions {
  popular: string[];
  find: (query: string) => { exact: boolean; items: HomeSearchCatalogItem[] };
}

let loading: Promise<Suggestions> | null = null;

/** The product list and the search library arrive when somebody is about to search, not with every visit to the home page. */
export function loadSuggestions(): Promise<Suggestions> {
  loading ??= Promise.all([
    import('fuse.js'),
    fetch('/api/search/catalog').then((res) => {
      if (!res.ok) throw new Error('No se pudo cargar la lista del buscador');
      return res.json() as Promise<HomeSearchCatalogItem[]>;
    }),
  ]).then(([{ default: Fuse }, products]) => {
    const fuse = new Fuse(products, {
      keys: [
        { name: 'name', weight: 0.5 },
        { name: 'category', weight: 0.2 },
        { name: 'brand', weight: 0.2 },
        { name: 'tags', weight: 0.1 },
      ],
      threshold: 0.35,
      minMatchCharLength: 2,
      ignoreDiacritics: true,
    });
    const terms = products.slice(0, 50).flatMap((p) => [p.brand?.toLowerCase(), p.category?.replace(/_/g, ' ')]);
    return {
      popular: Array.from(new Set(terms)).filter((term): term is string => Boolean(term)).slice(0, 8),
      // The same answer as the catalogue. Fuse helps when there is none, which is usually a typing mistake.
      find: (query: string) => {
        const { exact, items } = searchProducts(products, query);
        return items.length
          ? { exact, items: items.slice(0, MAX_RESULTS) }
          : { exact: false, items: fuse.search(query, { limit: MAX_RESULTS }).map((result) => result.item) };
      },
    };
  }).catch((error) => {
    loading = null; // the next attempt starts again
    throw error;
  });
  return loading;
}
