import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { promotionDiscount } from '../src/lib/cart/lines';
import { CartContext } from '../src/context/CartContext';
import { CustomerAuthProvider } from '../src/context/CustomerAuthContext';
import type { CartItem } from '../src/types/cart';
import type { PromotionCode } from '../src/types/code';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

/** The purchase page with one part in the cart. */
async function checkout(price = 25_000) {
  const { default: CheckoutPage } = await import('../src/app/checkout/page');
  const cart = {
    items: [{ product: { id: 'p1', name: 'FILTRO DE ACEITE PULSAR', price, currency: 'COP', imageUrl: '/images/navidad-taller.webp', images: [], stock: 2, category: 'filtros' }, quantity: 1 }],
    comboItems: [], totalItems: 1, cartTotal: price, comboTotal: 0, isCartLoaded: true,
  };
  return renderToString(createElement(AppRouterContext.Provider, { value: {} as AppRouterInstance },
    createElement(CustomerAuthProvider, null, createElement(CartContext.Provider, { value: cart as never }, createElement(CheckoutPage)))));
}
const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<option.*?<\/option>/g, '').replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0]+/g, ' ');

// The postal code was asked for although no carrier in the country needs it, and few people know theirs.
test('el teléfono puede completar solo los datos de envío, y se piden solo los necesarios', async () => {
  const html = await checkout();
  const filledBy = Object.fromEntries([...html.matchAll(/<(?:input|select)[^>]*>/g)].map(([field]) => [/ (?:name|id)="([^"]+)"/.exec(field)![1], / autocomplete="([^"]+)"/i.exec(field)?.[1]]));
  assert.deepEqual(filledBy, { fullName: 'name', phone: 'tel', email: 'email', state: 'address-level1', city: 'address-level2', address: 'address-line1', 'promo-code': 'off' });
});

// The button was outside any form: with a field missing, the page said so below, without saying which one.
test('si falta un dato, el teléfono lleva a ese campo', async () => {
  const html = await checkout();
  const form = html.match(/<form[^]*<\/form>/)?.[0] ?? '';
  const fields = [...form.matchAll(/<(?:input|select)[^>]*>/g)].map(([field]) => field).filter((field) => !field.includes('promo-code'));
  assert.equal(fields.length, 6);
  for (const field of fields) assert.match(field, / required=""/, field);
  assert.match(form, /<button type="submit"/);
  assert.doesNotMatch(form, /<button (?!type=)/, 'un botón que enviaría el pedido sin querer');
});

test('el celular se acepta como cada uno lo escribe, si están los 10 números', async () => {
  const pattern = new RegExp(`^(?:${(await checkout()).match(/pattern="([^"]+)"/)?.[1]})$`, 'u');
  for (const phone of ['3015271104', '301 527 1104', '+57 301-527-1104']) assert.match(phone, pattern);
  for (const phone of ['301527110', 'tres cero uno', '30152711043015271104']) assert.doesNotMatch(phone, pattern);
});

test('la compra dice cuándo se apartan los productos de verdad', async () => {
  const html = await checkout();
  assert.match(html, /apartamos tus productos durante una hora/);
  assert.doesNotMatch(html, /asegurar tu stock|15:00/, 'un reloj que no aparta nada');
});

test('no promete un total mientras falta el envío, y el botón dice cuánto se paga cuando ya se sabe', async () => {
  const missing = text(await checkout());
  assert.match(missing, /Total sin el envío \$ 25\.000/);
  assert.match(missing, /Ir a pagar/);
  const free = text(await checkout(250_000));
  assert.match(free, /1 producto por \$ 250\.000, con envío gratis\./, 'en el teléfono el resumen queda al final');
  assert.match(free, /Envío Gratis/);
  assert.match(free, /Total \$ 250\.000/);
  assert.match(free, /Pagar \$ 250\.000/);
});

test('quien compra ve de qué tienda es la página, el repuesto con su nombre y a quién preguntar', async () => {
  const html = await checkout();
  assert.match(html, /Motoservicio A&amp;R/);
  assert.match(html, /Filtro de aceite Pulsar/);
  assert.match(html, /href="https:\/\/wa\.me\//);
  assert.doesNotMatch(html, /<main/, 'la tienda ya pone el suyo');
  assert.equal(html.match(/<h1/g)?.length, 1);
});

// The buyer saw one discount and the order had another when the code was for some parts only.
test('un código rebaja en pantalla lo mismo que en el pedido', () => {
  const line = (id: string, category: string, price: number, quantity: number) => ({ product: { id, category, price }, quantity }) as unknown as CartItem;
  const items = [line('a', 'frenos', 50_000, 2), line('b', 'motor', 30_000, 1)];
  const discount = (code: Partial<PromotionCode>) => promotionDiscount({ discount: 10, ...code } as PromotionCode, items, 40_000);
  assert.equal(discount({ appliesTo: 'ALL' }), 17_000);
  assert.equal(discount({ appliesTo: 'CATEGORY', targetCategories: ['frenos'] }), 10_000);
  assert.equal(discount({ appliesTo: 'PRODUCT', targetProductIds: ['b'] }), 3_000);
  assert.equal(discount({ appliesTo: 'CATEGORY', targetCategories: [] }), 0);
});
