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
  // MeLi sends the browser back here: the route itself checks the administrator and redirects.
  assert.ok(passes(await call('/api/meli/callback?code=1', 'GET')));
});
