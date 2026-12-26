import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import AccountMenu from '../src/app/cuenta/AccountMenu';
import { CustomerAuthProvider } from '../src/context/CustomerAuthContext';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

const draw = (email?: string) => {
  const customer = { initialUser: email ? { id: 'u1', email } : null, children: createElement(AccountMenu) };
  return renderToString(createElement(AppRouterContext.Provider, { value: {} as AppRouterInstance },
    createElement(PathnameContext.Provider, { value: '/cuenta/pedidos' }, createElement(CustomerAuthProvider, customer))));
};

// The page with the data of the customer had no link, and nobody could close the session on a computer that others use.
test('quien entró a su cuenta llega a sus pedidos, sus datos y sus favoritos, y puede cerrar la sesión', () => {
  const html = draw('cliente@tienda.test');
  assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map(([, path]) => path), ['/cuenta/pedidos', '/cuenta/perfil', '/favoritos']);
  assert.match(html, /<a[^>]*aria-current="page"[^>]*href="\/cuenta\/pedidos"|<a[^>]*href="\/cuenta\/pedidos"[^>]*aria-current="page"/);
  assert.match(html, /<button[^>]*>Cerrar sesión<\/button>/);
});

test('sin haber entrado, el menú de la cuenta no aparece', () => assert.equal(draw(), ''));
