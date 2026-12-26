import 'next/dist/server/node-environment-baseline'; // Next prepares its own request storage here, before anything else.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { workAsyncStorage } from 'next/dist/server/app-render/work-async-storage.external';
import { NextRequest } from 'next/server';
import { COOKIE_NAME } from '../src/config/admin';
import { signAdminToken } from '../src/lib/auth/jwt';
import { arrange, countItems, ITEM_VIEWS, listingState, type CatalogueItem } from '../src/lib/panel/catalogue';
import { periodOf } from '../src/lib/panel/period';
import type { AdminRole } from '../src/types/auth';

type Row = Record<string, unknown>;
const item = (id: string, more: Partial<CatalogueItem> = {}): CatalogueItem => ({
  id, slug: id, name: `Repuesto ${id}`, brand: 'Bajaj', sku: null, category: 'motor', imageUrl: null, price: 30_000, stock: 5, tags: [], sizes: [], createdAt: '2026-06-01T12:00:00Z', cost: 12_000, sold: 0,
  listing: { status: 'ACTIVE', link: null }, ...more,
});
const names = (items: CatalogueItem[]) => items.map(({ id }) => id);

test('cada vista reúne los repuestos que necesitan lo mismo', () => {
  const items = [item('bien'), item('agotado', { stock: 0 }), item('ultimo', { stock: 1 }), item('sin-costo', { cost: null }), item('costo-cero', { cost: 0 }), item('sin-marca', { brand: ' ' }), item('sin-publicar', { listing: null }), item('cerrado', { listing: { status: 'CLOSED', link: null } })];
  const of = (view: string) => names(arrange(items, { view: ITEM_VIEWS.find(({ id }) => id === view)!, search: '', category: '', sort: 'nuevos' }));
  assert.deepEqual(of('agotados'), ['agotado']);
  assert.deepEqual(of('ultima'), ['ultimo']);
  assert.deepEqual(of('sin-costo'), ['sin-costo', 'costo-cero']);
  assert.deepEqual(of('sin-marca'), ['sin-marca']);
  assert.deepEqual(of('sin-publicar'), ['sin-publicar', 'cerrado']);
  assert.deepEqual([countItems(items).todos, countItems(items).agotados], [8, 1]);
});

test('se busca y se ordena como en la tienda', () => {
  const items = [item('a', { name: 'PASTILLA DE FRENO DOMINAR 400', price: 40_000, sold: 1 }), item('b', { name: 'Filtro de aceite', sku: 'JF-511', price: 9_000, stock: 2, sold: 7 }), item('c', { name: 'Disco de freno', sizes: ['Pulsar NS 200'], category: 'frenos', price: 90_000, stock: 0 })];
  const by = (more: Partial<Parameters<typeof arrange>[1]>) => names(arrange(items, { view: ITEM_VIEWS[0], search: '', category: '', sort: 'nuevos', ...more }));
  assert.deepEqual(by({ search: 'pastillas dominar' }), ['a']);
  assert.deepEqual(by({ search: 'jf511' }), ['b']);
  assert.deepEqual(by({ search: 'freno ns200' }), ['c']);
  assert.deepEqual(by({ search: 'tornillo' }), []);
  assert.deepEqual(by({ category: 'frenos' }), ['c']);
  assert.deepEqual([by({ sort: 'vendidos' })[0], by({ sort: 'menos-unidades' })[0], by({ sort: 'mayor-precio' })[0], by({ sort: 'nombre' })[0]], ['b', 'c', 'c', 'c']);
});

test('el estado en Mercado Libre se lee sin códigos', () => {
  assert.deepEqual(['ACTIVE', 'PAUSED', 'UNDER_REVIEW', 'ERROR', 'CLOSED'].map((status) => listingState({ status, link: null }).label), ['Publicado', 'Pausado', 'En revisión', 'Con un problema', 'Sin publicar']);
  assert.equal(listingState(null).label, 'Sin publicar');
});

// ── What is read and saved ──

