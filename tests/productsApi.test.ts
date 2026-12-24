import { test } from 'node:test';
import assert from 'node:assert/strict';

const row = {
  id: 'p1', slug: 'filtro-aceite', name: 'Filtro de aceite', description: 'Para moto', price: 25_000, currency: 'COP', imageUrl: null, images: [], videoUrl: null,
  brand: 'Bajaj', sku: 'AR-1', tags: [], diagramNumber: null, category: 'motor', sizes: [], colors: [], stock: 3, createdAt: new Date(0), updatedAt: new Date(0),
  cost: 11_000, meliExport: true, meliListingType: 'gold_special', ownerId: 'u1',
  meliListing: { meliItemId: 'MCO1', status: 'active', meliPrice: 31_000, lastSyncAt: null, meliCost: 9_000 },
};

/** Answers like the real database: only the columns the query asks for. */
const database = {
  product: {
    findMany: async ({ select }: { select?: Record<string, unknown> }) =>
      [Object.fromEntries(Object.entries(row).filter(([field]) => !select || select[field]))],
    count: async () => 1,
  },
};

test('la lista pública de productos no enseña costos ni datos de Mercado Libre', async () => {
  Object.assign(globalThis, { prisma: database });
  const { GET } = await import('../src/app/api/products/route');
  for (const query of ['', '?all=true&limit=500', '?category=motor']) {
    const { items } = await (await GET(new Request(`https://tienda.test/api/products${query}`))).json() as { items: Record<string, unknown>[] };
    assert.equal(items.length, 1);
    assert.deepEqual(Object.keys(items[0]).filter(field => /cost|meli|owner/i.test(field)), []);
    // What the catalogue and the panels do read from here.
    for (const field of ['id', 'slug', 'name', 'price', 'currency', 'images', 'stock', 'category', 'sizes', 'colors']) assert.ok(field in items[0], field);
  }
});

test('al editar un producto se guarda el costo que escribió el administrador', async (t) => {
  t.mock.method(console, 'error', () => {});
  const saved: Record<string, unknown>[] = [];
  Object.assign(database.product, {
    findUnique: async () => row,
    update: async ({ data }: { data: Record<string, unknown> }) => { saved.push(data); return { ...row, ...data }; },
  });
  const { PUT } = await import('../src/app/api/products/[id]/route');
  const edit = (body: object) => PUT(
    new Request('https://tienda.test/api/products/p1', { method: 'PUT', body: JSON.stringify(body) }),
    { params: Promise.resolve({ id: 'p1' }) },
  );
  await edit({ cost: 12_500 });
  assert.equal(saved[0].cost, 12_500);
  // Without a cost, or with one that makes no sense, the saved one stays.
  await edit({ price: 26_000 });
  await edit({ cost: -1 });
  for (const data of saved.slice(1)) assert.equal(data.cost, undefined);
});
