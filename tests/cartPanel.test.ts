import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import CartModal from '../src/components/CartModal';
import { DEFAULT_SHIPPING_CONFIG } from '../src/config/shippingRates';
import { CartContext } from '../src/context/CartContext';
import { ShippingConfigProvider } from '../src/hooks/useShippingConfig';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

const part = { id: 'p1', slug: 'filtro', name: 'FILTRO DE ACEITE PULSAR', price: 25_000, currency: 'COP', imageUrl: '/images/navidad-taller.webp', images: [], stock: 2, category: 'filtros', sizes: [], colors: [] };
const combo = { id: 'c1', slug: 'kit', name: 'KIT DE FRENO', price: 40_000, originalPrice: 40_000, stock: 3, imageUrl: null, items: [], surpriseGift: { id: 1 } };

/** The cart as it opens, with these units of a part and of a combo. */
function panel(parts: number, combos = 0, { open = true, address = '/' } = {}) {
  const items = parts ? [{ product: part, quantity: parts }] : [], comboItems = combos ? [{ combo, quantity: combos }] : [];
  const cart = { items, comboItems, totalItems: parts + combos, cartTotal: 25_000 * parts, comboTotal: 40_000 * combos, isCartLoaded: true, isCartModalOpen: open, closeCartModal() {} };
  const store = { initial: { ...DEFAULT_SHIPPING_CONFIG, freeShippingThreshold: 70_000 }, children: createElement(CartContext.Provider, { value: cart as never }, createElement(CartModal)) };
  return renderToString(createElement(PathnameContext.Provider, { value: address }, createElement(ShippingConfigProvider, store)));
}
const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ');

// Closed, it stayed in the page with its buttons: whoever moves with the keyboard walked through a cart that could not be seen.
test('el carrito cerrado no deja nada en la página', () => {
  assert.equal(panel(1, 0, { open: false }), '');
  assert.equal(panel(1, 0, { address: '/checkout' }), '');
});

test('del carrito se pasa a pagar con un enlace, y también se puede pedir por WhatsApp', () => {
  const html = panel(2, 1);
  assert.match(html, /<a [^>]*href="\/checkout"[^>]*>Finalizar compra<\/a>/);
  assert.doesNotMatch(html, /<a [^>]*>(?:(?!<\/a>).)*<button/, 'un botón dentro de un enlace');
  const message = decodeURIComponent(html.match(/href="https:\/\/wa\.me\/[^"]*text=([^"]+)"/)?.[1] ?? '').replace(/\u00a0/g, ' ');
  assert.match(message, /2 × Filtro de aceite Pulsar.*\n.*1 × Kit de freno.*\n.*\$ 90\.000/);
});

test('repuestos y combos se leen y se cambian igual', () => {
  const html = panel(2, 1);
  for (const name of ['Filtro de aceite Pulsar', 'Kit de freno']) {
    for (const action of ['Quitar una unidad de', 'Añadir una unidad de', 'Sacar del carrito']) assert.ok(html.includes(`aria-label="${action} ${name}"`), `${action} ${name}`);
  }
  assert.match(text(html), /Quedan 2 unidades/);
  assert.match(text(html), /Trae un regalo sorpresa/);
});

test('dice una sola vez cómo va el envío', () => {
  const missing = text(panel(1));
  assert.match(missing, /Te faltan \$ 45\.000 para el envío gratis/);
  assert.match(missing, /Calcular el envío.* Total sin el envío \$ 25\.000/);
  const free = text(panel(1, 2));
  assert.equal(free.match(/envío gratis/gi)?.length, 1);
  assert.doesNotMatch(free, /Calcular el envío|Te faltan|sin el envío/);
});

test('el carrito vacío lleva a los repuestos', () => {
  const html = panel(0);
  assert.match(html, /href="\/products"/);
  assert.doesNotMatch(html, /href="\/checkout"/);
});
