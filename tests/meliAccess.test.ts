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
  assert.equal((await call('/api/meli/sync/p1', 'POST', { origin:'https://tienda.test' })).status, 401);
  // In production the admin cookie travels with requests from other sites.
  assert.equal((await call('/api/meli/sync/p1', 'POST', { origin:'https://ejemplo.com' }, token)).status, 403);
  assert.equal((await call('/api/meli/sync/p1', 'POST', {}, token)).status, 403);
  assert.ok(passes(await call('/api/meli/sync/p1', 'POST', { origin:'https://tienda.test' }, token)));
  assert.ok(passes(await call('/api/meli/status', 'GET', {}, token)));
  // Moving sections, publishing and linking all go through this one.
  assert.equal((await call('/api/admin/meli/channel', 'POST', { origin:'https://tienda.test' })).status, 401);
  assert.equal((await call('/api/admin/meli/channel', 'POST', { origin:'https://ejemplo.com' }, token)).status, 403);
  // MeLi sends the browser back here: the route itself checks the administrator and redirects.
  assert.ok(passes(await call('/api/meli/callback?code=1', 'GET')));
});

test('un enlace del panel que se abre sin sesión lleva a entrar, y después al mismo sitio', async t => {
  t.mock.method(console, 'info', () => {}); t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {});
  const opened = { 'sec-fetch-mode':'navigate', referer:'https://tienda.test/admin/meli?ver=ajustes' };
  const goes = async (headers: Record<string, string>, token?: string) => (await call('/api/meli/auth', 'GET', headers, token)).headers.get('location');
  assert.equal(await goes(opened), 'https://tienda.test/admin/login?volver=%2Fadmin%2Fmeli%3Fver%3Dajustes');
  assert.equal(await goes({ ...opened, referer:'https://ejemplo.com/admin/meli' }), 'https://tienda.test/admin/login');
  assert.equal(await goes({ 'sec-fetch-mode':'navigate' }), 'https://tienda.test/admin/login');
  assert.equal(await goes(opened, await signAdminToken({ email:'qa@tienda.test', userId:'qa', role:'VENDEDOR' })), 'https://tienda.test/admin?forbidden=1');
  // What a screen asks for keeps its answer.
  assert.equal(await goes({ 'sec-fetch-mode':'cors' }), null);
});

test('sin los datos de la aplicación, conectar explica qué falta en el panel', async t => {
  t.mock.method(console, 'error', () => {});
  const { GET } = await import('../src/app/api/meli/auth/route');
  const { MELI_APP_ID, MELI_REDIRECT_URI } = process.env;
  t.after(() => { for (const [name, value] of Object.entries({ MELI_APP_ID, MELI_REDIRECT_URI })) if (value === undefined) delete process.env[name]; else process.env[name] = value; });
  const token = await signAdminToken({ email:'qa@tienda.test', userId:'qa', role:'ADMIN' });
  const connect = async () => (await GET(new NextRequest('https://tienda.test/api/meli/auth', { headers:{ cookie:`${COOKIE_NAME}=${token}` } }))).headers.get('location') ?? '';
  delete process.env.MELI_APP_ID;
  assert.equal(await connect(), 'https://tienda.test/admin/meli?error=not_configured');
  Object.assign(process.env, { MELI_APP_ID:'app', MELI_REDIRECT_URI:'https://tienda.test/api/meli/callback' });
  assert.match(await connect(), /^https:\/\/auth\.mercadolibre/);
});

test('un vendedor no puede ver ni cambiar la cuenta de Mercado Libre', async t => {
  t.mock.method(console, 'info', () => {}); t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {});
  const session = (role: 'ADMIN' | 'VENDEDOR') => signAdminToken({ email:'qa@tienda.test', userId:'qa', role });
  const seller = await session('VENDEDOR'), admin = await session('ADMIN'), own = { origin:'https://tienda.test' };
  for (const [path, method] of [['/api/admin/meli/channel','POST'], ['/api/admin/meli/orders','GET'], ['/api/meli/sync/p1','POST'], ['/api/meli/config','GET']]) {
    assert.equal((await call(path, method, own, seller)).status, 403, path);
    assert.ok(passes(await call(path, method, own, admin)), path);
  }
  // The menu hides the page from this role, and its address does not open it either.
  assert.match((await call('/admin/meli', 'GET', {}, seller)).headers.get('location') ?? '', /forbidden=1/);
  assert.ok(passes(await call('/admin/meli', 'GET', {}, admin)));
  assert.ok(passes(await call('/admin/orders', 'GET', {}, seller)));
});
