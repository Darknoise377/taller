import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { ProductCard } from '../src/components/ProductCard';
import { CartProvider } from '../src/context/CartContext';
import { fitLine } from '../src/lib/catalog/partFit';
import type { Product } from '../src/types/product';

Object.assign(globalThis, { React });
const { createElement } = React;

const part = (more: Partial<Product> = {}): Product => ({
  id: 'disco', slug: 'disco-ns200', name: 'DISCO FRENO DELANTERO PULSAR 200 NS CON ABS', brand: 'BAJAJ', price: 154_000, currency: 'COP', category: 'frenos',
  images: ['/disco.jpg'], sizes: ['Bajaj Pulsar 200 NS', 'Bajaj Dominar 400 UG', 'Bajaj Dominar 250 UG', '300 ML'], colors: ['AMARILLO'], stock: 4, ...more,
});
const card = (more?: Partial<Product>) => renderToString(createElement(CartProvider, null, createElement(ProductCard, { product: part(more) })));
const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// The names in capitals were cut before the motorcycle, the first thing that the buyer looks for.
test('la tarjeta dice qué es y a qué motos les sirve', () => {
  const shown = text(card());
  assert.match(shown, /Bajaj Disco freno delantero Pulsar 200 NS con ABS Para Pulsar NS200 y 2 motos más/);
  assert.match(shown, /\$\s154\.000/);
});

test('la línea de motos sirve para una, para varias y para cualquiera', () => {
  assert.equal(fitLine(['Bajaj Pulsar 200 NS']), 'Para Pulsar NS200');
  assert.equal(fitLine(['Pulsar NS 160', 'Pulsar NS 200']), 'Para Pulsar NS160 y 1 moto más');
  assert.equal(fitLine(['Motos 4 tiempos', '1 Litro']), 'Motos 4 tiempos');
  assert.equal(fitLine(['300 ML']), undefined);
  assert.equal(fitLine([]), undefined);
});

// It asked to choose a «Medida» and a «Compatibilidad» that the order never carried.
test('solo tiene dos botones: guardar y añadir', () => {
  const page = card();
  assert.equal(page.match(/<button/g)?.length, 2);
  assert.doesNotMatch(text(page), /Medida|Compatibilidad|300 ML|Amarillo/i);
});

// Nearly every card said «¡ÚLTIMAS N!», so the notice said nothing.
test('avisa de las unidades solo cuando queda una', () => {
  assert.match(text(card({ stock: 1 })), /Queda 1/);
  assert.doesNotMatch(text(card({ stock: 4 })), /Queda|Últimas/i);
});

test('un repuesto agotado no se puede añadir, y ofrece avisar cuando llegue', () => {
  const page = card({ stock: 0 });
  assert.match(text(page), /Agotado/);
  assert.match(page, /href="https:\/\/wa\.me\/573015271104\?text=[^"]+"/);
  assert.doesNotMatch(text(page), /Añadir/);
});

test('el envío gratis se dice cuando lo tiene', () => {
  assert.match(text(card({ price: 900_000 })), /Envío gratis/);
  assert.doesNotMatch(text(card({ price: 9_000 })), /Envío/);
});
