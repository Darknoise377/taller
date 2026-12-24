import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { CartContext } from '../src/context/CartContext';
import { CustomerAuthProvider } from '../src/context/CustomerAuthContext';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

/** The purchase page with one part in the cart. */
async function checkout() {
  const { default: CheckoutPage } = await import('../src/app/checkout/page');
  const cart = {
    items: [{ product: { id: 'p1', name: 'Filtro de aceite', price: 25_000, currency: 'COP', imageUrl: '/images/navidad-taller.webp', images: [], stock: 2, category: 'filtros' }, quantity: 1 }],
    comboItems: [], totalItems: 1, cartTotal: 25_000, comboTotal: 0, isCartLoaded: true,
  };
  return renderToString(createElement(AppRouterContext.Provider, { value: {} as AppRouterInstance },
    createElement(CustomerAuthProvider, null, createElement(CartContext.Provider, { value: cart as never }, createElement(CheckoutPage)))));
}

test('el teléfono puede completar solo los datos de envío', async () => {
  const html = await checkout();
  const filledBy = Object.fromEntries([...html.matchAll(/<(?:input|select)[^>]*>/g)].map(([field]) => [/ (?:name|id)="([^"]+)"/.exec(field)![1], / autocomplete="([^"]+)"/i.exec(field)?.[1]]));
  assert.deepEqual(filledBy, {
    fullName: 'name', email: 'email', phone: 'tel', address: 'address-line1', 'select-state': 'address-level1', 'select-city': 'address-level2', zipCode: 'postal-code', 'promo-code': 'off',
  });
});

test('la compra dice cuándo se apartan los productos de verdad', async () => {
  const html = await checkout();
  assert.match(html, /apartamos tus productos durante una hora/);
  assert.doesNotMatch(html, /asegurar tu stock|15:00/, 'un reloj que no aparta nada');
});
