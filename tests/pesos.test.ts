import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { CartProvider } from '../src/context/CartContext';
import type { Product } from '../src/types/product';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });

type Row = Record<string, unknown>;
/** Brake pads that the panel saved in dollars: the store showed «US$ 30.000,00» and nobody could pay them. */
const pads = { id: 'pastillas', slug: 'pastillas', name: 'PASTILLAS FRENO PULSAR NS200', description: 'Para moto', price: 30_000, currency: 'USD', stock: 20, category: 'frenos',
  images: [], imageUrl: null, sizes: [], colors: [], tags: [], cost: 10_000 };
const combo = { id: 'c', slug: 'frenos', name: 'COMBO DE FRENOS', description: 'Para moto', price: 55_000, originalPrice: 60_000, currency: 'USD', stock: 5, isActive: true, expiresAt: null,
  images: [], imageUrl: null, surpriseGift: null, createdAt: new Date(), updatedAt: new Date(), items: [{ id: 1, quantity: 2, product: pads }] };
const orders: Row[] = [], saved: Row[] = [];
/** A table answers with nothing unless the test says what it holds. */
const table = (own: Row = {}): Row => new Proxy(own, { get: (_, name: string) => own[name] ?? (async () => name === 'findMany' ? [] : name === 'updateMany' ? { count: 1 } : null) });
const prisma: Row = new Proxy({
  product: table({ findMany: async () => [pads], findUnique: async () => pads, update: async ({ data }: { data: Row }) => { saved.push(data); return { ...pads, ...data }; } }),
  combo: table({ findUnique: async () => combo }),
  order: table({ create: async ({ data }: { data: Row }) => { orders.push(data); return { ...data, products: [], orderCombos: [] }; } }),
  $transaction: async (work: (tx: Row) => unknown) => work(prisma),
} as Row, { get: (own, name: string) => own[name] ?? table() });
Object.assign(globalThis, { prisma });

test('el precio se enseña en pesos', async () => {
  const { ProductCard } = await import('../src/components/ProductCard');
  const card = renderToString(React.createElement(CartProvider, null, React.createElement(ProductCard, { product: pads as unknown as Product })));
  assert.match(card, /\$\s30\.000</);
  assert.doesNotMatch(card, /US\$/);
});

test('Google lee en pesos el precio de un combo', async () => {
  const { default: ComboPage } = await import('../src/app/combos/[slug]/page');
  const page = renderToString(React.createElement(CartProvider, null, await ComboPage({ params: Promise.resolve({ slug: 'frenos' }) })));
  assert.deepEqual([...page.matchAll(/"priceCurrency":"(\w+)"/g)].map(([, currency]) => currency), ['COP']);
});

test('el pedido se cobra en pesos, la única moneda que recibe Wompi', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const { createOrderWithStock } = await import('../src/lib/orders/createOrder');
  await createOrderWithStock({
    paymentMethod: 'WOMPI', products: [{ productId: 'pastillas', quantity: 1 }], customerName: 'Cliente', customerEmail: 'cliente@example.com',
    address: 'Calle 1', city: 'La Ceja', department: 'Antioquia', phone: '3000000000', sendConfirmationEmail: false,
  });
  assert.equal(orders.at(-1)?.currency, 'COP');
});

test('al guardar un repuesto en el panel, su precio queda en pesos', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { PUT } = await import('../src/app/api/products/[id]/route');
  await PUT(new Request('https://tienda.test/api/products/pastillas', { method: 'PUT', body: JSON.stringify({ price: 31_000, currency: 'USD' }) }), { params: Promise.resolve({ id: 'pastillas' }) });
  assert.equal(saved.at(-1)?.currency, 'COP');
});

test('el enlace de pago que hace el panel también cobra en pesos', async () => {
  process.env.JWT_SECRET ??= 'secreto-de-prueba-con-mas-de-32-letras';
  const { signAdminToken } = await import('../src/lib/auth/jwt');
  const { COOKIE_NAME } = await import('../src/config/admin');
  const { POST } = await import('../src/app/api/admin/payments/create-link/route');
  const cookie = `${COOKIE_NAME}=${await signAdminToken({ email: 'qa@tienda.test', userId: 'qa', role: 'ADMIN' })}`;
  const response = await POST(new Request('https://tienda.test/api/admin/payments/create-link', { method: 'POST', headers: { cookie }, body: JSON.stringify({ productId: 'pastillas', quantity: 1 }) }));
  assert.equal(response.status, 200);
  assert.equal(orders.at(-1)?.currency, 'COP');
});
