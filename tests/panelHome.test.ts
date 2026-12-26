import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

type Row = Record<string, unknown>;
const now = Date.parse('2026-12-25T15:00:00Z');
const at = (day: string) => new Date(`${day}T15:00:00Z`);

let rows: Record<string, Row[]>, asked: string[];
const answer = (name: string) => { asked.push(name); return rows[name] ?? []; };
Object.assign(globalThis, { prisma: new Proxy({}, { get: (_, name: string) => ({
  findMany: async () => answer(name), findUnique: async () => answer(name)[0] ?? null, groupBy: async () => answer(name), count: async () => answer(name).length,
}) }) });

const part = (id: string, more: Row = {}) => ({ id, name: id.toUpperCase(), stock: 3, price: 10_000, cost: 5_000, brand: 'BAJAJ', createdAt: at('2026-01-01'), ...more });
const paid = (id: number, day: string, total: number, more: Row = {}) => ({ id, referenceCode: `ref-${id}`, status: 'SHIPPED', paymentMethod: 'WOMPI', customerName: 'Camila Rojas', total, shippingCost: 0, createdAt: at(day), stockRestoredAt: null,
  products: [{ productId: 'filtro', quantity: 1, unitPrice: total, product: { name: 'FILTRO DE ACEITE', cost: 5_000 } }], orderCombos: [], ...more });
const channel = (id: string, day: string, value: number, itemId = 'MCO1') => ({ meliOrderId: id, status: 'paid', shipmentId: `envio-${id}`, stockState: 'counted', realCommission: 1_000, realShippingCost: 2_000, purchaseCost: null, operatingCost: null,
  rawPayload: { id, seller: { id: 'yo' }, currency_id: 'COP', shipping: { id: `envio-${id}` }, total_amount: value, date_created: `${day}T15:00:00.000Z`, order_items: [{ item: { id: itemId, title: 'Banda de freno' }, quantity: 1, unit_price: value }] } });

beforeEach(() => {
  asked = [];
  rows = {
    order: [paid(1, '2026-12-10', 55_000, { shippingCost: 5_000 })],
    product: [part('filtro'), part('banda', { stock: 0, cost: null, brand: null }), part('kit', { cost: null })],
    meliListing: [{ meliItemId: 'MCO1', status: 'ACTIVE', product: { id: 'banda', name: 'BANDA FRENO TRASERO', cost: null }, combo: null }],
    meliOrder: [channel('10', '2026-12-03', 100_000), channel('9', '2026-11-10', 80_000), channel('8', '2026-11-28', 70_000)],
    meliToken: [{ siteId: 'MCO', meliUserId: 'yo' }],
  };
});

test('el mes suma los dos canales y se compara con los mismos días del anterior', async () => {
  const { homePanel } = await import('../src/lib/panel/home');
  const { sales } = await homePanel('ADMIN', now);
  assert.equal(sales?.month.name, 'diciembre');
  assert.deepEqual([sales?.month.now, sales?.month.web, sales?.month.meli], [{ count: 2, value: 150_000 }, { count: 1, value: 50_000 }, { count: 1, value: 100_000 }]);
  assert.deepEqual(sales?.month.before, { count: 1, value: 80_000 }, 'la del 28 de noviembre es de después de estos días');
  assert.equal(sales?.months.length, 6);
  assert.deepEqual(sales?.months.at(-2)?.meli, { count: 2, value: 150_000 });
});

test('las últimas ventas salen de los dos canales, la más nueva primero, con el nombre legible', async () => {
  const { homePanel } = await import('../src/lib/panel/home');
  const { sales } = await homePanel('SUPERADMIN', now);
  assert.deepEqual(sales?.latest.map(({ channel, id, name, value }) => [channel, id, name, value]), [
    ['web', '1', 'Filtro de aceite', 50_000], ['meli', '10', 'Banda freno trasero', 100_000], ['meli', '8', 'Banda freno trasero', 70_000], ['meli', '9', 'Banda freno trasero', 80_000],
  ]);
});

test('lo agotado que se vendió se debe reponer, y al catálogo le falta lo que no está escrito', async () => {
  const { homePanel } = await import('../src/lib/panel/home');
  const { tasks, catalogue } = await homePanel('ADMIN', now);
  assert.equal(tasks.find(({ id }) => id === 'buy')?.title, '1 repuesto por reponer');
  assert.deepEqual(catalogue, { parts: 3, withoutCost: 2, withoutBrand: 1, unpublished: 2 });
});

test('quien vende ve su trabajo, sin plata ni Mercado Libre', async () => {
  rows.order = [paid(2, '2026-12-24', 20_000, { status: 'APPROVED' })];
  const { homePanel } = await import('../src/lib/panel/home');
  const panel = await homePanel('VENDEDOR', now);
  assert.deepEqual(panel.tasks.map(({ id }) => id), ['ship', 'buy']);
  assert.equal('sales' in panel, false);
  assert.equal(panel.catalogue.unpublished, undefined);
  assert.ok(!asked.includes('meliToken') && !asked.includes('meliDispatch'));
});
