import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import TrackingPage, { metadata } from '../src/app/seguimiento/page';
import { OrderState } from '../src/app/seguimiento/TrackOrder';
import type { OrderStatus } from '../src/types/order';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });

const CODE = 'f5a50f28-ceee-42b2-a5fe-68d27de8639c', PAY = `/api/wompi/redirect?ref=${CODE}`;
const draw = (status: OrderStatus, payable = false) => renderToString(React.createElement(OrderState, { order: { referenceCode: CODE, status, payable, updatedAt: '2026-12-25T15:00:00.000Z' } }));
const step = (html: string) => html.match(/aria-current="step"[^>]*>[^]*?<span[^>]*>[^<]*<\/span><span[^>]*>([^<]*)</)?.[1];

test('el seguimiento dice en qué va el pedido y ofrece pagar solo lo que se puede pagar', () => {
  assert.deepEqual((['PENDING', 'APPROVED', 'SHIPPED'] as const).map((status) => step(draw(status))), ['Pendiente', 'Pagado', 'Enviado']);
  for (const status of ['DECLINED', 'CANCELLED'] as const) assert.equal(step(draw(status)), undefined, `${status} no avanza`);
  for (const status of ['PENDING', 'DECLINED', 'CANCELLED'] as const) assert.ok(draw(status, true).includes(`href="${PAY}"`), status);
  for (const status of ['PENDING', 'APPROVED', 'SHIPPED', 'CANCELLED'] as const) assert.ok(!draw(status).includes(PAY), status);
  assert.match(draw('PENDING'), /en camino\. Te avisamos/, 'con un pago por confirmar no se paga otra vez');
});

test('la página del seguimiento tiene su propio título y un campo para el código', () => {
  const html = renderToString(React.createElement(TrackingPage));
  assert.match(html, /<h1[^>]*>Rastrear mi pedido<\/h1>/);
  assert.match(html, /<label[^>]*for="refcode"/);
  assert.match(String(metadata.title), /Rastrear mi pedido/);
});
