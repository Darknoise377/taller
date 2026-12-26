import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

type Row = Record<string, unknown>;
const now = Date.parse('2026-12-25T15:00:00Z');
const at = (day: string, time = '15:00:00') => new Date(`${day}T${time}Z`);

let rows: Record<string, Row[]>;
/** It obeys the dates and the names that each question asks for: a figure of another period must not get in. */
const found = (name: string, where: Row = {}) => (rows[name] ?? []).filter((row) => ['createdAt', 'path', 'status', 'role'].every((field) => {
  const wanted = where[field] as (Row & { gte?: Date; lt?: Date; in?: unknown[]; not?: unknown }) | string | undefined, value = row[field];
  if (wanted === undefined) return true;
  if (typeof wanted === 'string') return value === wanted;
  return (!wanted.gte || (value as Date) >= wanted.gte) && (!wanted.lt || (value as Date) < wanted.lt) && (!wanted.in || wanted.in.includes(value));
}));
Object.assign(globalThis, { prisma: new Proxy({}, { get: (_, name: string) => ({
  findMany: async ({ where }: { where?: Row } = {}) => found(name, where),
  findFirst: async ({ where }: { where?: Row } = {}) => found(name, where)[0] ?? null,
  count: async ({ where }: { where?: Row } = {}) => found(name, where).length,
  groupBy: async ({ where }: { where?: Row } = {}) => {
    const counts = new Map<unknown, number>();
    for (const { path } of found(name, where)) counts.set(path, (counts.get(path) ?? 0) + 1);
    return [...counts].map(([path, count]) => ({ path, _count: { path: count } }));
  },
}) }) });

const part = (id: string, name: string, more: Row = {}) => ({ id, name, description: 'Para moto', category: 'frenos', stock: 3, price: 10_000, cost: 5_000, brand: 'BAJAJ', tags: [], createdAt: at('2026-01-01'), ...more });
const order = (id: number, day: string, status: string, total: number) => ({ id, referenceCode: `ref-${id}`, status, paymentMethod: 'WOMPI', total, shippingCost: 0, createdAt: at(day),
  products: [{ productId: 'banda', quantity: 1, unitPrice: total, product: { name: 'BANDA FRENO TRASERO BOXER', cost: null } }], orderCombos: [] });
const view = (path: string, day: string) => ({ path, createdAt: at(day) });
const search = (query: string, day: string) => ({ query, results: 0, createdAt: at(day) });
const message = (session: number, content: string, day: string, who: Row) => ({ role: 'user', content, createdAt: at(day), sessionId: session, session: { id: session, phone: null, userId: null, ...who } });

beforeEach(() => {
  rows = {
    product: [part('banda', 'BANDA FRENO TRASERO BOXER', { stock: 0, cost: null }), part('filtro', 'FILTRO DE ACEITE PULSAR'), part('kit', 'KIT DE ARRASTRE PULSAR', { stock: 4 })],
    order: [order(1, '2026-12-10', 'SHIPPED', 40_000), order(2, '2026-12-20', 'PENDING', 30_000), order(3, '2026-11-01', 'APPROVED', 20_000), order(4, '2026-12-21', 'CANCELLED', 99_000)],
    pageView: [view('/products/banda', '2026-12-10'), view('/products/banda', '2026-12-11'), view('/products/filtro', '2026-12-11'), view('/products/filtro', '2026-11-10'), view('/visita', '2026-12-20'), view('/visita', '2026-12-21'), view('/carrito', '2026-12-21')],
    searchLog: [search('banda de freno', '2026-12-12'), search('manubrio', '2026-12-13'), search('manubrio', '2026-12-14'), search('filtro', '2026-11-12')],
    chatMessage: [message(7, '¿Tienen bandas?', '2026-12-15', { phone: '573000000000' }), message(7, 'Gracias', '2026-12-15', { phone: '573000000000' }), message(8, 'Hola', '2026-11-15', { userId: 'ip:1' }),
      { role: 'profile', metadata: { orderReference: 'ref-1' }, createdAt: at('2026-12-15'), sessionId: 7 }],
  };
});

const read = async (days: 7 | 30 | 90 | 365 = 30) => (await import('../src/lib/panel/statistics')).statistics(days, now);

