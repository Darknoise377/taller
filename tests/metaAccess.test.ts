import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { config, middleware } from '../src/middleware';
import { signAdminToken } from '../src/lib/auth/jwt';
import { COOKIE_NAME } from '../src/config/admin';
import { metaConnectionError } from '../src/lib/meta/oauthState';

const SITE = 'https://tienda.test';
const session = (role: 'ADMIN' | 'VENDEDOR') => signAdminToken({ email: 'qa@tienda.test', userId: 'qa', role });
const request = (path: string, method = 'GET', cookie = '', headers: Record<string, string> = {}) =>
  new NextRequest(SITE + path, { method, headers: { host: 'tienda.test', ...headers, ...(cookie && { cookie }) } });
const passes = (response: Response) => response.headers.get('x-middleware-next') === '1';
const quiet = (t: TestContext) => { for (const level of ['info', 'log', 'warn', 'error'] as const) t.mock.method(console, level, () => {}); };

// Anything the routes try to read, save or send is noted here.
const touched: string[] = [];
const saved: Record<string, unknown>[] = [];
Object.assign(globalThis, { prisma: new Proxy({}, { get: (_, model) => new Proxy({}, { get: (_model, action) => async (input: Record<string, unknown>) => {
  touched.push(`${String(model)}.${String(action)}`); saved.push(input); return model === 'metaToken' && action === 'findUnique' ? { pageId: '77' } : null;
} }) }) });

test('las conexiones de Facebook e Instagram exigen una sesión de administrador', async t => {
  quiet(t);
  const own = { origin: SITE }, admin = `${COOKIE_NAME}=${await session('ADMIN')}`, seller = `${COOKIE_NAME}=${await session('VENDEDOR')}`;
  assert.ok(config.matcher.includes('/api/meta/:path*'));
  for (const [path, method] of [['/api/meta/publish', 'POST'], ['/api/meta/publish', 'GET'], ['/api/meta/oauth/disconnect', 'POST'], ['/api/meta/oauth/manual', 'POST'], ['/api/meta/status', 'GET'], ['/api/meta/oauth/login', 'GET']]) {
    assert.equal((await middleware(request(path, method, '', own))).status, 401, `${path} sin sesión`);
    assert.equal((await middleware(request(path, method, seller, own))).status, 403, `${path} con un vendedor`);
    assert.ok(passes(await middleware(request(path, method, admin, own))), `${path} con un administrador`);
  }
  // The panel cookie travels with requests from other sites.
  assert.equal((await middleware(request('/api/meta/publish', 'POST', admin, { origin: 'https://ejemplo.com' }))).status, 403);
  // Facebook sends the browser back here: the route itself checks the administrator and redirects.
  assert.ok(passes(await middleware(request('/api/meta/oauth/callback?code=1'))));
  // The menu hides the page from sellers, and its address does not open it either.
  assert.match((await middleware(request('/admin/meta', 'GET', seller))).headers.get('location') ?? '', /forbidden=1/);
  assert.ok(passes(await middleware(request('/admin/meta', 'GET', admin))));
});

test('ninguna ruta de Facebook trabaja sin sesión aunque se llame directamente', async t => {
  quiet(t);
  t.mock.method(globalThis, 'fetch', async () => { touched.push('fetch'); return Response.json({}); });
  process.env.META_APP_ID = 'app'; process.env.META_APP_SECRET = 'secreto'; process.env.META_PAGE_TOKEN = 'pagina';
  const routes = {
    publish: await import('../src/app/api/meta/publish/route'), status: await import('../src/app/api/meta/status/route'),
    insights: await import('../src/app/api/meta/insights/route'), posts: await import('../src/app/api/meta/posts/route'),
    caption: await import('../src/app/api/meta/generate-caption/route'), manual: await import('../src/app/api/meta/oauth/manual/route'),
    disconnect: await import('../src/app/api/meta/oauth/disconnect/route'), login: await import('../src/app/api/meta/oauth/login/route'),
  };
  const body = JSON.stringify({ storeId: 'default', postId: 'p1', caption: 'Texto', mediaUrls: ['https://ejemplo.com/a.jpg'], platform: 'FACEBOOK', pageAccessToken: 'ajeno', pageId: '1', name: 'Pieza' });
  touched.length = 0;
  for (const [name, route] of Object.entries(routes)) for (const [method, handler] of Object.entries(route)) {
    if (!['GET', 'POST', 'PUT'].includes(method)) continue;
    const call = new NextRequest(`${SITE}/api/meta/${name}?storeId=default&postId=p1`, { method, ...(method !== 'GET' && { body, headers: { 'content-type': 'application/json' } }) });
    const response = await (handler as (req: NextRequest) => Promise<Response>)(call);
    assert.equal(response.status, 401, `${method} ${name}`);
  }
  assert.deepEqual(touched, []);
});

