import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import ShippingPromo from '../src/components/ShippingPromo';
import ShippingQuote from '../src/components/ShippingQuote';
import { DEFAULT_SHIPPING_CONFIG } from '../src/config/shippingRates';
import { ShippingConfigProvider } from '../src/hooks/useShippingConfig';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

const saved = { ...DEFAULT_SHIPPING_CONFIG, freeShippingThreshold: 70_000 };
const draw = (subtotal: number) => {
  const props = { initial: saved, children: createElement(ShippingPromo, { subtotal }) };
  return renderToString(createElement(ShippingConfigProvider, props));
};

test('el servidor escribe el envío gratis guardado en la tienda', () => {
  const html = draw(30_000);
  assert.match(html, /40\.000/);
  assert.doesNotMatch(html, /170\.000/);
});

test('el servidor reconoce el envío gratis desde el monto guardado', () => {
  assert.match(draw(70_000), /Tienes envío gratis/);
  assert.doesNotMatch(draw(69_999), /Tienes envío gratis/);
});

// The rate depends only on the department: asking for the town too sent its 1,105 names to every page.
test('para calcular el envío basta el departamento, y están los 33', () => {
  const html = renderToString(createElement(ShippingQuote, { subtotal: 30_000 }));
  assert.equal(html.match(/<select/g)?.length, 1);
  assert.equal(html.match(/<option/g)?.length, 34);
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
