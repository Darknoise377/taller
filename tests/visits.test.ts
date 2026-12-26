import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { COOKIE_NAME } from '../src/config/admin';

type Saved = { path?: string; label?: string | null; query?: string; results?: number };
const saved: Saved[] = [], sent: { path: string; label?: string }[] = [];
const keep = async ({ data }: { data: Saved }) => { saved.push(data); };
Object.assign(globalThis, { prisma: { pageView: { create: keep }, searchLog: { create: keep } } });

const browser = (storage: Partial<Storage>, deliver = true) => {
  Object.defineProperty(globalThis, 'sessionStorage', { value: storage, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { sendBeacon: (_: string, body: Blob) => { if (deliver) void body.text().then((text) => sent.push(JSON.parse(text))); return deliver; } } });
};
const memory = () => { const kept = new Map<string, string>(); return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } }; };
const told = async () => { await new Promise((done) => setTimeout(done, 5)); return sent.map(({ path }) => path); };
test.beforeEach(() => { saved.length = 0; sent.length = 0; });

const NOON = Date.parse('2026-12-10T17:00:00Z'), MINUTE = 60_000;

test('cada paso de una visita se cuenta una sola vez, y la visita siempre va primero', async () => {
  const { countStep } = await import('../src/lib/store/visits');
  browser(memory());
  countStep('repuesto', NOON);
  countStep('visita', NOON);
  countStep('repuesto', NOON + MINUTE);
  countStep('carrito', NOON + 2 * MINUTE);
  countStep('carrito', NOON + 3 * MINUTE);
  assert.deepEqual(await told(), ['/visita', '/repuesto', '/carrito']);
});

test('volver a la misma pestaña media hora después es otra visita', async () => {
  const { countStep } = await import('../src/lib/store/visits');
  browser(memory());
  countStep('visita', NOON);
  countStep('visita', NOON + 29 * MINUTE);
  countStep('visita', NOON + 58 * MINUTE);
  assert.deepEqual(await told(), ['/visita']);
  countStep('whatsapp', NOON + 90 * MINUTE);
  assert.deepEqual(await told(), ['/visita', '/visita', '/whatsapp']);
});

test('un navegador que no guarda nada no cuenta cada página como otra visita', async () => {
  const { countStep } = await import('../src/lib/store/visits');
  browser({ getItem: () => { throw new Error('bloqueado'); } });
  countStep('visita', NOON);
  assert.deepEqual(await told(), []);
});

test('solo los enlaces de WhatsApp cuentan como contacto', async () => {
  const { isContact } = await import('../src/lib/store/visits');
  const inside = (href: string) => ({ closest: (selector: string) => selector === 'a[href^="https://wa.me"]' && href.startsWith('https://wa.me') ? {} : null }) as unknown as EventTarget;
  assert.equal(isContact(inside('https://wa.me/573015271104?text=Hola')), true);
  assert.equal(isContact(inside('/products/filtro')), false);
  assert.equal(isContact(null), false);
});

const PHONE = 'Mozilla/5.0 (Linux; Android 15; CUBOT P80) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
async function post(what: 'pageview' | 'search', body: unknown, headers: Record<string, string> = {}) {
  const { POST } = what === 'search' ? await import('../src/app/api/analytics/search/route') : await import('../src/app/api/analytics/pageview/route');
  return (await POST(new NextRequest(`https://tienda.test/api/analytics/${what}`, { method: 'POST', headers: { 'user-agent': PHONE, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }))).status;
}

test('el servidor guarda lo que abre una persona, sin saber quién es', async () => {
  await post('pageview', { path: '/visita' });
  await post('pageview', { path: '/products/filtro-aceite', label: 'Filtro de aceite' });
  await post('search', { query: '  Filtro NS200 ', results: 3 });
  assert.deepEqual(saved, [{ path: '/visita', label: null }, { path: '/products/filtro-aceite', label: 'Filtro de aceite' }, { query: 'filtro ns200', results: 3 }]);
});

test('ni los robots ni quien entra al panel cuentan como visita', async () => {
  for (const agent of ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'facebookexternalhit/1.1', 'Mozilla/5.0 HeadlessChrome/143.0.0.0 Safari/537.36', '']) {
    await post('pageview', { path: '/visita' }, { 'user-agent': agent });
    await post('search', { query: 'filtro', results: 1 }, { 'user-agent': agent });
  }
  await post('pageview', { path: '/visita' }, { cookie: `${COOKIE_NAME}=algo` });
  await post('search', { query: 'filtro', results: 1 }, { cookie: `${COOKIE_NAME}=algo` });
  assert.deepEqual(saved, []);
});

// Without its shared counter the store lets five requests a minute through, and a visit lost its last steps.
test('una visita larga se cuenta entera, y quien abusa deja de contar', async (t) => {
  const { NODE_ENV } = process.env, set = (value?: string) => Object.assign(process.env, { NODE_ENV: value });
  t.mock.method(console, 'error', () => {});
  t.after(() => set(NODE_ENV));
  set('production');
  const from = { 'x-forwarded-for': '10.1.1.1' };
  for (let opened = 0; opened < 30; opened++) await post('pageview', { path: `/products/repuesto-${opened}` }, from);
  assert.equal(saved.length, 30);
  for (let opened = 0; opened < 200; opened++) await post('pageview', { path: '/visita' }, from);
  assert.equal(saved.length, 120);
});

test('el servidor no guarda lo que la tienda no cuenta', async () => {
  for (const path of ['/admin/orders', 'https://otra.test/visita', `/products/${'a'.repeat(300)}`, '', 7]) assert.equal(await post('pageview', { path }), 400, String(path).slice(0, 40));
  assert.equal(await post('pageview', 'esto no es JSON'), 400);
  assert.equal(await post('search', { query: 'a', results: 3 }), 400);
  assert.equal(await post('search', { query: 'a'.repeat(300), results: 3 }), 400);
  assert.deepEqual(saved, []);
});

test('un nombre larguísimo se guarda recortado', async () => {
  await post('pageview', { path: '/combos/kit', label: 'x'.repeat(500) });
  assert.deepEqual(saved.map(({ label }) => label?.length), [200]);
});
