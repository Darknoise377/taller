import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { PRODUCT_CATEGORIES } from '../src/constants/productCategories';
// Loaded here and not with import(): on Node 20 that gives a second copy, and the page would not see what this one provides.
import { StoreCategoriesProvider } from '../src/hooks/useStoreCategories';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

/** The store sells brakes and oils, and nothing in «Llantas». */
const shelf = ['frenos', 'aceites_lubricantes', 'frenos', null].map((category, index) => ({ id: `p${index}`, slug: `pieza-${index}`, category, createdAt: new Date(0), updatedAt: new Date(0) }));
let down = false;
Object.assign(globalThis, { prisma: {
  product: { findMany: async () => { if (down) throw new Error('la base no responde'); return shelf; }, count: async () => shelf.length },
  combo: { findMany: async () => [] },
} });

test('la tienda enseña las categorías que tienen productos, en su orden de siempre', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.after(() => { down = false; });
  const { getStoreCategories } = await import('../src/lib/store/getStoreCategories');
  assert.deepEqual(await getStoreCategories(), ['frenos', 'aceites_lubricantes']);
  // A menu is never left empty because the database did not answer.
  down = true;
  assert.deepEqual(await getStoreCategories(), [...PRODUCT_CATEGORIES]);
});

const catalogue = async (initialCategory?: string) => {
  const { default: ProductsClient } = await import('../src/app/products/products-client');
  return renderToString(createElement(AppRouterContext.Provider, { value: {} as AppRouterInstance },
    createElement(PathnameContext.Provider, { value: '/products' },
      createElement(StoreCategoriesProvider, { value: ['frenos', 'aceites_lubricantes'] },
        createElement(ProductsClient, { initialProducts: [], totalCount: 0, initialCategory })))));
};

test('ningún botón de la tienda lleva a una categoría vacía', async () => {
  const html = await catalogue();
  assert.match(html, />Frenos</);
  assert.doesNotMatch(html, />Llantas</);
  // These menus only draw their links once they are open.
  for (const menu of ['src/components/Navbar.tsx', 'src/components/home/MegaMenu.tsx']) {
    assert.match(readFileSync(menu, 'utf8'), /useStoreCategories\(\)/, menu);
    assert.doesNotMatch(readFileSync(menu, 'utf8'), /PRODUCT_CATEGORIES\b/, menu);
  }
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
