import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addUnits, cartToday, savedCombos, savedLines, setUnits } from '../src/lib/cart/lines';
import type { Combo } from '../src/types/combo';
import type { Product } from '../src/types/product';

const part = (id: string, stock: number, price = 50_000) => ({ id, name: `Repuesto ${id}`, price, currency: 'COP', category: 'frenos', sizes: [], colors: [], stock }) as Product;
const units = (lines: { product: Product; quantity: number }[]) => lines.map(({ product, quantity }) => [product.id, quantity]);

// 40 of the 137 parts have one unit: with a second tap the buyer filled in the whole form before knowing that it could not be bought.
test('el carrito no pasa de las unidades que hay', () => {
  const twice = addUnits(addUnits([], part('a', 1), 1), part('a', 1), 1);
  assert.deepEqual(units(twice), [['a', 1]]);
  assert.deepEqual(units(addUnits([], part('b', 3), 8)), [['b', 3]]);
  assert.deepEqual(units(addUnits(addUnits([], part('b', 3), 1), part('b', 3), 1)), [['b', 2]]);
  assert.deepEqual(units(setUnits(twice, 'a', 4)), [['a', 1]]);
});

test('una línea sin unidades sale del carrito', () => {
  const cart = addUnits(addUnits([], part('a', 5), 2), part('b', 5), 1);
  assert.deepEqual(units(setUnits(cart, 'a', 0)), [['b', 1]]);
  assert.deepEqual(units(setUnits(cart, 'a', 1)), [['a', 1], ['b', 1]]);
});

test('al añadir otra vez, la línea toma el precio de ahora', () => {
  const [line] = addUnits(addUnits([], part('a', 5, 50_000), 1), part('a', 5, 40_000), 1);
  assert.equal(line.product.price, 40_000);
  assert.equal(line.quantity, 2);
});

// Before, the store asked to choose a motorcycle and kept one line for each.
test('un carrito guardado antes junta las líneas del mismo repuesto', () => {
  const saved = [{ product: part('a', 5), quantity: 1, selectedSize: 'NS200' }, { product: part('b', 5), quantity: 1 }, { product: part('a', 5), quantity: 2, selectedSize: 'NS160' }];
  assert.deepEqual(savedLines(saved), [{ product: part('a', 5), quantity: 3 }, { product: part('b', 5), quantity: 1 }]);
});

const combo = (id: string, stock: number, price = 90_000) => ({ id, slug: id, name: `COMBO ${id.toUpperCase()}`, price, originalPrice: price, stock, items: [] }) as unknown as Combo;

// The order charges the price of the moment, and the summary added up the one that the browser had saved.
test('antes de pagar, el carrito toma los precios y las unidades de ahora y dice qué cambió', () => {
  const items = [{ product: part('igual', 5), quantity: 2 }, { product: part('sube', 5), quantity: 1 }, { product: part('pocas', 5), quantity: 4 }, { product: part('agotado', 5), quantity: 1 }];
  const combos = [{ combo: combo('uno', 3), quantity: 1 }, { combo: combo('dos', 3), quantity: 1 }];
  const now = cartToday(items, combos, {
    items: [{ id: 'igual', price: 50_000, stock: 5 }, { id: 'sube', price: 60_000, stock: 9 }, { id: 'pocas', price: 50_000, stock: 1 }, { id: 'agotado', price: 50_000, stock: 0 }],
    combos: [{ id: 'uno', price: 80_000, stock: 3 }, { id: 'dos', price: 90_000, stock: 0 }],
  });
  assert.deepEqual(units(now.items), [['igual', 2], ['sube', 1], ['pocas', 1]]);
  assert.deepEqual([now.items[1].product.price, now.items[1].product.stock, now.combos.length, now.combos[0].combo.price], [60_000, 9, 1, 80_000]);
  assert.deepEqual(now.notes.map((note) => note.replace(/\s/g, ' ')), [
    '«Repuesto sube» ahora cuesta $ 60.000. Antes costaba $ 50.000.',
    'De «Repuesto pocas» solo queda 1 unidad.',
    '«Repuesto agotado» se agotó y salió de tu carrito.',
    '«Combo uno» ahora cuesta $ 80.000. Antes costaba $ 90.000.',
    '«Combo dos» se agotó y salió de tu carrito.',
  ]);
});

test('lo que no cambió, o no se pudo consultar, se queda como está', () => {
  const items = [{ product: part('a', 5), quantity: 2 }];
  assert.deepEqual(cartToday(items, [], { items: [{ id: 'a', price: 50_000, stock: 5 }], combos: [] }), { items, combos: [], notes: [] });
  assert.deepEqual(cartToday(items, [], { items: [], combos: [] }), { items, combos: [], notes: [] });
});

// They lived only in the open page: reloading it before paying left the buyer without the combo.
test('los combos del carrito también se guardan', () => {
  const saved = [{ combo: combo('uno', 2), quantity: 5 }, { combo: { id: 'x' }, quantity: 1 }, null];
  assert.deepEqual(savedCombos(JSON.parse(JSON.stringify(saved))).map(({ combo: { id }, quantity }) => [id, quantity]), [['uno', 2]]);
  assert.deepEqual(savedCombos('x'), []);
});

test('lo guardado que no es un carrito se descarta', () => {
  for (const broken of [null, 'x', {}, [null], [{ quantity: 1 }], [{ product: part('a', 5), quantity: 0 }], [{ product: { id: 'a', name: 'A' }, quantity: 1 }]]) assert.deepEqual(savedLines(broken), []);
  assert.deepEqual(units(savedLines([{ product: part('a', 5), quantity: 2.7 }])), [['a', 2]]);
});
