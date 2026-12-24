import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { NextRequest } from 'next/server';

const EVENTS_SECRET = 'secreto-de-prueba';
const OWNER = 'taller@tienda.test';
const BUYER = 'cliente@tienda.test';
// The email module reads its addresses when it loads.
Object.assign(process.env, {
  WOMPI_EVENTS_SECRET: EVENTS_SECRET, WOMPI_PRIVATE_KEY: 'prv_prod_prueba', WOMPI_PUBLIC_KEY: 'pub_prod_prueba', WOMPI_INTEGRITY_SECRET: 'integridad',
  RESEND_API_KEY: 'prueba', RESEND_FROM_EMAIL: 'Tienda <pedidos@tienda.test>', EMAIL_INTERNAL_TO: OWNER, NEXT_PUBLIC_BASE_URL: 'https://tienda.test',
});

type Row = Record<string, unknown>;
type Args = { where?: Row; data?: Row };
let tables: { order: Row[]; product: Row[]; combo: Row[] };
/** Something another buyer does right before a product is written. */
let meanwhile: (() => void) | undefined;

// ── A small database in memory, with the conditions and rollbacks these routes rely on ──

const meets = (row: Row, where: Row = {}) => Object.entries(where).every(([field, want]) => {
  const have = row[field] as number;
  if (!want || typeof want !== 'object') return have === want;
  const rule = want as { gte?: number; lt?: number; not?: unknown; in?: unknown[] };
  if ('gte' in rule) return have >= rule.gte!;
  if ('lt' in rule) return have < rule.lt!;
  if ('in' in rule) return rule.in!.includes(have);
  return have !== rule.not;
});
const write = (row: Row, data: Row = {}) => { for (const [field, value] of Object.entries(data)) {
  const change = value as { increment?: number; decrement?: number } | null;
  if (change && typeof change === 'object' && ('increment' in change || 'decrement' in change)) row[field] = (row[field] as number) + (change.increment ?? 0) - (change.decrement ?? 0);
  else row[field] = value;
} };
/** @param undo in a transaction, how to take back what it wrote and nothing else */
const table = (name: keyof typeof tables, undo?: (() => void)[]) => {
  const read = (row?: Row) => {
    if (!row) return null;
    const copy = structuredClone(row);
    if (name === 'order') {
      copy.products = (copy.products as Row[]).map(line => ({ ...line, product: tables.product.find(product => product.id === line.productId) }));
      copy.orderCombos = (copy.orderCombos as Row[]).map(line => ({ ...line, combo: tables.combo.find(combo => combo.id === line.comboId) }));
    }
    return structuredClone(copy);
  };
  const found = (where?: Row) => tables[name].filter(row => meets(row, where));
  const change = (row: Row, data?: Row) => {
    const before = Object.fromEntries(Object.keys(data ?? {}).map(field => [field, row[field]]));
    undo?.push(() => { Object.assign(row, before); });
    write(row, data);
  };
  return {
    findUnique: async ({ where }: Args) => read(found(where)[0]),
    findMany: async ({ where }: Args = {}) => found(where).map(read),
    update: async ({ where, data }: Args) => { const [row] = found(where); change(row, data); return read(row); },
    updateMany: async ({ where, data }: Args) => { if (name === 'product') { meanwhile?.(); meanwhile = undefined; } const rows = found(where); rows.forEach(row => change(row, data)); return { count: rows.length }; },
    create: async ({ data }: Args) => { const row = { id: tables[name].length + 1, products: [], orderCombos: [], ...data }; tables[name].push(row); return row; },
  };
};
const nothing = { findMany: async () => [], createMany: async () => ({ count: 0 }), create: async () => ({}) };
const client = (undo?: (() => void)[]) => ({ order: table('order', undo), product: table('product', undo), combo: table('combo', undo), comboItem: nothing, meliListing: nothing, job: nothing });
const database = {
  ...client(),
  $transaction: async (work: (tx: unknown) => Promise<unknown>) => {
    const undo: (() => void)[] = [];
    try { return await work(client(undo)); } catch (error) { undo.reverse().forEach(step => step()); throw error; }
  },
};
Object.assign(globalThis, { prisma: database });

// ── The order under test, Wompi and the mailbox ──

let wompi: { answer: Row | null; asked: string[] };
let mailbox: { to: string[]; bcc: string[]; subject: string; html: string }[];

