import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { middleware } from '../src/middleware';
import { signAdminToken } from '../src/lib/auth/jwt';
import { COOKIE_NAME } from '../src/config/admin';
import { ADMIN_SCREENS, screenFor } from '../src/config/adminMenu';
import type { AdminRole } from '../src/types/auth';

const SITE = 'https://tienda.test';
const session = async (role: AdminRole) => `${COOKIE_NAME}=${await signAdminToken({ email: 'qa@tienda.test', userId: 'qa', role })}`;
const request = (path: string, cookie = '', method = 'GET') => new NextRequest(SITE + path, { method, headers: { host: 'tienda.test', origin: SITE, ...(cookie && { cookie }) } });
const quiet = (t: TestContext) => { for (const level of ['info', 'log', 'warn', 'error'] as const) t.mock.method(console, level, () => {}); };
const passes = (response: Response) => response.headers.get('x-middleware-next') === '1';
const RANK = { VENDEDOR: 1, ADMIN: 2, SUPERADMIN: 3 };

// The tables answer that they are empty.
Object.assign(globalThis, { prisma: new Proxy({}, { get: () => ({ findMany: async () => [], findUnique: async () => null, findFirst: async () => null, groupBy: async () => [], count: async () => 0 }) }) });

test('cada rol abre las pantallas de su menú y ninguna más, aunque escriba la dirección', async (t) => {
  quiet(t);
  for (const role of ['VENDEDOR', 'ADMIN', 'SUPERADMIN'] as const) {
    const cookie = await session(role);
    for (const { href, role: needed } of ADMIN_SCREENS) for (const path of href === '/admin' ? [href] : [href, `${href}/algo`]) {
      const response = await middleware(request(path, cookie));
      assert.equal(passes(response), RANK[role] >= RANK[needed], `${role} en ${path}`);
      if (!passes(response)) assert.match(response.headers.get('location') ?? '', /\/admin\?forbidden=1$/);
    }
  }
});

test('sin sesión se pide entrar y después se vuelve a la pantalla que se buscaba', async (t) => {
  quiet(t);
  const { afterLogin } = await import('../src/config/adminMenu');
  const sent = async (path: string) => new URL((await middleware(request(path))).headers.get('location') ?? '', SITE);
  const login = await sent('/admin/orders?ver=despachar');
  assert.equal(login.pathname, '/admin/login');
  assert.equal(afterLogin(login.search), '/admin/orders?ver=despachar');
  assert.equal((await sent('/admin')).search, '');
  // Nobody uses the login to take the owner somewhere else.
  for (const next of ['https://otra.test/admin', '//otra.test/admin', '/admin/../cuenta', '/adminotra', '/admin/login', '/admin\\otra', '']) assert.equal(afterLogin(`?volver=${encodeURIComponent(next)}`), '/admin', next);
});

test('un vendedor tampoco llega a los datos de esas pantallas', async (t) => {
  quiet(t);
  const seller = await session('VENDEDOR'), admin = await session('ADMIN');
  for (const path of ['/api/admin/combos', '/api/admin/combos/1', '/api/admin/flash-sales', '/api/admin/store-settings', '/api/admin/chat-analytics', '/api/admin/statistics']) {
    assert.equal((await middleware(request(path, seller))).status, 403, path);
    assert.ok(passes(await middleware(request(path, admin))), path);
  }
  for (const path of ['/api/admin/stats', '/api/admin/products', '/api/orders']) assert.ok(passes(await middleware(request(path, seller))), path);
  // What the panel shows is this answer, so it is written for a person.
  const told = async (path: string, cookie?: string) => (await (await middleware(request(path, cookie))).json()).error;
  assert.equal(await told('/api/admin/meli/orders', seller), 'Tu usuario no puede hacer esto. Pídeselo a un administrador.');
  assert.equal(await told('/api/admin/meli/orders'), 'Tu sesión terminó. Vuelve a entrar al panel.');
});

test('las estadísticas exigen un administrador aunque se llame directamente a la ruta', async (t) => {
  quiet(t);
  const { GET } = await import('../src/app/api/admin/statistics/route');
  assert.equal((await GET(request('/api/admin/statistics'))).status, 401);
  assert.equal((await GET(request('/api/admin/statistics', await session('VENDEDOR')))).status, 403);
  const response = await GET(request('/api/admin/statistics?dias=30', await session('ADMIN')));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control') ?? '', /no-store/);
  assert.equal((await response.json()).period.days, 30);
});

test('el Inicio exige sesión y al menú le basta la cuenta de pedidos', async (t) => {
  quiet(t);
  const { GET } = await import('../src/app/api/admin/stats/route');
  assert.equal((await GET(request('/api/admin/stats'))).status, 401);
  assert.deepEqual(await (await GET(request('/api/admin/stats?view=badges', await session('VENDEDOR')))).json(), { orders: 0 });
  assert.deepEqual((await (await GET(request('/api/admin/stats', await session('ADMIN')))).json()).tasks, []);
});

test('la dirección abierta señala su pantalla en el menú', () => {
  assert.equal(screenFor('/admin')?.label, 'Inicio');
  assert.equal(screenFor('/admin/meli')?.label, 'Mercado Libre');
  assert.equal(screenFor('/admin/meta')?.label, 'Redes sociales');
  assert.equal(screenFor('/admin/orders/123')?.label, 'Pedidos');
  assert.equal(screenFor('/admin/login'), undefined);
});

test('la sesión del panel no acompaña lo que pida otra página web', async (t) => {
  quiet(t);
  const before = process.env.NODE_ENV;
  t.after(() => Object.assign(process.env, { NODE_ENV: before }));
  Object.assign(process.env, { NODE_ENV: 'production' });
  const response = await middleware(request('/api/admin/stats', `${COOKIE_NAME}=vencida`));
  assert.match(response.headers.get('set-cookie') ?? '', /samesite=lax/i);
});