test('la conexión con Facebook solo termina en el navegador del administrador que la empezó', async t => {
  quiet(t);
  process.env.META_APP_ID = 'app'; process.env.META_APP_SECRET = 'secreto';
  const { GET: login } = await import('../src/app/api/meta/oauth/login/route');
  const { GET: callback } = await import('../src/app/api/meta/oauth/callback/route');
  const admin = `${COOKIE_NAME}=${await session('ADMIN')}`;
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    touched.push('fetch');
    return Response.json(String(input).includes('/me/accounts')
      ? { data: [{ id: '55', access_token: 'token-de-otra', name: 'Otra página' }, { id: '77', access_token: 'token-de-pagina', name: 'Tienda' }] }
      : { access_token: 'token', expires_in: 60 });
  });

  const start = await login(request('/api/meta/oauth/login?storeId=default', 'GET', admin));
  const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
  const pending = (start.headers.get('set-cookie') ?? '').split(';')[0];
  assert.match(pending, /^meta_oauth_state=/, 'el navegador guarda el código de esta conexión');
  const back = (value: string, cookie: string) => callback(request(`/api/meta/oauth/callback?code=ajeno&state=${encodeURIComponent(value)}`, 'GET', cookie));
  const again = await login(request('/api/meta/oauth/login?storeId=default', 'GET', admin));
  assert.notEqual(new URL(again.headers.get('location')!).searchParams.get('state'), state, 'cada intento lleva su propio código');

  touched.length = 0;
  const forged = JSON.stringify({ storeId: 'default' });
  for (const [name, value, cookie] of [['sin código guardado', state, admin], ['código inventado', forged, `${admin}; ${pending}`], ['sin sesión', state, pending], ['nada guardado ni enviado', '', admin]]) {
    const response = await back(value, cookie);
    assert.match(response.headers.get('location') ?? '', /^https:\/\/tienda\.test\/admin\/meta\?meta_error=/, name);
  }
  assert.deepEqual([...touched], [], 'ningún intento ajeno llega a Facebook ni cambia la conexión');

  const done = await back(state, `${admin}; ${pending}`);
  assert.equal(done.headers.get('location'), `${SITE}/admin/meta?meta_success=connected`);
  assert.deepEqual((saved.at(-1) as { where: unknown }).where, { storeId: 'default' });
  assert.equal((saved.at(-1) as { update: { pageId: string } }).update.pageId, '77', 'sigue la página que ya estaba conectada');
  assert.ok(touched.includes('metaToken.upsert'));
});

test('sin los datos de la aplicación, conectar Facebook explica qué falta en el panel', async t => {
  quiet(t);
  const { META_APP_ID } = process.env;
  t.after(() => { process.env.META_APP_ID = META_APP_ID; });
  process.env.META_APP_ID = '';
  const { GET: login } = await import('../src/app/api/meta/oauth/login/route'), { GET: callback } = await import('../src/app/api/meta/oauth/callback/route');
  const admin = `${COOKIE_NAME}=${await session('ADMIN')}`, state = JSON.stringify({ storeId: 'default', code: 'a' });
  assert.equal((await login(request('/api/meta/oauth/login?storeId=default', 'GET', admin))).headers.get('location'), `${SITE}/admin/meta?meta_error=not_configured`);
  const back = await callback(request(`/api/meta/oauth/callback?code=c&state=${encodeURIComponent(state)}`, 'GET', `${admin}; meta_oauth_state=${encodeURIComponent(state)}`));
  assert.equal(back.headers.get('location'), `${SITE}/admin/meta?meta_error=not_configured`);
  assert.match(metaConnectionError('not_configured'), /aplicación de Facebook/);
});

test('el panel explica por qué no se conectó Facebook sin repetir el texto de la dirección', () => {
  assert.match(metaConnectionError('state_mismatch'), /otro navegador/);
  for (const reason of ['<img src=x onerror=alert(1)>', 'constructor', '']) {
    assert.equal(metaConnectionError(reason), 'No se pudo completar la conexión con Facebook. Inténtalo de nuevo.', reason);
  }
});
