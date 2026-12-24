import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { signCustomerToken } from '../src/lib/auth/jwt';

// The email module reads its addresses when it loads.
Object.assign(process.env, { JWT_CUSTOMER_SECRET: 'solo-para-esta-prueba', RESEND_API_KEY: 'prueba', RESEND_FROM_EMAIL: 'Tienda <pedidos@tienda.test>', NEXT_PUBLIC_BASE_URL: 'https://tienda.test' });

type Row = Record<string, unknown>;
type Shape = Record<string, true | { select: Shape }>;
type Args = { where: Row; data: Row; select?: Shape };

const ANA = 'ana@tienda.test';
const CODE = '0f8fad5b-d9cb-469f-a165-70867728950e';
const PART = { id: 'llanta', name: 'Llanta', slug: 'llanta', imageUrl: null, price: 40000, cost: 21000, stock: 5, category: 'LLANTAS', currency: 'COP' };
let orders: Row[];
let mails: string[];
let reviews: Row[];

// ── The few tables these routes read, in memory ──

const fits = (row: Row, where: Row): boolean => Object.entries(where).every(([field, want]) => {
  if (field === 'OR') return (want as Row[]).some(option => fits(row, option));
  if (field === 'products') return (row.products as Row[]).some(line => fits(line, (want as { some: Row }).some));
  const options = (want as { in?: unknown[] } | null)?.in;
  return options ? options.includes(row[field]) : row[field] === want;
});
const cut = (value: unknown, shape?: Shape): unknown => {
  if (!shape || !value) return value ?? null;
  if (Array.isArray(value)) return value.map(row => cut(row, shape));
  return Object.fromEntries(Object.entries(shape).map(([field, want]) => [field, cut((value as Row)[field], want === true ? undefined : want.select)]));
};
const find = async ({ where, select }: Args) => cut(orders.find(row => fits(row, where)), select);
const tables: Record<string, Record<string, (args: Args) => Promise<unknown>>> = {
  order: {
    findMany: async ({ where, select }) => orders.filter(row => fits(row, where)).map(row => cut(row, select)),
    findFirst: find,
    findUnique: find,
    create: async ({ data }) => {
      const lines = (data.products as { create: Row[] }).create.map(({ quantity, unitPrice }) => ({ productId: PART.id, quantity, unitPrice, product: PART }));
      orders.push({ id: orders.length + 1, referenceCode: CODE, status: 'PENDING', createdAt: new Date(), ...data, products: lines, orderCombos: [], seller: null });
      return orders.at(-1);
    },
  },
  product: { findMany: async () => [PART], findUnique: async () => PART, updateMany: async () => ({ count: 1 }) },
  user: { findUnique: async ({ where }) => (where.id === 'cuenta-borrada' ? null : { id: where.id }) },
  review: { findFirst: async () => null, create: async ({ data }) => { reviews.push(data); return { id: 'r1', approved: true }; } },
};
const empty = new Proxy({}, { get: (_, method) => async () => (method === 'findMany' ? [] : String(method).endsWith('Many') ? { count: 0 } : null) });
const database: object = new Proxy(tables, { get: (_, name) => (name === '$transaction' ? (work: (tx: object) => unknown) => work(database) : tables[String(name)] ?? empty) });
Object.assign(globalThis, { prisma: database });

function start(t: TestContext, saved: Row[] = []) {
  for (const level of ['log', 'info', 'warn', 'error'] as const) t.mock.method(console, level, () => {});
  mails = []; reviews = [];
  t.mock.method(globalThis, 'fetch', async (_: unknown, init?: RequestInit) => { mails.push(JSON.parse(String(init?.body)).html); return Response.json({ id: 'correo' }); });
  orders = saved.map((order, index) => ({
    id: index + 1, referenceCode: CODE, status: 'APPROVED', total: 50000, currency: 'COP', paymentMethod: 'WOMPI', createdAt: new Date(), updatedAt: new Date(), userId: null,
    customerName: 'Ana', customerEmail: ANA, phone: '3000000000', address: 'Calle 1', city: 'La Ceja', cedula: '1000', rawResponse: { nota: 'uso interno' },
    products: [{ id: 1, productId: PART.id, quantity: 1, unitPrice: 40000, product: PART }], orderCombos: [], ...order,
  }));
}

const session = async (userId: string) => `user_token=${await signCustomerToken({ email: ANA, userId })}`;
const ask = (path: string, cookie = '', body?: Row) => new Request(`https://tienda.test${path}`, { headers: { cookie }, ...(body && { method: 'POST', body: JSON.stringify(body) }) });

