import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AssistantSearch } from '../src/lib/search/findProducts';

/** A small shelf that answers like the real database, the newest first. */
const shelf = [
  { id: 'candado', name: 'CANDADO DE DISCO CON ALARMA', price: 90_000, stock: 9, category: 'accesorios' },
  { id: 'gato', name: 'GATO LATERAL BAJAJ DISCOVER 125 ST', sku: 'JZ113204', price: 40_000, stock: 30, category: 'accesorios' },
  { id: 'trasero', name: 'DISCO FRENO TRASERO PULSAR 180', price: 80_000, stock: 2, category: 'frenos' },
  { id: 'delantero', name: 'DISCO FRENO DELANTERO PULSAR 200 NS', price: 120_000, stock: 0, category: 'frenos' },
  { id: 'bomba', name: 'BOMBA DE LUBRICACIÓN BOXER CT 100', price: 60_000, stock: 4, category: 'motor' },
].map((product, index) => ({ slug: product.id, brand: 'Bajaj', sku: null, description: 'Repuesto para tu moto.', tags: [], colors: [], sizes: [], currency: 'COP', createdAt: new Date(2026, 0, 9 - index), ...product }));
type Row = (typeof shelf)[number];
type Query = { where?: Record<string, unknown>; orderBy?: unknown; skip?: number; take?: number };

const allowed = ({ id, stock, category }: Row, where: Query['where'] = {}) => {
  const { id: ids, stock: units, category: only } = where as { id?: { in: string[] }; stock?: { gt: number }; category?: string };
  return (!ids || ids.in.includes(id)) && (!units || stock > units.gt) && (!only || category === only);
};
const offer = { id: 'oferta', discount: 25, mode: 'REAL', targetPrice: null, appliesTo: 'PRODUCT', targetCategories: [], targetProductIds: ['trasero'], products: [] };

Object.assign(globalThis, { prisma: {
  flashSale: { findMany: async () => [offer] },
  product: {
    count: async ({ where }: Query) => shelf.filter(row => allowed(row, where)).length,
    findMany: async ({ where, orderBy, skip = 0, take }: Query) => {
      const [[field, way]] = Object.entries([orderBy ?? { id: 'asc' }].flat()[0] as Record<'id' | 'price' | 'createdAt', string>) as ['id' | 'price' | 'createdAt', string][];
      const rows = shelf.filter(row => allowed(row, where)).sort((a, b) => (a[field] < b[field] ? -1 : 1) * (way === 'desc' ? -1 : 1));
      return rows.slice(skip, take === undefined ? undefined : skip + take).map(row => ({ ...row }));
    },
  },
} });

const catalogue = async (query: string) => {
  const { GET } = await import('../src/app/api/products/route');
  const { items, total, exact } = await (await GET(new Request(`https://tienda.test/api/products?${query}`))).json() as { items: Row[]; total: number; exact?: boolean };
  return { ids: items.map(item => item.id), total, exact };
};

test('el catálogo enseña primero lo que mejor responde a la búsqueda, también al pasar de página', async () => {
  assert.deepEqual(await catalogue('q=disco'), { ids: ['trasero', 'delantero', 'candado'], total: 3, exact: true });
  assert.deepEqual(await catalogue('q=disco&limit=2&page=2'), { ids: ['candado'], total: 3, exact: true });
  assert.deepEqual((await catalogue('q=lubricacion')).ids, ['bomba']);
  assert.deepEqual(await catalogue('q=llanta'), { ids: [], total: 0, exact: false });
});

test('la búsqueda se combina con el orden, el modelo y los filtros', async () => {
  assert.deepEqual((await catalogue('q=disco&sort=price-desc')).ids, ['delantero', 'candado', 'trasero']);
  assert.deepEqual((await catalogue('q=disco&model=ns200')).ids, ['delantero']);
  assert.deepEqual((await catalogue('q=disco&inStock=1')).ids, ['trasero', 'candado']);
  assert.deepEqual((await catalogue('q=disco&category=accesorios')).ids, ['candado']);
  // The price is the one with the offer: 80.000 less 25 %.
  assert.deepEqual(await catalogue('q=disco&maxPrice=100000'), { ids: ['trasero', 'candado'], total: 2, exact: true });
  assert.deepEqual((await catalogue('maxPrice=60000&sort=price-asc')).ids, ['gato', 'bomba', 'trasero']);
});

test('el catálogo avisa cuando solo hay parecidos, y sin búsqueda no dice nada', async () => {
  assert.deepEqual(await catalogue('q=disco+trasero+yamaha'), { ids: ['trasero'], total: 1, exact: false });
  assert.equal((await catalogue('sort=newest')).exact, undefined);
});

test('las sugerencias de la portada responden como el catálogo y ayudan con los errores al escribir', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json(shelf.map(({ id, name, sku, category, brand, tags }) => ({ id, name, sku, category, brand, tags }))));
  const { loadSuggestions } = await import('../src/lib/search/suggestions');
  const { find, popular } = await loadSuggestions();
  for (const query of ['disco', 'lubricacion', 'pulsar freno', 'jz1132', 'disco trasero yamaha', 'llantas']) {
    const { ids, exact } = await catalogue('q=' + query);
    assert.deepEqual([find(query).items.map(item => item.id), find(query).exact], [ids, exact], query);
  }
  const typo = find('lubircación');
  assert.deepEqual([typo.exact, typo.items.map(item => item.id)], [false, ['bomba']]);
  // Each shortcut under the search box leads to products.
  assert.ok(popular.length > 0);
  for (const term of popular) assert.ok((await catalogue('q=' + term)).total > 0, term);
});

test('los asistentes ofrecen lo que responde a la pregunta y hay en existencia, con el precio de hoy', async () => {
  const { searchProductsTool } = await import('../src/lib/whatsapp/processMessage');
  const ask = async (query: string, category?: string) =>
    await searchProductsTool.execute!({ query, category, maxResults: 3 }, { toolCallId: 'x', messages: [] }) as AssistantSearch;
  const answer = await ask('discos de freno');
  assert.deepEqual([answer.found, answer.message, answer.products.map(product => product.id)], [true, undefined, ['trasero']]);
  assert.match(answer.products[0].price, /60\.000/);
  assert.match(answer.products[0].url, /^https?:\/\/.+\/products\/trasero$/);

  const close = await ask('disco freno yamaha fz');
  assert.deepEqual(close.products.map(product => product.id), ['trasero']);
  assert.match(close.message!, /parecido/, 'el asistente sabe que no es exactamente lo que pidieron');
  assert.deepEqual([(await ask('llantas')).found, (await ask('disco', 'accesorios')).products.map(product => product.id)], [false, ['candado']]);
});
