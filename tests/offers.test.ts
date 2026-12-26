import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { ProductCard } from '../src/components/ProductCard';
import { CartProvider } from '../src/context/CartContext';
import { OffersProvider } from '../src/hooks/useProductPrice';
import type { FlashSale } from '../src/types/flash-sale';
import type { Product } from '../src/types/product';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

const product = { id: 'p1', name: 'FILTRO DE ACEITE', price: 100000, currency: 'COP', category: 'filtros', sizes: [], colors: [], stock: 3 } as Product;
const offer = { id: 'o1', name: 'Semana del filtro', discount: 10, mode: 'REAL', targetPrice: null, appliesTo: 'CATEGORY', targetCategories: ['filtros'], targetProductIds: [], products: [] } as unknown as FlashSale;

test('el precio de oferta llega en la página, antes de que se ejecute nada en el teléfono', () => {
  const draw = (sales: FlashSale[]) => renderToString(createElement(CartProvider, null, createElement(OffersProvider, { value: sales }, createElement(ProductCard, { product })))).replace(/<!-- -->/g, '');
  assert.match(draw([]), /\$\s?100\.000/);
  assert.match(draw([offer]), /\$\s?90\.000/);
});
