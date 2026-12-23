import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import ShippingQuote from '../src/components/ShippingQuote';
import { DEFAULT_SHIPPING_CONFIG } from '../src/config/shippingRates';
import { ShippingConfigProvider } from '../src/hooks/useShippingConfig';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

const saved = { ...DEFAULT_SHIPPING_CONFIG, freeShippingThreshold: 70_000 };
const draw = (subtotal: number) => {
  const props = { initial: saved, children: createElement(ShippingQuote, { subtotal }) };
  return renderToString(createElement(ShippingConfigProvider, props));
};

test('el servidor escribe el envío gratis guardado en la tienda', () => {
  const html = draw(30_000);
  assert.match(html, /70\.000/);
  assert.doesNotMatch(html, /200\.000/);
});

test('el servidor reconoce el envío gratis desde el monto guardado', () => {
  assert.match(draw(70_000), /Envío gratis para este pedido/);
  assert.doesNotMatch(draw(69_999), /Envío gratis para este pedido/);
});

test('si la base no responde, la tienda conserva los montos que escribió el servidor', async (t) => {
  // Set before the database client is created, so every query fails.
  process.env.DATABASE_URL = 'sin-base';
  for (const level of ['log', 'error'] as const) t.mock.method(console, level, () => {});
  const { GET } = await import('../src/app/api/store-settings/route');
  const { loadPublicStoreSettings } = await import('../src/lib/store/publicSettings');
  t.mock.method(globalThis, 'fetch', () => GET());
  assert.equal(await loadPublicStoreSettings(), null);
});
