import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { CartProvider } from '../src/context/CartContext';
import { ProductCard } from '../src/components/ProductCard';
import ComboCard from '../src/components/ComboCard';
import type { Product } from '../src/types/product';
import type { Combo } from '../src/types/combo';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

const product: Product = {
  id: 'p1', slug: 'filtro-de-aire', name: 'Filtro de aire', price: 25_000, currency: 'COP', stock: 8,
  images: ['/images/navidad-taller.webp'], category: 'filtros', sizes: [], colors: [],
};
const combo = {
  id: 'c1', slug: 'mantenimiento', name: 'Kit de mantenimiento', price: 90_000, originalPrice: 110_000,
  stock: 3, soldCount: 0, items: [], imageUrl: '/images/navidad-taller.webp',
} as unknown as Combo;

const draw = (element: React.ReactElement) => renderToString(createElement(CartProvider, null, element));

test('el servidor envía las tarjetas visibles, sin esperar al código', () => {
  for (const html of [
    draw(createElement(ProductCard, { product })),
    draw(createElement(ComboCard, { combo })),
  ]) {
    assert.match(html, /<article/);
    assert.doesNotMatch(html, /opacity:\s*0/);
    assert.doesNotMatch(html, /feGaussianBlur/, 'un filtro de desenfoque por foto frena el dibujo');
  }
});

/** Every module the browser downloads up front from an entry point: follows static imports only. */
function staticImports(entry: string) {
  const src = resolve('src');
  const packages = new Map<string, string>();
  const seen = new Set<string>();
  const queue = [resolve(entry)];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const code = readFileSync(file, 'utf8');
    for (const [, typeOnly, specifier] of code.matchAll(/(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:[^;'"]*?from\s*)?['"]([^'"]+)['"]/g)) {
      if (typeOnly) continue;
      const base = specifier.startsWith('@/') ? join(src, specifier.slice(2))
        : specifier.startsWith('.') ? resolve(dirname(file), specifier) : null;
      if (!base) { packages.set(specifier, file); continue; }
      const found = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map(end => base + end)
        .find(path => existsSync(path) && statSync(path).isFile());
      if (found && /\.tsx?$/.test(found)) queue.push(found);
    }
  }
  return packages;
}

const HEAVY = /^(framer-motion|fuse\.js|ai|@ai-sdk\/|zod|antd|@ant-design\/|recharts|exceljs)/;
for (const entry of [
  'src/components/StorefrontShell.tsx',
  'src/components/FloatingButtons.tsx',
  'src/components/ChatWidget.tsx',
  'src/components/home/HomePageOptimized.tsx',
  'src/components/home/SearchHero.tsx',
  'src/app/products/products-client.tsx',
  'src/app/products/[id]/ProductDetailClient.tsx',
]) {
  test(`${entry} no descarga librerías pesadas al abrir la tienda`, () => {
    const heavy = [...staticImports(entry)].filter(([name]) => HEAVY.test(name)).map(([name, from]) => `${name} ← ${from}`);
    assert.deepEqual(heavy, []);
  });
}

test('el tema claro u oscuro no recalcula toda la página en cada visita', () => {
  // With this option next-themes adds and removes a rule for every element each time a page opens.
  assert.doesNotMatch(readFileSync('src/app/theme-provider.tsx', 'utf8'), /^\s*disableTransitionOnChange/m);
});

test('la portada deja para después los bloques que no se ven al abrir', async () => {
  // This module draws its icons while loading, so it needs React to be reachable first.
  const { default: HomePageOptimized } = await import('../src/components/home/HomePageOptimized');
  const html = draw(createElement(HomePageOptimized, {
    initialCategories: [], initialFeaturedProducts: [product], initialFeaturedCombos: [combo],
    searchHero: null, models: '[modelos]', benefits: '[beneficios]',
  }));
  for (const block of ['id="destacados"', 'id="combos"', '[modelos]', '[beneficios]']) {
    const at = html.indexOf(block);
    assert.ok(at > 0, 'falta ' + block);
    const near = html.slice(Math.max(0, at - 120), at + 160);
    assert.match(near, /deferred-block/, block + ' se calcula al abrir aunque no se vea');
  }
});

test('los iconos de la pestaña y del teléfono pesan poco', () => {
  // The layout imports styles and fonts that only Next can load, so its icon list is read from the source.
  const icons = readFileSync('src/app/layout.tsx', 'utf8').match(/icons: \{[\s\S]*?\n {2}\},/)![0];
  const urls = Array.from(icons.matchAll(/"(\/[^"]+)"/g), match => match[1]);
  assert.ok(urls.length >= 2);
  for (const url of urls) assert.ok(statSync(join('public', url)).size < 25_000, url + ' pesa demasiado para un icono');
  assert.ok(statSync('src/app/favicon.ico').size < 25_000, 'favicon.ico pesa demasiado');
});
