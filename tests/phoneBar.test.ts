import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { CartProvider } from '../src/context/CartContext';
import { CustomerAuthProvider } from '../src/context/CustomerAuthContext';
import Navbar from '../src/components/Navbar';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

/** The menu as the server writes it for an address. */
const menu = (address: string) => renderToString(createElement(AppRouterContext.Provider, { value: {} as AppRouterInstance },
  createElement(PathnameContext.Provider, { value: address },
    createElement(CustomerAuthProvider, null, createElement(CartProvider, null, createElement(Navbar))))));

// Vercel regenerates the home page as "/index", and React keeps the classes the server wrote:
// without this, «Inicio» would stay unmarked, or any other difference would stay for the whole visit.
test('el servidor escribe el menú de la portada igual que lo verá el teléfono', () => {
  assert.equal(menu('/index'), menu('/'));
  assert.notEqual(menu('/products'), menu('/'));
});

// The adviser has no button of its own: it is one of the ways to ask for help.
test('quien visita puede abrir el asesor desde los botones de ayuda', () => {
  assert.match(readFileSync('src/components/HelpMenu.tsx', 'utf8'), /new CustomEvent\(['"]open-ai-chat['"]\)/);
});

// On a laptop the menu takes two lines: with a fixed distance it covered half of the search box of the catalogue.
test('las barras que se quedan bajo el menú toman su altura real', () => {
  assert.match(readFileSync('src/components/Navbar.tsx', 'utf8'), /shareHeight\('--menu-height'\)/);
  for (const file of ['src/app/products/products-client.tsx', 'src/app/repuestos/[modelo]/PartsIndex.tsx']) {
    assert.match(readFileSync(file, 'utf8'), /sticky top-\[var\(--menu-height,68px\)\]/, file);
  }
});

// On a short phone the adviser reaches the top of the screen: under the header, nobody could touch its close button.
test('en el teléfono el asesor va sobre el encabezado, y el carrito y los paneles de abajo sobre el asesor', () => {
  const layer = (file: string, classes: RegExp) => Number(readFileSync(file, 'utf8').match(classes)?.[1]);
  const adviser = layer('src/components/chat/frame.ts', /pop-in fixed [^"]*? z-\[?(\d+)/);
  assert.ok(adviser > layer('src/components/Navbar.tsx', /<header className="[^"]*? z-\[?(\d+)/), 'encabezado');
  // The browser puts a modal dialog over everything, whatever its layer.
  assert.match(readFileSync('src/components/Sheet.tsx', 'utf8'), /showModal\(\)/);
  assert.match(readFileSync('src/components/CartModal.tsx', 'utf8'), /<Sheet /);
});
