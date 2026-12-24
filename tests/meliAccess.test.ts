import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { config, middleware } from '../src/middleware';
import { signAdminToken } from '../src/lib/auth/jwt';
import { COOKIE_NAME } from '../src/config/admin';

const call = async (path: string, method: string, headers: Record<string, string> = {}, token?: string) => middleware(new NextRequest(
  'https://tienda.test' + path, { method, headers:{ host:'tienda.test', ...headers, ...(token && { cookie:`${COOKIE_NAME}=${token}` }) } }));
const passes = (response: Response) => response.headers.get('x-middleware-next') === '1';

test('las rutas de Mercado Libre exigen sesión y rechazan solicitudes de otros sitios', async t => {
  t.mock.method(console, 'info', () => {}); t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {});
  const token = await signAdminToken({ email:'qa@tienda.test', userId:'qa', role:'ADMIN' });
  assert.ok(config.matcher.includes('/api/meli/:path*'));
  assert.equal((await call('/api/meli/sync/bulk', 'POST', { origin:'https://tienda.test' })).status, 401);
  // In production the admin cookie travels with requests from other sites.
  assert.equal((await call('/api/meli/sync/bulk', 'POST', { origin:'https://ejemplo.com' }, token)).status, 403);
  assert.equal((await call('/api/meli/sync/bulk', 'POST', {}, token)).status, 403);
  assert.ok(passes(await call('/api/meli/sync/bulk', 'POST', { origin:'https://tienda.test' }, token)));
  assert.ok(passes(await call('/api/meli/status', 'GET', {}, token)));
  // Moving sections, publishing and linking all go through this one.
  assert.equal((await call('/api/admin/meli/channel', 'POST', { origin:'https://tienda.test' })).status, 401);
  assert.equal((await call('/api/admin/meli/channel', 'POST', { origin:'https://ejemplo.com' }, token)).status, 403);
  // MeLi sends the browser back here: the route itself checks the administrator and redirects.
  assert.ok(passes(await call('/api/meli/callback?code=1', 'GET')));
});

test('un vendedor no puede ver ni cambiar la cuenta de Mercado Libre', async t => {
  t.mock.method(console, 'info', () => {}); t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {});
  const session = (role: 'ADMIN' | 'VENDEDOR') => signAdminToken({ email:'qa@tienda.test', userId:'qa', role });
  const seller = await session('VENDEDOR'), admin = await session('ADMIN'), own = { origin:'https://tienda.test' };
  for (const [path, method] of [['/api/admin/meli/channel','POST'], ['/api/admin/meli/orders','GET'], ['/api/meli/sync/bulk','POST'], ['/api/meli/config','GET']]) {
    assert.equal((await call(path, method, own, seller)).status, 403, path);
    assert.ok(passes(await call(path, method, own, admin)), path);
  }
  // The menu hides the page from this role, and its address does not open it either.
  assert.match((await call('/admin/meli', 'GET', {}, seller)).headers.get('location') ?? '', /forbidden=1/);
  assert.ok(passes(await call('/admin/meli', 'GET', {}, admin)));
  assert.ok(passes(await call('/admin/orders', 'GET', {}, seller)));
});