function start(t: TestContext, order: Row = {}, stock = 0) {
  for (const level of ['log', 'info', 'warn', 'error'] as const) t.mock.method(console, level, () => {});
  tables = {
    product: [{ id: 'llanta', name: 'Llanta trasera', stock, slug: 'llanta' }],
    combo: [],
    order: [{
      id: 1, referenceCode: 'AR-100-ABCD', total: 50000, shippingCost: 10000, currency: 'COP', status: 'PENDING', paymentMethod: 'WOMPI', transactionId: null, stockRestoredAt: null, rawResponse: null,
      createdAt: new Date(), customerName: 'Cliente', customerEmail: BUYER, address: 'Calle 1', city: 'La Ceja', department: 'Antioquia', phone: '3000000000',
      products: [{ productId: 'llanta', quantity: 1, unitPrice: 40000 }], orderCombos: [], ...order,
    }],
  };
  wompi = { answer: null, asked: [] }; mailbox = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.host === 'api.resend.com') {
      const mail = JSON.parse(String(init?.body));
      mailbox.push({ to: [mail.to].flat(), bcc: [mail.bcc ?? []].flat(), subject: mail.subject, html: mail.html });
      return Response.json({ id: 'correo' });
    }
    wompi.asked.push(url.host);
    return wompi.answer ? Response.json({ data: wompi.answer }) : Response.json({ error: { type: 'NOT_FOUND_ERROR' } }, { status: 404 });
  });
}
const order = () => tables.order[0];
const units = () => tables.product[0].stock;
const payment = (id: string, status: string, changes: Row = {}) => ({ id, status, reference: 'AR-100-ABCD', currency: 'COP', amount_in_cents: 5000000, ...changes });

