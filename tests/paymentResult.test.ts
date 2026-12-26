import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import PaymentResult from '../src/app/checkout/response/PaymentResult';
import { askOrderStatus } from '../src/lib/payments/paymentStatus';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });

const CODE = 'f5a50f28-ceee-42b2-a5fe-68d27de8639c', PAY = `/api/wompi/redirect?ref=${CODE}`, FOLLOW = `/seguimiento?ref=${CODE}`;
const draw = (status: React.ComponentProps<typeof PaymentResult>['status'], code: string | null = CODE) => renderToString(React.createElement(PaymentResult, { status, code }));
const title = (html: string) => html.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1];

test('con el pago confirmado, el comprador sabe qué sigue y puede rastrear su pedido', () => {
  const html = draw('APPROVED');
  assert.equal(title(html), 'Pago confirmado');
  assert.ok(html.includes(`href="${FOLLOW}"`), 'el seguimiento lleva el código completo');
  assert.match(html, /#F5A50F28/, 'el mismo código corto que dice el correo');
  assert.match(html, /aria-current="step"[^>]*>[^]*?Pagado/);
  assert.ok(!html.includes(PAY), 'nadie paga dos veces');
});

test('mientras el banco confirma no se ofrece pagar otra vez', () => {
  const html = draw('PENDING');
  assert.equal(title(html), 'Pago en proceso');
  assert.ok(html.includes(`href="${FOLLOW}"`) && !html.includes(PAY));
});

test('lo que quedó sin pagar se paga con un toque, y lo agotado no', () => {
  assert.equal(title(draw('DECLINED')), 'Pago rechazado');
  for (const status of ['DECLINED', 'WAITING'] as const) assert.ok(draw(status).includes(`href="${PAY}"`), status);
  const soldOut = draw('SOLD_OUT');
  assert.equal(title(soldOut), 'Ya no quedan unidades');
  assert.ok(!soldOut.includes(PAY) && soldOut.includes('href="/products"'));
});

test('si el pago no abre, dice que no se cobró y deja intentarlo otra vez', () => {
  assert.equal(title(draw('CLOSED')), 'No pudimos abrir el pago');
  assert.match(draw('CLOSED'), /No se ha cobrado nada/);
  assert.ok(draw('CLOSED').includes(`href="${PAY}"`));
});

test('sin saber qué pasó, pide no repetir el pago y dice cómo averiguarlo', () => {
  assert.match(draw('UNKNOWN'), /no lo repitas/);
  assert.ok(draw('UNKNOWN', null).includes('href="/seguimiento"'), 'sin código lleva a escribirlo');
  assert.match(draw(null), /role="status"/, 'mientras pregunta lo dice');
});

// The page used to believe an address ending in transactionState=4 and said «Pago confirmado» without asking.
test('el estado de un pedido lo dice la tienda', async (t) => {
  let answer: unknown, ok = true;
  t.mock.method(globalThis, 'fetch', async () => ({ ok, json: async () => answer }) as Response);
  const cases = [
    [{ status: 'PENDING', payable: true }, 'WAITING'], [{ status: 'CANCELLED', payable: true }, 'WAITING'], [{ status: 'DECLINED', payable: true }, 'DECLINED'],
    [{ status: 'PENDING', payable: false }, 'PENDING'], [{ status: 'APPROVED', payable: false }, 'APPROVED'], [{ status: 'SHIPPED', payable: false }, 'APPROVED'],
    [{ status: 'CANCELLED', payable: false }, 'UNKNOWN'],
  ] as const;
  for (const [saved, shown] of cases) {
    answer = saved;
    assert.equal(await askOrderStatus(CODE), shown, JSON.stringify(saved));
  }
  ok = false;
  assert.equal(await askOrderStatus(CODE), 'UNKNOWN');
});
