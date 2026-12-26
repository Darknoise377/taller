import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import FavoritesPage from '../src/app/favoritos/page';
import { FavoriteParts } from '../src/app/favoritos/Favorites';
import LoginPage from '../src/app/cuenta/login/page';
import { FavoritesLink } from '../src/components/Navbar';
import { CartProvider } from '../src/context/CartContext';
import { CustomerAuthProvider } from '../src/context/CustomerAuthContext';
import { StoreMenuProvider } from '../src/hooks/useStoreMenu';
import type { Product } from '../src/types/product';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

const part = (id: string, name: string) => ({ id, slug: id, name, price: 50_000, currency: 'COP', stock: 4, category: 'frenos', images: [`/${id}.jpg`], sizes: [], colors: [] }) as unknown as Product;
const wanted: { id?: { in: string[] } }[] = [];
Object.assign(globalThis, { prisma: { product: { findMany: async ({ where }: { where: object }) => { wanted.push(where); return []; }, count: async () => 0 } } });

const menu = { categories: ['frenos'] as const, models: [{ slug: 'boxer', name: 'Boxer', count: 15 }] };
const draw = (element: React.ReactElement) => {
  const customer = { initialUser: null, children: createElement(CartProvider, null, element) };
  return renderToString(createElement(AppRouterContext.Provider, { value: {} as AppRouterInstance },
    createElement(StoreMenuProvider, { value: menu }, createElement(CustomerAuthProvider, customer))));
};
const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// Every card had a heart, but no link of the store went to what it kept, and the page asked for an account.
test('el corazón de arriba lleva a los repuestos guardados y dice cuántos son', () => {
  const html = draw(createElement(FavoritesLink, { count: 3 }));
  assert.match(html, /<a[^>]*href="\/favoritos"/);
  assert.match(html, /aria-label="Tus favoritos, 3"/);
  assert.equal(text(draw(createElement(FavoritesLink, { count: 0 }))), '');
});

test('la página enseña los guardados, y sin ninguno explica cómo guardarlos y ofrece las motos', () => {
  const full = text(draw(createElement(FavoriteParts, { products: [part('disco', 'DISCO FRENO BOXER'), part('bomba', 'BOMBA FRENO BOXER')] })));
  assert.match(full, /Disco freno Boxer.*Añadir.*Bomba freno Boxer.*Añadir/);
  const empty = draw(createElement(FavoriteParts, { products: [] }));
  assert.match(text(empty), /corazón/);
  assert.match(empty, /href="\/repuestos\/boxer"/);
});

test('antes de leer el navegador, la página no dice que la lista está vacía', () => {
  const html = draw(createElement(FavoritesPage));
  assert.equal(html.match(/<h1/g)?.length, 1);
  assert.doesNotMatch(text(html), /Todavía no/);
});

test('los guardados se piden juntos, por su código', async () => {
  const { GET } = await import('../src/app/api/products/route');
  await GET(new Request('https://tienda.test/api/products?ids=disco,bomba'));
  assert.deepEqual(wanted.at(-1)?.id, { in: ['disco', 'bomba'] });
});

// Buying, following an order and keeping parts need no account, and the «Cuenta» button did not say so.
test('la página de entrada dice lo que se puede hacer sin cuenta', () => {
  const html = draw(createElement(LoginPage));
  for (const path of ['/seguimiento', '/favoritos']) assert.ok(html.includes(`href="${path}"`), path);
});

test('la dirección anterior de los favoritos lleva a la nueva', async () => {
  const { default: config } = await import('../next.config');
  const rules = await config.redirects!() as { source: string; destination: string }[];
  assert.equal(rules.find(({ source }) => source === '/cuenta/favoritos')?.destination, '/favoritos');
});