test('las ventas del período se comparan con las del anterior y lo que espera pago va aparte', async () => {
  const { sales } = await read();
  assert.deepEqual([sales.now.count, sales.now.value, sales.before.count, sales.before.value], [1, 40_000, 1, 20_000]);
  assert.deepEqual(sales.pending, { count: 1, value: 30_000 });
  assert.deepEqual(sales.best.map(({ name, units, stock }) => [name, units, stock]), [['Banda freno trasero Boxer', 1, 0]]);
  assert.deepEqual(sales.withoutCost.map(({ id }) => id), ['banda'], 'sin su costo no se puede saber la ganancia');
  assert.equal(sales.slices.reduce((all, { web }) => all + web.value, 0), 40_000);
});

test('la demanda cuenta lo que buscaron y vieron en el período, y separa lo que no hay de lo agotado', async () => {
  const { demand } = await read();
  assert.deepEqual([demand.opened, demand.searches], [{ now: 3, before: 1 }, { now: 3, before: 1 }]);
  assert.deepEqual(demand.missing.rows.map(({ query, times }) => [query, times]), [['manubrio', 2]]);
  assert.deepEqual(demand.soldOut.rows.map(({ query, id }) => [query, id]), [['banda de freno', 'banda']]);
  assert.deepEqual(demand.viewed.map(({ id, views, sold, stock }) => [id, views, sold, stock]), [['banda', 2, 1, 0], ['filtro', 1, 0, 3]]);
});

test('los pasos de la compra dicen desde cuándo se cuentan, y los pedidos se cuentan desde ese día', async () => {
  const { demand: { steps } } = await read();
  assert.equal(steps?.since, at('2026-12-20').getTime());
  assert.deepEqual([steps?.visits, steps?.carts, steps?.checkouts, steps?.contacts, steps?.paid], [2, 1, 0, 0, 0], 'el pedido del 10 es de antes de contar');
  rows.pageView = [];
  assert.equal((await read()).demand.steps, null);
});

test('el inventario dice qué comprar con la misma cuenta del Inicio, sea cual sea el período', async () => {
  const [week, year] = [await read(7), await read(365)];
  assert.deepEqual(week.stock.buy.rows.map(({ id }) => id), ['banda']);
  assert.deepEqual(week.stock.buy, year.stock.buy);
  assert.deepEqual([week.stock.still.count, week.stock.still.money], [2, 35_000]);
  assert.deepEqual([week.stock.value.soldOut, week.stock.value.withoutCost], [1, 1]);
});

// Each screen counted its own ninety days: one from midnight, the other from this same hour. The same part had 37 views in one and 39 in the other.
test('los 90 días son los mismos en Demanda, en Inventario y en el Inicio', async () => {
  rows.product.push(part('guaya', 'GUAYA DE CLUTCH BOXER', { stock: 0 }), part('disco', 'DISCO DE FRENO PULSAR', { createdAt: at('2026-09-26', '20:00:00') }));
  rows.pageView.push({ path: '/products/guaya', createdAt: at('2026-09-26', '20:00:00') }, { path: '/products/banda', createdAt: at('2026-09-26', '20:00:00') }, { path: '/products/banda', createdAt: at('2026-09-27', '13:00:00') });
  const { demand, stock } = await read(90);
  const views = (list: { id: string; views: number }[]) => list.find(({ id }) => id === 'banda')?.views;
  assert.deepEqual([views(demand.viewed), views(stock.buy.rows)], [3, 3], 'el 26 de septiembre ya es el día 91');
  assert.deepEqual(stock.buy.rows.map(({ id }) => id), ['banda']);
  assert.ok(stock.still.rows.some(({ id }) => id === 'disco'), 'lleva los 90 días completos sin venderse');
  const { homePanel } = await import('../src/lib/panel/home');
  assert.equal((await homePanel('VENDEDOR', now)).tasks.find(({ id }) => id === 'buy')?.title, '1 repuesto por reponer');
});

test('las conversaciones se cuentan una vez, por donde escribieron, y cuántas terminaron en pedido', async () => {
  const { assistant } = await read();
  assert.deepEqual([assistant.now, assistant.before, assistant.orders], [1, 1, 1]);
  assert.deepEqual(assistant.channels, { whatsapp: 1, messenger: 0, web: 0 });
  assert.deepEqual(assistant.latest.map(({ id, channel, text }) => [id, channel, text]), [[7, 'whatsapp', '¿Tienen bandas?']], 'la pregunta, no la despedida');
});
