import { test } from 'node:test';
import assert from 'node:assert/strict';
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
// without this, the bar leaves no room for the WhatsApp button and it covers the cart.
test('el servidor escribe el menú de la portada igual que lo verá el teléfono', () => {
  assert.equal(menu('/index'), menu('/'));
  assert.notEqual(menu('/products'), menu('/'));
});