async function whatSees(userId: string) {
  const cookie = await session(userId);
  const [list, detail, bought, reviews] = await Promise.all([
    import('../src/app/api/cuenta/pedidos/route'), import('../src/app/api/cuenta/pedidos/[id]/route'), import('../src/app/api/cuenta/verificar-compra/route'), import('../src/app/api/reviews/route'),
  ]);
  const orderList = await (await list.GET(ask('/api/cuenta/pedidos', cookie))).json();
  const order = await detail.GET(ask('/api/cuenta/pedidos/1', cookie), { params: Promise.resolve({ id: '1' }) });
  return {
    orders: orderList.length,
    detail: order.status,
    bought: (await (await bought.GET(ask(`/api/cuenta/verificar-compra?productId=${PART.id}`, cookie))).json()).purchased,
    review: (await reviews.POST(ask('/api/reviews', cookie, { productId: PART.id, rating: 5 }))).status,
    text: JSON.stringify([orderList, await order.json()]),
  };
}

test('registrarse con el correo de otra persona no muestra sus pedidos', async t => {
  start(t, [{ userId: null }]);
  const { text, ...seen } = await whatSees('intruso');
  assert.deepEqual(seen, { orders: 0, detail: 404, bought: false, review: 403 });
  assert.doesNotMatch(text, /Calle 1/);
});

test('cada cliente ve los pedidos de su cuenta, sin los datos internos de la tienda', async t => {
  start(t, [{ userId: 'ana' }]);
  const { text, ...seen } = await whatSees('ana');
  assert.deepEqual(seen, { orders: 1, detail: 200, bought: true, review: 201 });
  assert.match(text, /Calle 1/);
  assert.doesNotMatch(text, /uso interno|"cost"/);
});

test('una reseña no publica el correo de quien compró', async t => {
  start(t, [{ userId: 'ana' }]);
  const { POST } = await import('../src/app/api/reviews/route');
  assert.equal((await POST(ask('/api/reviews', await session('ana'), { productId: PART.id, rating: 5 }))).status, 201);
  // Registering without a name is allowed, and anyone reads the author.
  assert.equal(reviews[0].author, 'Cliente');
});

test('sin una sesión válida no se muestra ningún pedido', async t => {
  start(t, [{ userId: 'ana' }]);
  const { GET } = await import('../src/app/api/cuenta/pedidos/route');
  for (const cookie of ['', 'user_token=falsa', 'user_token=%E0%A4%A']) assert.equal((await GET(ask('/api/cuenta/pedidos', cookie))).status, 401);
});

test('la compra queda en la cuenta de quien la hace y la respuesta no lleva costos', async t => {
  const { POST } = await import('../src/app/api/orders/route');
  const purchase = { products: [{ productId: PART.id, quantity: 1 }], paymentMethod: 'WOMPI', customerName: 'Ana', customerEmail: ANA, address: 'Calle 1', city: 'La Ceja', department: 'Antioquia', phone: '3000000000' };
  for (const [cookie, owner] of [[await session('ana'), 'ana'], ['', null], ['user_token=%E0%A4%A', null], [await session('cuenta-borrada'), null]] as const) {
    start(t);
    const res = await POST(ask('/api/orders', cookie, purchase));
    assert.equal(res.status, 201);
    assert.equal(orders[0].userId ?? null, owner);
    assert.deepEqual(await res.json(), { id: 1, referenceCode: CODE, status: 'PENDING', total: orders[0].total });
    assert.match(mails[0], new RegExp(`https://tienda.test/seguimiento\\?ref=${CODE}`), 'el correo lleva al seguimiento');
  }
});

test('el seguimiento encuentra el pedido con el código en mayúsculas o minúsculas', async t => {
  start(t, [{}, { referenceCode: 'AR-1766-ABCD', status: 'SHIPPED' }]);
  const { GET } = await import('../src/app/api/orders/status/[referenceCode]/route');
  const look = async (code: string) => {
    const res = await GET(new NextRequest('https://tienda.test/api/orders/status/x'), { params: Promise.resolve({ referenceCode: code }) });
    return res.ok ? (await res.json()).status : res.status;
  };
  assert.deepEqual(await Promise.all([CODE, CODE.toUpperCase(), ' ar-1766-abcd ', '#AR-1766-ABCD', '%', CODE.slice(0, 8)].map(look)), ['APPROVED', 'APPROVED', 'SHIPPED', 'SHIPPED', 404, 404]);
});
