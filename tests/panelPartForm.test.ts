import 'next/dist/server/node-environment-baseline'; // Next prepares its own request storage here, before anything else.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { workAsyncStorage } from 'next/dist/server/app-render/work-async-storage.external';
import { changesOf, draftOf, NEW_PART, problemsOf, profitWords, readPesos, suggestedPrice, writePesos, type PartDraft } from '../src/lib/panel/partForm';

type Row = Record<string, unknown>;
const saved = { name: 'Disco', brand: 'Bajaj', category: 'frenos', description: 'Para moto', sku: 'JF-1', diagramNumber: null, price: 90_000, cost: 50_000, stock: 3, images: ['https://f.test/1.jpg'], imageUrl: 'https://f.test/1.jpg', videoUrl: null, sizes: ['NS 200'], colors: [], tags: [], meliExport: true } as const;
const draft = (more: Partial<PartDraft> = {}): PartDraft => ({ ...draftOf(saved), ...more });

test('los pesos se escriben con puntos y se leen como los escriba la persona', () => {
  assert.deepEqual([0, 950, 1_900, 45_000, 1_250_000].map(writePesos), ['0', '950', '1.900', '45.000', '1.250.000']);
  // A dot is not a decimal here: «45.000» once was read as 45.
  assert.deepEqual(['45.000', '45000', '$ 45.000', '45,000', '45.000,00', '', 'nada'].map(readPesos), [45_000, 45_000, 45_000, 45_000, 45_000, null, null]);
});

test('solo se guarda lo que cambió, y las unidades viajan con las que vio la persona', () => {
  assert.deepEqual(changesOf(draft(), saved), {});
  assert.deepEqual(changesOf(draft({ price: 95_000, name: ' Disco  delantero ' }), saved), { price: 95_000, name: 'Disco delantero' });
  assert.deepEqual(changesOf(draft({ stock: 10 }), saved), { stock: 10, expectedStock: 3 });
  // What is emptied is erased.
  assert.deepEqual(changesOf(draft({ brand: ' ', sku: '', cost: null }), saved), { brand: null, sku: null, cost: null });
  // The first photo is the cover.
  assert.deepEqual(changesOf(draft({ images: ['https://f.test/2.jpg', 'https://f.test/1.jpg'] }), saved), { images: ['https://f.test/2.jpg', 'https://f.test/1.jpg'], imageUrl: 'https://f.test/2.jpg' });
});

test('un repuesto viejo con una sola foto suelta no la pierde', () => {
  assert.deepEqual(draftOf({ ...saved, images: [] }).images, ['https://f.test/1.jpg']);
  assert.deepEqual(changesOf(draftOf({ ...saved, images: [] }), { ...saved, images: [] }), {});
});

test('dice qué falta antes de guardar', () => {
  assert.deepEqual(problemsOf(draft(), false), {});
  assert.deepEqual(Object.keys(problemsOf(NEW_PART, true)), ['images', 'name', 'price', 'category', 'description']);
  assert.deepEqual(Object.keys(problemsOf(draft({ images: [], price: 0 }), false)), ['price']);
});

test('la ganancia se lee en pesos y en porcentaje del precio', () => {
  const profit = (price: number, cost: number | null) => profitWords(price, cost)?.replace(/\u00a0/g, ' ');
  assert.equal(profit(90_000, 50_000), 'Te quedan $ 40.000 por unidad, el 44 % del precio.');
  assert.equal(profit(50_000, 50_000), 'Lo vendes a lo mismo que te cuesta.');
  assert.equal(profit(40_000, 50_000), 'Pierdes $ 10.000 en cada unidad.');
  assert.equal(profit(90_000, null), undefined);
});

test('el precio sugerido incluye el envío solo cuando lo paga la tienda', () => {
  const shipping = { average: 14_000, freeFrom: 70_000, always: false };
  // Below the free shipping the buyer pays it.
  assert.deepEqual(suggestedPrice(20_000, 30, shipping), { price: 28_600, shipping: 0, profit: 8_600 });
  assert.deepEqual(suggestedPrice(60_000, 30, shipping), { price: 105_800, shipping: 14_000, profit: 31_800 });
  assert.deepEqual(suggestedPrice(20_000, 30, { ...shipping, always: true }), { price: 48_600, shipping: 14_000, profit: 14_600 });
});

// ── What the store saves ──

let written: Row[], part: Row;
function start(t: TestContext) {
  for (const level of ['log', 'info', 'warn', 'error'] as const) t.mock.method(console, level, () => {});
  t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  written = [];
  part = { ...saved, id: 'p1', slug: 'disco', currency: 'COP', createdAt: new Date(0) };
  const save = async ({ data }: { data: Row }) => {
    if (data.sku === 'REPETIDA') throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002', meta: { target: ['sku'] } });
    written.push(data); return { ...part, ...data };
  };
  const nothing = new Proxy({}, { get: (_, method) => async () => (String(method) === 'findMany' ? [] : null) });
  Object.assign(globalThis, { prisma: new Proxy({ product: { findUnique: async () => ({ ...part }), update: save, create: save } } as Row, { get: (target, name) => target[String(name)] ?? nothing }) });
}
const inside = <T,>(work: () => Promise<T>) => workAsyncStorage.run({ route: '/api/prueba', incrementalCache: {}, afterContext: { after: () => {} } } as never, work);
const put = (body: Row) => inside(async () => (await import('../src/app/api/products/[id]/route')).PUT(new Request('https://tienda.test/api/products/p1', { method: 'PUT', body: JSON.stringify(body) }), { params: Promise.resolve({ id: 'p1' }) }));
const post = (body: Row) => inside(async () => (await import('../src/app/api/products/route')).POST(new Request('https://tienda.test/api/products', { method: 'POST', body: JSON.stringify(body) })));

test('lo que se borra en el formulario se borra en la tienda', async (t) => {
  start(t);
  assert.equal((await put({ sku: null, cost: null, diagramNumber: null, brand: null })).status, 200);
  assert.deepEqual([written[0].sku, written[0].cost, written[0].diagramNumber, written[0].brand], [null, null, null, null]);
  await put({ price: 95_000 });
  assert.deepEqual([written[1].sku, 'cost' in written[1]], ['JF-1', false]);
});

test('una referencia repetida se explica en vez de fallar', async (t) => {
  start(t);
  const { name, category, description, price, stock } = saved;
  for (const response of [await put({ sku: 'REPETIDA' }), await post({ name, category, description, price, stock, sku: 'REPETIDA' })]) {
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /otro repuesto ya tiene la referencia «REPETIDA»/i);
  }
});