let saved: Row[], outside: string[], later: (() => unknown)[], part: Row, soldSince: Date | undefined;
function start(t: TestContext) {
  for (const level of ['log', 'info', 'warn', 'error'] as const) t.mock.method(console, level, () => {});
  t.mock.method(globalThis, 'fetch', async (url: string) => { outside.push(String(url)); return Response.json({}); });
  saved = []; outside = []; later = [];
  part = { id: 'p1', slug: 'filtro', name: 'Filtro', description: 'Para moto', price: 25_000, currency: 'COP', cost: null, imageUrl: null, images: [], videoUrl: null, brand: null, sku: null, tags: [], diagramNumber: null, category: 'motor', sizes: [], colors: [], stock: 3, createdAt: new Date(0), meliExport: true, meliListing: { status: 'ACTIVE', meliPermalink: 'https://articulo.test/1' } };
  const product = {
    findMany: async ({ select }: { select: Row }) => [Object.fromEntries(Object.keys(select).map((field) => [field, part[field]]))],
    findUnique: async () => ({ ...part }),
    update: async ({ where, data }: { where: Row; data: Row }) => {
      if (where.stock !== undefined && where.stock !== part.stock) throw Object.assign(new Error('No record was found'), { code: 'P2025' });
      saved.push(data); return Object.assign(part, data);
    },
  };
  const nothing = new Proxy({}, { get: (_, method) => async () => (String(method) === 'findMany' ? [] : null) });
  const order = { findMany: async ({ where }: { where: { createdAt: { gte: Date } } }) => { soldSince = where.createdAt.gte; return []; } };
  Object.assign(globalThis, { prisma: new Proxy({ product, order } as Row, { get: (target, name) => target[String(name)] ?? nothing }) });
}
/** As inside Next, which keeps for later what is given to `after`. */
const inside = <T,>(work: () => Promise<T>) => workAsyncStorage.run({ route: '/api/prueba', incrementalCache: {}, afterContext: { after: (task: () => unknown) => later.push(task) } } as never, work);
const save = (body: Row) => inside(async () => {
  const { PUT } = await import('../src/app/api/products/[id]/route');
  return PUT(new Request('https://tienda.test/api/products/p1', { method: 'PUT', body: JSON.stringify(body) }), { params: Promise.resolve({ id: 'p1' }) });
});
const as = async (role: AdminRole, path: string) => new NextRequest(`https://tienda.test${path}`, { headers: { cookie: `${COOKIE_NAME}=${await signAdminToken({ email: 'qa@tienda.test', userId: 'qa', role })}` } });

test('la lista del panel no carga descripciones, y un vendedor no ve costos ni Mercado Libre', async (t) => {
  start(t);
  part.cost = 12_000;
  const { GET } = await import('../src/app/api/admin/products/route');
  const read = async (role: AdminRole) => (await (await GET(await as(role, '/api/admin/products'))).json() as CatalogueItem[])[0];
  const owner = await read('ADMIN'), seller = await read('VENDEDOR');
  assert.deepEqual([owner.cost, owner.sold, owner.listing], [12_000, 0, { status: 'ACTIVE', link: 'https://articulo.test/1' }]);
  assert.equal(soldSince?.getTime(), periodOf(90, Date.now()).start, 'los mismos 90 días que cuenta Estadísticas');
  for (const field of ['cost', 'sold', 'listing']) assert.ok(!(field in seller), field);
  assert.ok(!('description' in owner) && !('images' in owner));
});

test('el repuesto completo, con su costo, solo lo abre un administrador', async (t) => {
  start(t);
  const { GET } = await import('../src/app/api/admin/products/[id]/route');
  const open = async (role: AdminRole) => GET(await as(role, '/api/admin/products/p1'), { params: Promise.resolve({ id: 'p1' }) });
  assert.equal((await open('VENDEDOR')).status, 403);
  assert.equal((await (await open('ADMIN')).json()).description, 'Para moto');
});

test('anotar un costo no toca la tienda ni Mercado Libre', async (t) => {
  start(t);
  assert.equal((await save({ cost: 12_500 })).status, 200);
  assert.deepEqual([part.cost, later.length, outside.length], [12_500, 0, 0]);
  // Above the price, the cost decides what is charged in Mercado Libre.
  await save({ cost: 30_000 });
  assert.equal(later.length, 1);
});

test('una venta mientras alguien edita no se borra al guardar las unidades', async (t) => {
  start(t);
  part.stock = 2;
  const response = await save({ stock: 10, expectedStock: 3 });
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /ahora hay 2 unidades/i);
  assert.equal(part.stock, 2);
  assert.equal((await save({ stock: 10, expectedStock: 2 })).status, 200);
  assert.equal(part.stock, 10);
});
