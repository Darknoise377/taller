import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { searchProducts } from '../src/lib/search/productSearch';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

const part = (name: string, ...images: string[]) => ({ name, brand: 'Bajaj', sku: null, category: 'motor', description: '', tags: [], colors: [], imageUrl: null, images });
/** Like the store: parts for Bajaj motorcycles, one that fits several, two saved without a photo and none for Discover. */
const shelf = [
  part('Filtro de gasolina Pulsar NS200 NS160 Dominar', '/filtro.jpg'),
  part('Manguera de radiador Pulsar NS200', '/manguera.jpg'),
  part('Farola Pulsar NS160', '/farola.jpg'),
  { ...part('Guaya de clutch Pulsar 180'), imageUrl: '' },
  part('Pedal de cambios Pulsar 180', '/pedal.jpg'),
  part('Bomba de aceite Boxer CT'),
];
Object.assign(globalThis, { prisma: { product: { findMany: async () => shelf } } });

/** What the catalogue finds when somebody opens each search link of the page. */
const searches = (html: string) => [...html.matchAll(/href="\/products\?q=([^"]+)"/g)]
  .map(([, query]) => decodeURIComponent(query))
  .map(query => ({ query, ...searchProducts(shelf, query) }));

test('la portada enseña las motos que tienen repuestos, con una foto distinta mientras haya', async () => {
  const { getModelsForHome } = await import('../src/lib/seo/queries');
  assert.deepEqual(await getModelsForHome(), [
    { name: 'Pulsar NS200', count: 2, image: '/filtro.jpg' },
    { name: 'Pulsar 180', count: 2, image: '/pedal.jpg' },
    { name: 'Dominar', count: 1, image: '/filtro.jpg' },
    { name: 'Boxer', count: 1, image: undefined },
    { name: 'Pulsar NS160', count: 2, image: '/farola.jpg' },
  ]);
});

test('cada moto de la portada lleva a los repuestos que anuncia', async () => {
  const { getModelsForHome } = await import('../src/lib/seo/queries');
  const { default: ModelsStrip } = await import('../src/components/home/ModelsStrip');
  const html = renderToString(createElement(ModelsStrip, { models: await getModelsForHome() }));
  const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  const found = searches(html);
  assert.equal(found.length, 5);
  for (const { query, exact, items } of found) {
    assert.ok(exact, query + ' no tiene repuestos');
    assert.ok(text.includes(`${query} ${items.length} ${items.length === 1 ? 'repuesto ' : 'repuestos '}`), query + ' anuncia otra cantidad: ' + text);
  }
  assert.equal(renderToString(createElement(ModelsStrip, { models: [] })), '');
});

test('los accesos rápidos de la portada no llevan a marcas sin repuestos', async () => {
  const { default: QuickFilters } = await import('../src/components/home/QuickFilters');
  const found = searches(renderToString(createElement(QuickFilters)));
  assert.equal(found.length, 4);
  assert.deepEqual(found.filter(({ exact }) => !exact).map(({ query }) => query), []);
});

test('los ejemplos que ponen los buscadores son motos con repuestos', () => {
  const examples = ['src/components/home/InstantSearch.tsx', 'src/app/products/products-client.tsx']
    .flatMap(file => [...readFileSync(file, 'utf8').matchAll(/placeholder="[^"]*ej\. ([^)"]+)/g)])
    .flatMap(([, names]) => names.split(', '));
  assert.ok(examples.length >= 3);
  assert.deepEqual(examples.filter(name => !searchProducts(shelf, name).exact), []);
});
