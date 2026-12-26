import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { createOrderErrorToHttpMessage, CreateOrderError } from '../src/lib/orders/createOrder';
import { inside, saying } from './shown';

// Only programs read these: notices of payments, scheduled jobs, the lists for Google and Meta, and what the assistant is told.
const MACHINES = /\/api\/(payu|webhooks?|wompi\/(webhook|update-order)|cron|client-logs|feed|health|csrf|chat|cart)\//;

// «Error interno del servidor» tells nobody what to do next.
test('ningún aviso del servidor habla como una máquina', () => {
  const technical = /[Ee]rror (interno|al|en|de)\b|servidor|[Rr]equerid|[Ii]nválid|expirad|nauthorized|Internal|[Pp]rompt es|[Cc]onfigurad|_KEY\b|_ID\b|productId|storeId|[Cc]redencial|\b[Oo]rden\b|\b[Óó]rdenes\b|[Ss]tock\b|[Cc]upón|Flash Sale|exitosamente|✅|[Ss]olicitudes|\b[Ee]mail\b|[Rr]ating/u;
  assert.deepEqual(saying(inside('src/app/api').filter((file) => !MACHINES.test(file)), technical), []);
});

test('quien compra siempre sabe qué hacer cuando su pedido no se registra', () => {
  const codes = ['EMPTY_CART', 'STOCK', 'INVALID_PROMO', 'PROMO_EXPIRED', 'COMBO_EXPIRED', 'INVALID_COMBO', 'INVALID_PRICE', 'MISSING_RATE', 'MISSING_DEPARTMENT', 'PAYMENT_UNAVAILABLE', 'INVALID_PRODUCT', 'INVALID_QUANTITY'] as const;
  for (const code of codes) assert.doesNotMatch(createOrderErrorToHttpMessage(new CreateOrderError('por dentro', code)), /inválid|requerid|Error|combo no|por dentro/i, code);
  assert.match(createOrderErrorToHttpMessage(new Error('Connection terminated')), /no se ha cobrado nada/);
});

// Without its shared counter the store lets five through, and the sixth photo of a part was refused.
test('a un repuesto se le pueden subir muchas fotos seguidas', async (t) => {
  const { POST } = await import('../src/app/api/upload/route');
  const { NODE_ENV } = process.env, set = (value?: string) => Object.assign(process.env, { NODE_ENV: value });
  t.mock.method(console, 'error', () => {});
  t.after(() => set(NODE_ENV));
  set('production');
  const send = async () => {
    const body = new FormData();
    body.set('file', new File(['no es una foto'], 'nota.txt', { type: 'text/plain' }));
    return (await POST(new NextRequest('https://tienda.test/api/upload', { method: 'POST', body, headers: { 'x-forwarded-for': '10.2.2.2' } }))).status;
  };
  const answers = [];
  for (let photo = 0; photo < 30; photo++) answers.push(await send());
  assert.deepEqual([...new Set(answers)], [400]);
  assert.equal(await send(), 429);
});

test('quien vuelve de pagar puede preguntar durante un minuto entero', async (t) => {
  const { POST } = await import('../src/app/api/wompi/update-order/route');
  const { NODE_ENV } = process.env, set = (value?: string) => Object.assign(process.env, { NODE_ENV: value });
  t.mock.method(console, 'error', () => {});
  t.after(() => set(NODE_ENV));
  set('production');
  const ask = async () => (await POST(new NextRequest('https://tienda.test/api/wompi/update-order', { method: 'POST', body: '{}', headers: { 'x-forwarded-for': '10.3.3.3' } }))).status;
  // The page asks every five seconds.
  for (let asked = 0; asked < 13; asked++) assert.equal(await ask(), 400, `pregunta ${asked + 1}`);
});
