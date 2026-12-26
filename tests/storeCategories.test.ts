import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { PRODUCT_CATEGORIES } from '../src/constants/productCategories';
// Loaded here and not with import(): on Node 20 that gives a second copy, and the page would not see what this one provides.
import { StoreMenuProvider } from '../src/hooks/useStoreMenu';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

/** The store sells brakes and oils, and nothing in «Llantas». */
const shelf = ['frenos', 'aceites_lubricantes', 'frenos', null].map((category, index) => ({ id: `p${index}`, slug: `pieza-${index}`, name: 'Pieza Boxer', images: [], sizes: [], category, createdAt: new Date(0), updatedAt: new Date(0) }));
let down = false;
Object.assign(globalThis, { prisma: {
  product: { findMany: async () => { if (down) throw new Error('la base no responde'); return shelf; }, count: async () => shelf.length },
  combo: { findMany: async () => [] },
} });

test('el menú enseña las motos y las categorías que tienen productos, en su orden de siempre', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.after(() => { down = false; });
  const { getStoreMenu } = await import('../src/lib/store/getStoreMenu');
  assert.deepEqual(await getStoreMenu(), { categories: ['frenos', 'aceites_lubricantes'], models: [{ slug: 'boxer', name: 'Boxer', count: 4 }] });
  // A menu is never left empty because the database did not answer.
  down = true;
  assert.deepEqual(await getStoreMenu(), { categories: PRODUCT_CATEGORIES, models: [] });
});

const catalogue = async (initialCategory?: string) => {
  const { default: ProductsClient } = await import('../src/app/products/products-client');
  return renderToString(createElement(AppRouterContext.Provider, { value: {} as AppRouterInstance },
    createElement(PathnameContext.Provider, { value: '/products' },
      createElement(StoreMenuProvider, { value: { categories: ['frenos', 'aceites_lubricantes'], models: [] } },
        createElement(ProductsClient, { initialProducts: [], totalCount: 0, initialCategory })))));
};

test('ningún botón de la tienda lleva a una categoría vacía', async () => {
  const html = await catalogue();
  assert.match(html, />Frenos</);
  assert.doesNotMatch(html, />Llantas</);
});

test('quien llega a una categoría vacía por un enlace viejo puede preguntar por WhatsApp', async () => {
  assert.ok((await catalogue('llantas')).includes(encodeURIComponent('busco «Llantas»')));
});

test('Google no recibe categorías vacías', async () => {
  const { default: sitemap } = await import('../src/app/sitemap');
  const listed = (await sitemap()).map(({ url }) => new URL(url).pathname).filter(path => path.startsWith('/products/category/'));
  assert.deepEqual(listed, ['/products/category/frenos', '/products/category/aceites_lubricantes']);

  const { generateMetadata } = await import('../src/app/products/category/[category]/page');
  const robots = async (category: string) => (await generateMetadata({ params: Promise.resolve({ category }) })).robots;
  assert.deepEqual([await robots('llantas'), await robots('frenos')], [{ index: false, follow: true }, undefined]);
});