async function notice(id: string, status: string, changes: Row = {}) {
  const { POST } = await import('../src/app/api/wompi/webhook/route');
  const transaction = payment(id, status, changes), timestamp = 1700000000;
  const checksum = crypto.createHash('sha256').update(`${id}${status}${transaction.amount_in_cents}${timestamp}${EVENTS_SECRET}`).digest('hex');
  return POST(new Request('https://tienda.test/api/wompi/webhook', { method: 'POST', body: JSON.stringify({
    event: 'transaction.updated', timestamp, data: { transaction }, signature: { checksum, properties: ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'] },
  }) }));
}
async function comeBack(id: string, body: Row = {}) {
  const { POST } = await import('../src/app/api/wompi/update-order/route');
  const response = await POST(new NextRequest('https://tienda.test/api/wompi/update-order', { method: 'POST', body: JSON.stringify({ transactionId: id, referenceCode: 'AR-100-ABCD', ...body }) }));
  return { code: response.status, ...(await response.json() as { status?: string; error?: string }) };
}

test('un segundo intento aprobado paga el pedido y vuelve a tomar la unidad', async t => {
  start(t);
  assert.equal((await notice('intento-1', 'DECLINED')).status, 200);
  assert.deepEqual([order().status, units()], ['DECLINED', 1], 'el rechazo devuelve la unidad a la venta');
  assert.equal((await notice('intento-2', 'APPROVED')).status, 200);
  assert.deepEqual([order().status, order().transactionId, order().stockRestoredAt, units()], ['APPROVED', 'intento-2', null, 0]);
  assert.deepEqual(mailbox.map(mail => mail.to), [[BUYER], [BUYER]]);
  assert.match(mailbox[1].subject, /Pago confirmado/);
});

test('el comprador que regresa de un segundo intento ve su pago confirmado', async t => {
  start(t, { status: 'DECLINED', transactionId: 'intento-1', stockRestoredAt: new Date() }, 1);
  wompi.answer = payment('intento-2', 'APPROVED');
  assert.deepEqual(await comeBack('intento-2'), { code: 200, status: 'APPROVED' });
  assert.deepEqual([order().status, units()], ['APPROVED', 0]);
});

test('un segundo intento en proceso no hereda el rechazo del primero', async t => {
  start(t, { status: 'DECLINED', transactionId: 'intento-1', stockRestoredAt: new Date() }, 1);
  wompi.answer = payment('intento-2', 'PENDING');
  assert.deepEqual(await comeBack('intento-2'), { code: 200, status: 'PENDING' });
  wompi.answer = null;
  assert.deepEqual(await comeBack('intento-2'), { code: 200, status: 'PENDING' }, 'Wompi dejó de responder un momento');
  assert.deepEqual(await comeBack('intento-1'), { code: 200, status: 'DECLINED' });
});

test('un pago que llega después de vencer el pedido lo recupera', async t => {
  start(t, { status: 'CANCELLED', stockRestoredAt: new Date() }, 3);
  await notice('tarde', 'APPROVED');
  assert.deepEqual([order().status, order().stockRestoredAt, units()], ['APPROVED', null, 2]);
  assert.match(mailbox[0].subject, /Pago confirmado/);
});

test('si las unidades ya se vendieron, el pago queda registrado y solo el taller recibe el aviso', async t => {
  start(t, { status: 'CANCELLED', stockRestoredAt: new Date() }, 0);
  await notice('tarde', 'APPROVED');
  assert.deepEqual([order().status, order().transactionId, units()], ['APPROVED', 'tarde', 0]);
  const warning = mailbox.find(mail => mail.to.includes(OWNER));
  assert.match(warning?.html ?? '', /Llanta trasera/);
  assert.deepEqual([...warning!.to, ...warning!.bcc], [OWNER], 'el comprador no recibe el aviso interno');
  // The order holds nothing, so cancelling it must not create a unit that does not exist.
  const { releaseOrderStock } = await import('../src/lib/orders/restoreStock');
  assert.equal(await releaseOrderStock(1), false);
  assert.equal(units(), 0);
});

test('si otra compra se lleva la última unidad en ese instante, no se vende dos veces', async t => {
  start(t, { status: 'CANCELLED', stockRestoredAt: new Date() }, 1);
  meanwhile = () => { tables.product[0].stock = 0; };
  assert.equal((await notice('tarde', 'APPROVED')).status, 200);
  assert.deepEqual([order().status, units()], ['APPROVED', 0]);
  assert.ok(order().stockRestoredAt, 'el pedido no tiene unidades apartadas');
  assert.deepEqual(mailbox.map(mail => mail.to), [[BUYER], [OWNER]]);
});

test('un pedido con varias piezas toma todas o ninguna', async t => {
  start(t, { status: 'CANCELLED', stockRestoredAt: new Date(), products: [{ productId: 'llanta', quantity: 1, unitPrice: 20000 }, { productId: 'bujia', quantity: 2, unitPrice: 10000 }] }, 5);
  tables.product.push({ id: 'bujia', name: 'Bujía', stock: 1, slug: 'bujia' });
  await notice('tarde', 'APPROVED');
  assert.deepEqual(tables.product.map(product => product.stock), [5, 1]);
  assert.equal(order().status, 'APPROVED');
});

test('un pedido pagado o enviado no retrocede por el aviso de otro intento', async t => {
  for (const status of ['APPROVED', 'SHIPPED']) {
    start(t, { status, transactionId: 'bueno' }, 0);
    await notice('anterior', 'DECLINED');
    wompi.answer = payment('anterior', 'DECLINED');
    assert.equal((await comeBack('anterior')).status, 'APPROVED', 'el comprador ve que su pedido está pagado');
    assert.deepEqual([order().status, order().transactionId, units(), mailbox.length], [status, 'bueno', 0, 0]);
    t.mock.restoreAll();
  }
});

test('un segundo pago del mismo pedido avisa al taller y conserva el primero', async t => {
  start(t, { status: 'APPROVED', transactionId: 'primero' });
  await notice('primero', 'APPROVED');
  assert.equal(mailbox.length, 0, 'el mismo aviso repetido no cuenta');
  await notice('segundo', 'APPROVED');
  assert.deepEqual([order().status, order().transactionId], ['APPROVED', 'primero']);
  assert.deepEqual(mailbox.map(mail => mail.to), [[OWNER]]);
  assert.match(mailbox[0].html, /primero[\s\S]*segundo/);
});

test('un pago solo sirve para su pedido, su moneda y su valor completo', async t => {
  for (const [name, changes] of Object.entries({ 'otro pedido': { reference: 'AR-999-ZZZZ' }, 'otra moneda': { currency: 'USD' }, 'menos dinero': { amount_in_cents: 100000 }, 'sin valor': { amount_in_cents: undefined } })) {
    start(t);
    wompi.answer = payment('ajeno', 'APPROVED', changes);
    assert.equal((await comeBack('ajeno')).code, 422, name);
    assert.deepEqual([order().status, order().transactionId], ['PENDING', null], name);
    t.mock.restoreAll();
  }
  start(t);
  assert.equal((await notice('corto', 'APPROVED', { amount_in_cents: 100000 })).status, 200, 'Wompi no debe repetir un aviso que nunca servirá');
  assert.equal(order().status, 'PENDING');
  assert.deepEqual(mailbox.map(mail => mail.to), [[OWNER]], 'entró dinero: el taller debe saberlo');
});

test('el ambiente de Wompi lo decide la llave de la tienda, no el navegador', async t => {
  t.after(() => { process.env.WOMPI_PRIVATE_KEY = 'prv_prod_prueba'; });
  for (const [key, host] of [['prv_prod_prueba', 'production.wompi.co'], ['prv_test_prueba', 'sandbox.wompi.co']]) {
    start(t); process.env.WOMPI_PRIVATE_KEY = key;
    await comeBack('pago', { env: key.includes('prod') ? 'sandbox' : 'production' });
    assert.deepEqual(wompi.asked, [host]);
    t.mock.restoreAll();
  }
});

test('mientras Wompi no confirme, el comprador ve su pago en proceso', async t => {
  start(t);
  assert.deepEqual(await comeBack('en-camino'), { code: 200, status: 'PENDING' });
  assert.equal(order().transactionId, null, 'un número sin comprobar no se guarda');
  wompi.answer = payment('en-camino', 'PENDING');
  assert.deepEqual(await comeBack('en-camino'), { code: 200, status: 'PENDING' });
  assert.deepEqual([order().status, order().transactionId], ['PENDING', 'en-camino']);
  // Without an answer from Wompi, the notice already received for this same payment is enough.
  await notice('en-camino', 'DECLINED'); wompi.answer = null;
  assert.equal((await comeBack('en-camino')).status, 'DECLINED');
  assert.equal((await comeBack('otro-intento')).status, 'PENDING', 'ese rechazo era de otro intento');
});

test('la página del comprador distingue un pago ajeno de un servidor que no responde', async t => {
  const { askPaymentStatus } = await import('../src/lib/payments/paymentStatus');
  const answers: [string, () => Response | Promise<never>][] = [
    ['APPROVED', () => Response.json({ status: 'APPROVED' })], ['DECLINED', () => Response.json({ status: 'DECLINED' })],
    ['UNKNOWN', () => Response.json({ error: 'El pago no corresponde a este pedido' }, { status: 422 })],
    ['PENDING', () => new Response(null, { status: 500 })], ['PENDING', () => Response.json({}, { status: 429 })], ['PENDING', () => Promise.reject(new Error('sin conexión'))],
  ];
  for (const [expected, answer] of answers) {
    const mock = t.mock.method(globalThis, 'fetch', async () => answer());
    assert.equal(await askPaymentStatus('pago', 'AR-100-ABCD'), expected);
    assert.deepEqual(JSON.parse(String((mock.mock.calls[0].arguments as unknown as [string, RequestInit])[1].body)), { transactionId: 'pago', referenceCode: 'AR-100-ABCD' });
    mock.mock.restore();
  }
});

test('el aviso y el regreso del comprador al mismo tiempo cuentan una sola vez', async t => {
  start(t, { status: 'CANCELLED', stockRestoredAt: new Date() }, 2);
  wompi.answer = payment('unico', 'APPROVED');
  await Promise.all([notice('unico', 'APPROVED'), comeBack('unico'), notice('unico', 'APPROVED')]);
  assert.deepEqual([order().status, units(), mailbox.length], ['APPROVED', 1, 1]);
});

test('el registro del pago conserva la guía y los correos pendientes', async t => {
  start(t, { rawResponse: { tracking: { number: 'GUIA-1' }, emailQueue: [] } });
  await notice('pago', 'APPROVED');
  const saved = order().rawResponse as { tracking?: unknown; emailQueue?: unknown; data?: unknown };
  assert.deepEqual([saved.tracking, saved.emailQueue], [{ number: 'GUIA-1' }, []]);
  assert.ok(saved.data);
});

test('vencer pedidos no pisa un pago: pregunta a Wompi y respeta el que acaba de llegar', async t => {
  const { expireStalePendingWompiOrders } = await import('../src/lib/orders/expirePendingOrders');
  const old = new Date(Date.now() - 72 * 3600_000);
  start(t, { createdAt: old });
  assert.deepEqual((await expireStalePendingWompiOrders()).referenceCodes, ['AR-100-ABCD']);
  assert.deepEqual([order().status, units(), wompi.asked.length], ['CANCELLED', 1, 0], 'sin un pago empezado no hay nada que preguntar');
  t.mock.restoreAll();

  start(t, { createdAt: old, transactionId: 'transferencia' });
  wompi.answer = payment('transferencia', 'APPROVED');
  assert.equal((await expireStalePendingWompiOrders()).expired, 0);
  assert.deepEqual([order().status, units()], ['APPROVED', 0]);
  t.mock.restoreAll();

  start(t, { createdAt: old });
  const list = database.order.findMany;
  t.mock.method(database.order, 'findMany', async (args: Args) => { const stale = await list(args); await notice('justo-ahora', 'APPROVED'); return stale; });
  assert.equal((await expireStalePendingWompiOrders()).expired, 0);
  assert.deepEqual([order().status, units()], ['APPROVED', 0]);
});

test('un pedido ya pagado no abre otro cobro', async t => {
  const { GET } = await import('../src/app/api/wompi/redirect/route');
  const open = async () => new URL((await GET(new NextRequest('https://tienda.test/api/wompi/redirect?ref=AR-100-ABCD'))).headers.get('location')!);
  for (const status of ['APPROVED', 'SHIPPED']) {
    start(t, { status });
    assert.equal((await open()).pathname, '/checkout/response', status);
    t.mock.restoreAll();
  }
  start(t);
  assert.equal((await open()).searchParams.get('reference'), 'AR-100-ABCD');
});

/** The payment link that the panel creates to sell by chat. */
async function chatSale(buyer: Row = {}) {
  const { POST } = await import('../src/app/api/admin/payments/create-link/route');
  const { signAdminToken } = await import('../src/lib/auth/jwt');
  const { COOKIE_NAME } = await import('../src/config/admin');
  const cookie = `${COOKIE_NAME}=${await signAdminToken({ email: 'qa@tienda.test', userId: 'qa', role: 'ADMIN' })}`;
  const response = await POST(new Request('https://tienda.test/api/admin/payments/create-link', { method: 'POST', headers: { cookie }, body: JSON.stringify({ productId: 'llanta', unitPrice: 50000, quantity: 1, ...buyer }) }));
  const link = await response.json() as { referenceCode: string; paymentUrl: string };
  const row = tables.order.at(-1)!;
  // The nested create of the real database, and the dates it fills in.
  row.products = [{ productId: 'llanta', quantity: 1, unitPrice: 50000 }]; row.createdAt = new Date(Date.now() - 72 * 3600_000); row.transactionId ??= null;
  return { ...link, row };
}

test('una venta por chat sin correo avisa solo al taller, y el comprador escribe sus datos en Wompi', async t => {
  const { GET } = await import('../src/app/api/wompi/redirect/route');
  const filledIn = async (link: string) => Object.fromEntries([...new URL((await GET(new NextRequest(link))).headers.get('location')!).searchParams].filter(([field]) => field.startsWith('customer-data')));
  start(t, {}, 4); tables.order = [];
  const unknown = await chatSale({ customerPhone: '300 111 2233' });
  assert.deepEqual(await filledIn(unknown.paymentUrl), {});
  await notice('rechazado', 'DECLINED', { reference: unknown.referenceCode });
  await notice('aprobado', 'APPROVED', { reference: unknown.referenceCode });
  assert.deepEqual(mailbox.map(mail => [...mail.to, ...mail.bcc]), [[OWNER], [OWNER]]);
  // These codes all start alike, so a shortened one would not say which sale was paid.
  for (const mail of mailbox) for (const text of [mail.subject, mail.html.replace(/href="[^"]*"/g, '')]) assert.ok(text.includes(`#${unknown.referenceCode}`), text.slice(0, 80));

  const known = await chatSale({ customerName: 'Ana', customerPhone: '300 111 2233', customerEmail: BUYER });
  assert.deepEqual(await filledIn(known.paymentUrl), { 'customer-data:email': BUYER, 'customer-data:full-name': 'Ana', 'customer-data:phone-number': '3001112233' });
  await notice('con-correo', 'APPROVED', { reference: known.referenceCode });
  assert.deepEqual([mailbox[2].to, mailbox[2].bcc], [[BUYER], [OWNER]]);
});

test('un enlace de pago del panel lleva nuestra referencia y toma la unidad solo al pagarse', async t => {
  const { expireStalePendingWompiOrders } = await import('../src/lib/orders/expirePendingOrders');
  start(t, {}, 4); tables.product[0].price = 50000; tables.order = [];
  const paid = await chatSale();
  assert.equal(paid.paymentUrl, `https://tienda.test/api/wompi/redirect?ref=${paid.referenceCode}`);
  assert.deepEqual([units(), wompi.asked.length], [4, 0]);
  await notice('por-enlace', 'APPROVED', { reference: paid.referenceCode });
  assert.deepEqual([paid.row.status, units()], ['APPROVED', 3]);

  const ignored = await chatSale();
  assert.deepEqual((await expireStalePendingWompiOrders()).referenceCodes, [ignored.referenceCode]);
  assert.deepEqual([ignored.row.status, units()], ['CANCELLED', 3], 'vencer un enlace no inventa unidades');
});
