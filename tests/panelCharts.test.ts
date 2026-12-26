import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { lastMonths } from '../src/lib/panel/period';

Object.assign(globalThis, { React });
const html = (node: React.ReactElement) => renderToString(node).replace(/<!-- -->/g, '').replace(/\u00a0/g, ' ');
const slices = lastMonths(3, Date.parse('2026-12-25T15:00:00Z')).map((slice, index) => ({ ...slice, web: { value: index * 10_000, count: index }, meli: { value: index * 200_000, count: index * 2 } }));

test('la escala termina en un número redondo por encima de lo más alto', async () => {
  const { scale } = await import('../src/app/admin/ui/charts');
  assert.deepEqual(scale(573_400), [0, 200_000, 400_000, 600_000]);
  assert.deepEqual(scale(125_400), [0, 50_000, 100_000, 150_000]);
  assert.deepEqual(scale(400_000), [0, 100_000, 200_000, 300_000, 400_000]);
  assert.deepEqual(scale(0), [0]);
});

test('la gráfica de ventas dice cada mes en palabras, sin depender del color', async () => {
  const { SalesChart } = await import('../src/app/admin/ui/charts');
  const chart = html(React.createElement(SalesChart, { slices, label: 'Ventas por mes' }));
  assert.match(chart, /aria-label="diciembre de 2026: \$ 420\.000 en 6 ventas\. Página \$ 20\.000, Mercado Libre \$ 400\.000"/);
  assert.equal(chart.match(/<button[^>]*tabindex="0"/g)?.length, 1, 'con Tab se entra una sola vez; adentro se usan las flechas');
  // The same figures in a table, for who does not see the columns.
  assert.match(chart, /<summary[^>]*>Ver en una tabla<\/summary>/);
  assert.match(chart, /<th[^>]*>noviembre de 2026<\/th><td[^>]*>\$ 10\.000<\/td><td[^>]*>\$ 200\.000<\/td><td[^>]*>\$ 210\.000<\/td><td[^>]*>3<\/td>/);
});

test('un período sin ventas no dibuja una gráfica vacía', async () => {
  const { SalesChart } = await import('../src/app/admin/ui/charts');
  const chart = html(React.createElement(SalesChart, { slices: [slices[0]], label: 'Ventas por mes' }));
  assert.match(chart, /No hubo ventas/);
  assert.doesNotMatch(chart, /<button/);
});
