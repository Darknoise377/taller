/** What a search reads of a product. */
export interface SearchableProduct {
  name: string;
  brand?: string | null;
  sku?: string | null;
  category?: string | null;
  description?: string | null;
  tags?: string[] | null;
  colors?: string[] | null;
  /** The motorcycles it fits, and its measures. */
  sizes?: string[] | null;
}

/** The same, to ask the database for it. */
export const SEARCHED_FIELDS = { name: true, brand: true, sku: true, category: true, description: true, tags: true, colors: true, sizes: true } as const;

/** They say nothing about the part. */
const FILLER = new Set('a al con de del e el en la las lo los me mi modelo moto motocicleta motocicletas motos o para por que repuesto repuestos su un una y'.split(' '));

/** Words without accents or capitals. Letters and numbers go apart, so «NS200», «ns 200» and «200 NS» are the same motorcycle. */
const split = (text: string): string[] =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z]+|\d+/g) ?? [];

/** The same form for the singular, the plural and the gender: «traseras» and «trasero», «luces» and «luz». */
function base(word: string): string {
  const single = word.length > 3 ? word.replace(/ces$/, 'z').replace(/s$/, '') : word;
  return single.length > 3 ? single.replace(/e$/, '').replace(/a$/, 'o') : single;
}

function searchedWords(query: string): string[] {
  const typed = split(query);
  const useful = typed.filter(word => !FILLER.has(word));
  return [...new Set(useful.length ? useful : typed)];
}

/** The same for «kit de arrastre», «kit arrastre» and «kits arrastre»: what a search asks for, to count it once. */
export const searchKey = (query: string): string => searchedWords(query).map(base).sort().join(' ');

/**
 * Products that have every word of the search, in any order, the ones named like it first. The order received breaks the ties.
 * When no product has them all, `exact` is false and `items` are the ones named after the first word (the part they need) that have the most words.
 */
export function searchProducts<T extends SearchableProduct>(products: T[], query: string): { exact: boolean; items: T[] } {
  const words = searchedWords(query);
  if (!words.length) return { exact: false, items: [] };

  // 2: the whole word. 1: only its beginning, which is enough for the last word (still being typed) and for the long ones.
  const levels = (tokens: string[]) => {
    const whole = new Set(tokens.map(base));
    return words.map((word, index) => whole.has(base(word)) ? 2
      : (index === words.length - 1 || /^[a-z]{3}/.test(word)) && tokens.some(token => token.startsWith(word)) ? 1 : 0);
  };
  const rated = products.map(product => {
    const name = split(product.name);
    const inName = levels(name);
    const inRest = levels(split([product.brand, product.sku, product.category, product.description, ...(product.tags ?? []), ...(product.colors ?? []), ...(product.sizes ?? [])].join(' ')));
    const found = words.map((_, index) => Math.max(inName[index], inRest[index]));
    return { product, found, count: found.filter(Boolean).length, named: inName.filter(Boolean).length, about: inName[0] > 0, first: levels(name.slice(0, 1))[0] > 0 };
  });

  const complete = rated.filter(({ count }) => count === words.length);
  const whole = complete.filter(({ found }) => found.every(level => level === 2));
  const alike = rated.filter(({ about }) => about);
  const most = Math.max(...alike.map(({ count }) => count));
  const chosen = whole.length ? whole : complete.length ? complete : alike.filter(({ count }) => count === most);
  return {
    exact: complete.length > 0,
    items: chosen.sort((a, b) => b.named - a.named || Number(b.first) - Number(a.first)).map(({ product }) => product),
  };
}
