import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { COOKIE_NAME } from '../src/config/admin';
import { signAdminToken } from '../src/lib/auth/jwt';
import { countViews, firstMessage, inMonth, matches, shippingText, VIEWS, type OrderView, type PanelOrder } from '../src/lib/panel/orders';

Object.assign(process.env, { RESEND_API_KEY: 'prueba', RESEND_FROM_EMAIL: 'Tienda <pedidos@tienda.test>' });
Object.assign(globalThis, { React });
type Row = Record<string, unknown>;
const now = Date.parse('2026-12-25T15:00:00Z');

const order = (more: Partial<PanelOrder> = {}): PanelOrder => ({
  id: 12, reference: 'AR-100-ABCD', createdAt: '2026-12-23T15:00:00Z', status: 'APPROVED', paymentMethod: 'WOMPI', total: 112_400, shipping: 10_000, unreserved: false,
  customer: { name: 'Camila Rojas', email: 'camila@correo.test', phone: '3101234567', document: '1036' },
  delivery: { address: 'Calle 1 # 2-3', city: 'Rionegro', department: 'Antioquia', postalCode: null }, note: null,
  tracking: { number: null, url: null }, transaction: null, seller: 'Juan', coupon: 'JUAN10', unsent: false,
  lines: [{ key: 'p1', kind: 'product', id: 'filtro', name: 'Filtro de aceite', imageUrl: null, units: 2, price: 30_000 }, { key: 'c1', kind: 'combo', id: 'kit', name: 'Combo freno', imageUrl: null, units: 1, price: 50_000 }],
  ...more,
});
const cash = (more: Partial<PanelOrder> = {}) => order({ status: 'PENDING', paymentMethod: 'CONTRAENTREGA', ...more });
const unpaid = (more: Partial<PanelOrder> = {}) => order({ status: 'PENDING', ...more });

test('cada pedido cae en la lista de lo que hay que hacer con él', () => {
  const all = [order(), cash(), unpaid(), order({ status: 'SHIPPED' }), order({ status: 'CANCELLED' }), order({ status: 'DECLINED' })];
  assert.deepEqual(countViews(all), { despachar: 2, cobrar: 1, enviados: 1, cancelados: 2, todos: 6 });
  // Nothing is lost between two lists, nor counted twice.
  for (const one of all) assert.equal(VIEWS.filter(({ id, has }) => id !== 'todos' && has(one)).length, 1);
});

test('se busca como se recuerda: nombre, celular, repuesto, guía o vendedor, sin tildes', () => {
  const sent = order({ customer: { ...order().customer, name: 'José Peña' }, tracking: { number: '9988-77', url: null } });
  for (const text of ['jose', 'PEÑA jose', '310 123 4567', 'filtro', 'combo freno', '9988', 'juan', 'rionegro', '12', '#12', 'abcd', '']) assert.ok(matches(sent, text), text);
  for (const text of ['pedro', 'jose medellin', '999']) assert.ok(!matches(sent, text), text);
});

test('las fechas son las del calendario de Colombia', () => {
  // 11 at night on 30 November in Bogotá.
  assert.ok(inMonth(order({ createdAt: '2026-12-01T04:00:00Z' }), '2026-11'));
  assert.ok(!inMonth(order({ createdAt: '2026-12-01T05:00:00Z' }), '2026-11'));
  assert.ok(inMonth(order(), ''));
});

test('el primer mensaje dice lo que el cliente necesita saber en cada momento', () => {
  const text = (one: PanelOrder) => firstMessage(one, 'https://tienda.test').replace(/\u00a0/g, ' ');
  assert.match(text(unpaid()), /^Hola, Camila\..*Filtro de aceite y 1 más.*\$ 112\.400.*https:\/\/tienda\.test\/api\/wompi\/redirect\?ref=AR-100-ABCD/);
  assert.doesNotMatch(text(cash()), /wompi/);
  assert.match(text(order({ status: 'SHIPPED', tracking: { number: '9988', url: 'https://guia.test/9988' } })), /va en camino.*9988.*https:\/\/guia\.test\/9988/);
  assert.doesNotMatch(text(order({ status: 'SHIPPED' })), /guía|null|undefined/);
});

test('lo que se copia para la guía trae todo y nada inventado', () => {
  assert.equal(shippingText(order()), 'Camila Rojas\nC.C. 1036\nCel. 3101234567\nCalle 1 # 2-3\nRionegro, Antioquia');
  assert.equal(shippingText(order({ customer: { name: 'Ana', email: null, phone: null, document: null }, delivery: null })), 'Ana');
});

// ── The services behind the screen ──

