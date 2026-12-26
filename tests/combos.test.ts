import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import ComboCard from '../src/components/ComboCard';
import { CartProvider } from '../src/context/CartContext';
import { comboOffer } from '../src/lib/catalog/combo';
import type { Combo } from '../src/types/combo';

Object.assign(globalThis, { React });
const { createElement } = React;

const piece = (quantity: number, name: string, price: number, stock: number) => ({ quantity, product: { name, price, stock } });
const rod = [piece(1, 'KIT BIELA COMPLETO', 120_000, 2), piece(1, 'JUEGO DE CASQUETES', 20_300, 10), piece(2, 'BALINERA KOYO 63/28', 39_000, 10)];
const oil = [piece(1, 'ACEITE DTSI 10W50', 44_000, 30), piece(1, 'FILTRO ACEITE', 7_700, 99)];

test('el ahorro de un combo sale de lo que hoy cuestan sus piezas', () => {
  assert.deepEqual(comboOffer({ price: 196_470, stock: 10, items: rod }), { originalPrice: 218_300, stock: 2 });
});

// One combo cost $84.000, its parts $51.700, and the store said «Ahorras $10.000».
test('un combo que cuesta más que sus piezas no anuncia ahorro', () => {
  assert.equal(comboOffer({ price: 84_000, stock: 20, items: oil }).originalPrice, 84_000);
});

// It offered 10 of a combo and its parts were enough for 2: the buyer found out after filling in the whole form.
test('no ofrece más combos de los que se pueden armar', () => {
  assert.equal(comboOffer({ price: 84_000, stock: 20, items: oil }).stock, 20);
  assert.equal(comboOffer({ price: 1, stock: 5, items: [piece(2, 'BALINERA', 1, 1)] }).stock, 0);
  assert.deepEqual(comboOffer({ price: 1, stock: 5, items: [] }), { originalPrice: 1, stock: 5 });
});

const combo = (more: Partial<Combo>) => ({
  id: 'c', slug: 'biela', name: 'KIT BIELA  BAJAJ + 2 CASQUETES', description: '', price: 196_470, originalPrice: 218_300, currency: 'COP', imageUrl: '/c.jpg', images: [], stock: 2, soldCount: 0,
  isActive: true, isFeatured: false, badge: null, expiresAt: '2027-01-21T12:29:00.000Z', surpriseGift: null, items: rod.map((item, id) => ({ id, ...item })), ...more,
}) as unknown as Combo;
const card = (more: Partial<Combo> = {}) => renderToString(createElement(CartProvider, null, createElement(ComboCard, { combo: combo(more) }))).replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('la tarjeta de un combo dice qué trae, cuánto cuesta y hasta cuándo', () => {
  const shown = card();
  assert.match(shown, /Kit biela Bajaj \+ 2 casquetes/);
  assert.match(shown, /2 × Balinera Koyo 63\/28/);
  assert.match(shown, /\$\s196\.470.*\$\s218\.300.*Ahorras \$\s21\.830/);
  assert.match(shown, /Hasta el 21 de enero/);
  assert.match(shown, /Añadir al carrito/);
});

test('sin ahorro no hay precio tachado, y sin unidades no se puede añadir', () => {
  assert.doesNotMatch(card({ originalPrice: 196_470 }), /Ahorras|Antes|menos/);
  assert.doesNotMatch(card({ stock: 0 }), /Añadir/);
  assert.match(card({ stock: 0 }), /Agotado/);
});
