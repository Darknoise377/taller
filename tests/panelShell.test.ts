import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { AdminRole } from '../src/types/auth';

Object.assign(globalThis, { React });
const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const at = (pathname: string, node: React.ReactNode) => renderToString(React.createElement(AppRouterContext.Provider, { value: router as never }, React.createElement(PathnameContext.Provider, { value: pathname }, node))).replace(/<!-- -->/g, '');
const links = (html: string) => [...html.matchAll(/<a [^>]*href="(\/admin[^"]*)"/g)].map(([, href]) => href);

const menu = async (pathname: string, role: AdminRole, orders = 0) => {
  const { SideMenu } = await import('../src/app/admin/ui/Shell');
  return at(pathname, React.createElement(SideMenu, { user: { id: '1', email: 'qa@tienda.test', role }, orders, compact: false, onLogout() {} }));
};
const bar = async (pathname: string, role: AdminRole, orders = 0) => {
  const { PhoneBar } = await import('../src/app/admin/ui/Shell');
  return at(pathname, React.createElement(PhoneBar, { role, orders, onMore() {} }));
};

test('el menú enseña a cada rol sus pantallas', async () => {
  assert.deepEqual(links(await menu('/admin', 'VENDEDOR')), ['/admin', '/admin/orders', '/admin/products', '/admin/codes']);
  const admin = links(await menu('/admin', 'ADMIN'));
  assert.ok(admin.includes('/admin/meli') && !admin.includes('/admin/users'));
  assert.equal(links(await menu('/admin', 'SUPERADMIN')).length, 13);
});

test('la pantalla abierta se señala, también cuando es una de adentro', async () => {
  for (const [pathname, href] of [['/admin', '/admin'], ['/admin/orders/12', '/admin/orders']]) {
    const html = await menu(pathname, 'ADMIN');
    assert.deepEqual([...html.matchAll(/<a [^>]*aria-current="page"[^>]*>/g)].map(([tag]) => tag.match(/href="([^"]+)"/)?.[1]), [href]);
  }
});

test('los pedidos por atender salen con su número, y sin pedidos no hay número', async () => {
  assert.match(await menu('/admin', 'ADMIN', 3), /Pedidos<\/span>.*?>3<span class="sr-only"> por atender/);
  assert.doesNotMatch(await menu('/admin', 'ADMIN'), /por atender/);
});

test('en el teléfono caben cinco botones: cuatro pantallas y lo demás', async () => {
  const html = await bar('/admin/products', 'ADMIN', 2);
  assert.deepEqual(links(html), ['/admin', '/admin/orders', '/admin/products', '/admin/analytics']);
  assert.match(html, /<button[^>]*>.*Más/);
  assert.deepEqual(links(await bar('/admin', 'VENDEDOR')), ['/admin', '/admin/orders', '/admin/products', '/admin/codes']);
});

test('la entrada nombra cada campo y la llena el navegador, sin nada escrito de ejemplo', async () => {
  const { AuthProvider } = await import('../src/context/AuthContext');
  const { default: Login } = await import('../src/app/admin/login/page');
  const html = at('/admin/login', React.createElement(AuthProvider, { initialUser: null } as Parameters<typeof AuthProvider>[0], React.createElement(Login)));
  assert.match(html, /<label[^>]*>.*?Correo.*?<input(?=[^>]*name="email")[^>]*autoComplete="username"/);
  assert.match(html, /<label for="([^"]+)"[^>]*>Contraseña<\/label><input id="\1"(?=[^>]*name="password")[^>]*autoComplete="current-password"/);
  assert.match(html, /<button[^>]*aria-pressed="false"[^>]*>Ver<\/button>/);
  assert.doesNotMatch(html, /placeholder="|opacity:0/);
});