let orders: Row[], product: Row;
/** What happens between reading an order and saving it. */
let meanwhile: (() => void) | undefined;
const line = { id: 1, productId: 'filtro', quantity: 2, unitPrice: 30_000 };
function start(t: TestContext, saved: Row, stock = 5) {
  for (const level of ['log', 'info', 'warn', 'error'] as const) t.mock.method(console, level, () => {});
  t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 'correo' }));
  meanwhile = undefined;
  product = { id: 'filtro', name: 'FILTRO DE ACEITE', price: 45_000, cost: 12_000, stock, imageUrl: null };
  orders = [{
    id: 12, referenceCode: 'AR-100-ABCD', status: 'PENDING', paymentMethod: 'WOMPI', total: 110_000, shippingCost: 0, currency: 'COP', stockRestoredAt: null, rawResponse: { secreto: 'de Wompi' }, trackingNumber: null, trackingUrl: null,
    transactionId: null, createdAt: new Date(now), customerName: 'Camila', customerEmail: 'camila@correo.test', phone: '3101234567', cedula: null, address: 'Calle 1', city: 'Rionegro', department: null, postalCode: null, promoCodeApplied: null,
    seller: null, products: [{ ...line, product }], orderCombos: [{ id: 7, comboId: 'kit', quantity: 1, unitPrice: 50_000, combo: { id: 'kit', name: 'Combo freno', imageUrl: null, stock: 3, items: [{ quantity: 2, product: { name: 'PASTILLA FRENO TRASERA' } }], surpriseGift: { giftName: 'Guantes' } } }], ...saved,
  }];
  const one = async () => ({ ...orders[0] });
  const database: Row = {
    order: {
      findMany: async ({ where }: { where?: Row }) => where ? [] : orders, count: async () => orders.length, findUnique: one, findUniqueOrThrow: one,
      update: async ({ data }: { data: Row }) => Object.assign(orders[0], data),
      updateMany: async ({ where, data }: { where: Row; data: Row }) => { meanwhile?.(); if (orders[0].status !== where.status) return { count: 0 }; Object.assign(orders[0], data); return { count: 1 }; },
    },
    product: { findMany: async () => [], updateMany: async ({ data }: { data: { stock: { decrement: number } } }) => { product.stock = Number(product.stock) - data.stock.decrement; return { count: 1 }; }, update: async ({ data }: { data: { stock: { increment: number } } }) => { product.stock = Number(product.stock) + data.stock.increment; } },
    combo: { findMany: async () => [], updateMany: async () => ({ count: 1 }), update: async () => ({}) },
  };
  const nothing = new Proxy({}, { get: (_, method) => async () => (String(method).startsWith('findMany') ? [] : { count: 0 }) });
  const prisma: Row = new Proxy(database, { get: (_, name) => name === '$transaction' ? (work: (tx: unknown) => unknown) => work(prisma) : database[String(name)] ?? nothing });
  Object.assign(globalThis, { prisma });
}
const request = async (path: string, body?: Row) => new NextRequest(`https://tienda.test${path}`, {
  method: body ? 'PATCH' : 'GET', ...(body && { body: JSON.stringify(body) }), headers: { cookie: `${COOKIE_NAME}=${await signAdminToken({ email: 'qa@tienda.test', userId: 'qa', role: 'ADMIN' })}` },
});
const change = async (body: Row) => {
  const { PATCH } = await import('../src/app/api/orders/[id]/route');
  return PATCH(await request('/api/orders/12', body), { params: Promise.resolve({ id: '12' }) });
};

test('un pedido contra entrega se despacha sin darlo por pagado antes', async t => {
  start(t, { paymentMethod: 'CONTRAENTREGA' });
  const response = await change({ status: 'SHIPPED', trackingNumber: '9988' });
  assert.equal(response.status, 200);
  assert.deepEqual([orders[0].status, orders[0].trackingNumber], ['SHIPPED', '9988']);
});

test('uno que se paga en línea no sale sin el pago', async t => {
  start(t, {});
  const response = await change({ status: 'SHIPPED' });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /pago/);
  assert.equal(orders[0].status, 'PENDING');
});

test('marcar como pagado un enlace de pago aparta sus unidades', async t => {
  start(t, { stockRestoredAt: new Date() });
  assert.equal((await change({ status: 'APPROVED' })).status, 200);
  assert.deepEqual([orders[0].status, orders[0].stockRestoredAt, product.stock], ['APPROVED', null, 3]);
});

test('si ya no quedan unidades, el pago se guarda igual y el pedido queda señalado', async t => {
  start(t, { stockRestoredAt: new Date() }, 1);
  assert.equal((await change({ status: 'APPROVED' })).status, 200);
  assert.equal(orders[0].status, 'APPROVED');
  assert.ok(orders[0].stockRestoredAt);
  assert.equal(product.stock, 1);
});

test('si Wompi confirma el pago mientras alguien lo cancela, no se cancela', async t => {
  start(t, {});
  meanwhile = () => { orders[0].status = 'APPROVED'; };
  const response = await change({ status: 'CANCELLED' });
  assert.equal(response.status, 409);
  assert.deepEqual([orders[0].status, product.stock], ['APPROVED', 5]);
});

