import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import ProductsClient from '../src/app/products/products-client';
import { StoreMenuProvider } from '../src/hooks/useStoreMenu';
import { catalogTitle, readFilters } from '../src/lib/catalog/filters';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

const menu = { categories: ['frenos', 'aceites_lubricantes'] as const, models: [{ slug: 'pulsar-ns200', name: 'Pulsar NS200', count: 58 }] };
/** The catalogue as the server writes it. */
const draw = (initialCategory?: string) => renderToString(createElement(AppRouterContext.Provider, { value: {} as AppRouterInstance },
  createElement(PathnameContext.Provider, { value: '/products' },
    createElement(StoreMenuProvider, { value: menu },
      createElement(ProductsClient, { initialProducts: [], totalCount: 0, initialCategory })))));

test('el catálogo tiene un solo título, y el único buscador es el del encabezado', () => {
  for (const [category, title] of [[undefined, 'Repuestos para moto'], ['frenos', 'Frenos para moto']]) {
    const html = draw(category);
    assert.deepEqual([...html.matchAll(/<h1[^>]*>([^<]+)/g)].map(([, words]) => words), [title]);
    assert.doesNotMatch(html, /type="search"/);
  }
});

// They were buttons, and Google does not press buttons.
test('del catálogo se llega a cada tipo de repuesto con un enlace', () => {
  const links = [...draw().matchAll(/href="(\/products[^"]*)"/g)].map(([, href]) => href);
  for (const address of ['/products/category/frenos', '/products/category/aceites_lubricantes']) assert.ok(links.includes(address), address);
});

// «Medida» offered 40 mixed values and «Compatibilidad» offered colours.
test('los filtros son los que ayudan a escoger un repuesto', () => {
  const html = draw();
  assert.match(html, /<option[^>]*>Pulsar NS200<\/option>/);
  assert.match(html, /Solo disponibles/);
  assert.match(html, /Precio/);
  assert.doesNotMatch(html, /Medida|Compatibilidad/);
});

test('la dirección del catálogo guarda los filtros y nada más', () => {
  const read = (query: string) => readFilters(new URLSearchParams(query));
  assert.equal(read('utm_source=facebook&fbclid=1'), '');
  assert.equal(read('search=freno'), 'q=freno');
  assert.equal(read('sort=price-asc&q=+freno+&size=M&color=azul'), 'q=freno&sort=price-asc');
  assert.equal(read('q=&sort=relevance'), '');
  assert.equal(read('model=Pulsar+NS200&inStock=1&minPrice=1000&maxPrice=90000'), 'model=Pulsar+NS200&inStock=1&minPrice=1000&maxPrice=90000');
});

test('el título dice lo que se está viendo', () => {
  assert.equal(catalogTitle(''), 'Repuestos para moto');
  assert.equal(catalogTitle('', 'frenos'), 'Frenos para moto');
  assert.equal(catalogTitle('category=frenos'), 'Frenos para moto');
  assert.equal(catalogTitle('model=Boxer', 'frenos'), 'Frenos para Boxer');
  assert.equal(catalogTitle('q=pastilla'), 'Resultados para «pastilla»');
  assert.equal(catalogTitle('q=freno&model=Pulsar+NS200'), '«freno» para Pulsar NS200');
  assert.equal(catalogTitle('q=pastilla', 'frenos'), '«pastilla» en Frenos');
});
