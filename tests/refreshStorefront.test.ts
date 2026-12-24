import 'next/dist/server/node-environment-baseline'; // Next prepares its own request storage here, before anything else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { workAsyncStorage } from 'next/dist/server/app-render/work-async-storage.external';
import { refreshStorefront, storefrontPaths } from '../src/lib/store/refreshStorefront';
import { enqueueStock } from '../src/lib/meli/inventory';
import { releaseOrderStock } from '../src/lib/orders/restoreStock';

/** Saved pages that a request asks Next to renew before it answers. Next leaves work given to after() for later. */
async function renewedBy(request: () => unknown) {
  const store: { route: string; incrementalCache: object; pendingRevalidatedTags?: string[] } = { route: '/api/prueba', incrementalCache: {} };
  await workAsyncStorage.run(store as never, async () => { await request(); });
  return (store.pendingRevalidatedTags ?? []).map(tag => tag.replace('_N_T_', ''));
}

test('un cambio de precio o de stock renueva las páginas que lo muestran', () => {
  const paths = storefrontPaths(['filtro-aceite', null, 'filtro-aceite']).map(([path]) => path);
  assert.deepEqual(paths, [
    '/', '/products', '/products/category/[category]', '/repuestos/[modelo]', '/combos', '/combos/[slug]', '/api/search/catalog', '/products/filtro-aceite',
  ]);
});

test('cada página de la lista existe en la tienda', () => {
  for (const [path, type] of storefrontPaths(['x'])) {
    const folder = path === '/products/x' ? '/products/[id]' : path;
    assert.ok(['page.tsx', 'route.ts'].some(file => existsSync(`src/app${folder}/${file}`)), path);
    // Next only accepts a pattern when it is told that it is one.
    assert.equal(type, path.includes('[') ? 'page' : undefined);
  }
});

test('la tienda se renueva sin esperar la sincronización con Mercado Libre', async () => {
  // Work left for after the response only counts when all of it ends, and there the calls to MeLi take seconds.
  assert.deepEqual(await renewedBy(() => refreshStorefront(['filtro-aceite'])), storefrontPaths(['filtro-aceite']).map(([path, type]) => type ? path + '/page' : path));
});

test('una venta renueva la página del producto que cambió', async () => {
  const none = { findMany: async () => [] };
  const database = { comboItem: none, meliListing: none, job: {},
    product: { findMany: async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map(id => ({ slug: 'pagina-' + id })) } };
  const renewed = await renewedBy(() => enqueueStock(database as never, ['p1', 'p2']));
  assert.deepEqual(renewed.filter(path => path.startsWith('/products/pagina')), ['/products/pagina-p1', '/products/pagina-p2']);
});

test('fuera de la tienda (pruebas y procesos sueltos) no interrumpe el cambio', () => {
  assert.doesNotThrow(() => refreshStorefront(['filtro-aceite']));
});

test('un pedido cancelado devuelve el repuesto y avisa a Mercado Libre', async () => {
  const jobs: unknown[] = [];
  const stock: Record<string, number> = { p1: 2 };
  const database = {
    order: {
      findUnique: async () => ({ stockRestoredAt: null, products: [{ productId: 'p1', quantity: 3 }], orderCombos: [] }),
      update: async () => ({}),
    },
    product: { findMany: async () => [{ slug: 'filtro-aceite' }], update: async ({ where, data }: { where: { id: string }; data: { stock: { increment: number } } }) => { stock[where.id] += data.stock.increment; } },
    comboItem: { findMany: async () => [{ comboId: 'c1' }] },
    meliListing: { findMany: async () => [{ productId: 'p1', comboId: null }, { productId: null, comboId: 'c1' }] },
    job: { createMany: async ({ data }: { data: unknown[] }) => { jobs.push(...data); } },
  };
  assert.equal(await releaseOrderStock(7, database as never), true);
  assert.equal(stock.p1, 5);
  assert.deepEqual(jobs, [
    { type: 'MELI_STOCK', payload: { productId: 'p1', comboId: null } },
    { type: 'MELI_STOCK', payload: { productId: null, comboId: 'c1' } },
  ]);
});