test('el enlace de la guía solo puede ser una página web', async t => {
  start(t, { status: 'SHIPPED' });
  assert.equal((await change({ trackingUrl: 'servientrega.com/9988' })).status, 200);
  assert.equal(orders[0].trackingUrl, 'https://servientrega.com/9988');
  for (const bad of ['javascript:alert(1)', 'nada', 'ftp://guia.test']) assert.equal((await change({ trackingUrl: bad })).status, 400, bad);
  assert.equal((await change({ trackingUrl: '' })).status, 200);
  assert.equal(orders[0].trackingUrl, null);
});

test('la lista trae el precio que se pagó y los combos, sin el costo ni la respuesta del banco', async t => {
  start(t, { customerEmail: 'whatsapp_1@sin-correo.invalid', phone: '3000000000', city: 'Por coordinar', address: 'Venta WhatsApp: pasa el viernes' });
  const { GET } = await import('../src/app/api/orders/route');
  const answer = await (await GET(await request('/api/orders'))).json() as { items: PanelOrder[]; total: number };
  assert.doesNotMatch(JSON.stringify(answer), /12000|secreto|45000/);
  assert.deepEqual(answer.items[0].lines.map(({ kind, name, units, price }) => [kind, name, units, price]), [['product', 'Filtro de aceite', 2, 30_000], ['combo', 'Combo freno', 1, 50_000]]);
  // Who packs a combo reads what goes in the box. The name of the gift is written nowhere else.
  assert.deepEqual(answer.items[0].lines.map(({ contents }) => contents), [undefined, ['2 × Pastilla freno trasera', 'Regalo: Guantes']]);
  // What the store writes when it does not know something is not shown as if it was true.
  assert.deepEqual(answer.items[0].customer, { name: 'Camila', email: null, phone: null, document: null });
  assert.deepEqual([answer.items[0].delivery, answer.items[0].note], [null, 'pasa el viernes']);
});

// ── The screen ──

const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const render = (node: React.ReactElement) => renderToString(React.createElement(AppRouterContext.Provider, { value: router as never }, node)).replace(/<!-- -->/g, '').replace(/\u00a0/g, ' ');
const plain = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const list = async (orders: PanelOrder[], view: OrderView = 'todos', search = '') => {
  const { default: OrderList } = await import('../src/app/admin/orders/OrderList');
  return render(React.createElement(OrderList, { orders, view, search, now, onOpen() {} }));
};
const detail = async (one: PanelOrder, role: 'ADMIN' | 'VENDEDOR' | 'SUPERADMIN' = 'ADMIN') => {
  const { default: OrderDetail } = await import('../src/app/admin/orders/OrderDetail');
  return render(React.createElement(OrderDetail, { order: one, role, now, origin: 'https://tienda.test', onChange: async () => one, onDelete: async () => {}, onResend: async () => {} }));
};

test('la lista dice quién, qué, cuánto y en qué va', async () => {
  const page = plain(await list([order()]));
  assert.match(page, /Camila Rojas.*Filtro de aceite y 1 más.*Rionegro.*\$ 112\.400.*Por despachar/);
  assert.match(plain(await list([], 'despachar')), /No hay pedidos por despachar/);
  assert.match(plain(await list([], 'todos', 'pedro')), /«pedro»/);
});

test('el detalle ofrece solo lo que se puede hacer', async () => {
  const buttons = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, text]) => plain(text).trim());
  assert.ok(buttons(await detail(order())).some((text) => /^Despachar/.test(text)));
  assert.ok(buttons(await detail(cash())).some((text) => /^Despachar/.test(text)));
  const waiting = buttons(await detail(unpaid()));
  assert.ok(!waiting.some((text) => /^Despachar/.test(text)) && waiting.some((text) => /Ya pagó/.test(text)));
  // A finished order only allows correcting its tracking number.
  assert.ok(!buttons(await detail(order({ status: 'SHIPPED' }))).some((text) => /Cancelar el pedido|Ya pagó/.test(text)));
  assert.ok(!buttons(await detail(order(), 'VENDEDOR')).some((text) => /Despachar|Cancelar|Eliminar|Ya pagó/.test(text)));
  assert.ok(!buttons(await detail(order())).some((text) => /Eliminar/.test(text)) && buttons(await detail(order({ status: 'CANCELLED' }), 'SUPERADMIN')).some((text) => /Eliminar/.test(text)));
});

test('la cuenta del detalle cuadra: repuestos, descuento, envío y total', async () => {
  const page = plain(await detail(order({ total: 109_000 })));
  assert.match(page, /Repuestos \$ 110\.000.*Descuento \(JUAN10\) -\$ 11\.000.*Envío \$ 10\.000.*Total \$ 109\.000/);
  assert.doesNotMatch(plain(await detail(order({ total: 120_000, coupon: null }))), /Descuento/);
});

test('un pagado sin unidades avisa antes de prometer la entrega', async () => {
  assert.match(plain(await detail(order({ unreserved: true }))), /no quedaban unidades/i);
});
