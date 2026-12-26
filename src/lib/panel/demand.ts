import { searchKey, searchProducts, type SearchableProduct } from '@/lib/search/productSearch';

const TYPING = 90_000;
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** The store writes down a search at each pause. What one person goes on typing is one search: the last one. */
export function searchesMade(rows: { query: string; createdAt: Date }[]): { query: string; time: number }[] {
  const made: { query: string; time: number }[] = [];
  for (const { query, createdAt } of [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    if (plain(query).length < 3) continue;
    const time = createdAt.getTime(), before = made[made.length - 1];
    if (before && time - before.time <= TYPING && plain(before.query).slice(0, 3) === plain(query).slice(0, 3)) made.pop();
    made.push({ query, time });
  }
  return made;
}

/** `id` and `name` are the part that answers it best. For what the store does not have, the most similar one. */
export interface Asked { query: string; times: number; last: number; id?: string; name?: string }

/** Every search answered again with the catalogue and the search engine of today, so an old failure that was fixed stops counting. */
export function searchDemand<T extends SearchableProduct & { id: string; stock: number }>(made: { query: string; time: number }[], parts: T[]) {
  const groups = new Map<string, Asked>();
  for (const { query, time } of made) {
    const key = searchKey(query), group = groups.get(key);
    groups.set(key, { query, times: (group?.times ?? 0) + 1, last: time });
  }
  const missing: Asked[] = [], soldOut: Asked[] = [], found: Asked[] = [];
  for (const group of [...groups.values()].sort((a, b) => b.times - a.times || b.last - a.last)) {
    const { exact, items } = searchProducts(parts, group.query);
    const best = items.find(({ stock }) => stock > 0) ?? items[0];
    (!exact ? missing : best.stock > 0 ? found : soldOut).push({ ...group, ...(best && { id: best.id, name: best.name }) });
  }
  return { total: made.length, missing, soldOut, found };
}

/** Times that the page of each part was opened. */
export function partViews(rows: { path: string; count: number }[]): Map<string, number> {
  const views = new Map<string, number>();
  for (const { path, count } of rows) {
    const id = path.match(/^\/products\/([^/]+)$/)?.[1];
    if (id) views.set(id, (views.get(id) ?? 0) + count);
  }
  return views;
}
