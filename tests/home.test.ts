import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import SeasonalGlobalTheme from '../src/components/SeasonalGlobalTheme';
import { DEFAULT_SEASONAL_CAMPAIGN, DEFAULT_SHIPPING_CONFIG } from '../src/config/shippingRates';
import { CartProvider } from '../src/context/CartContext';
import { ShippingConfigProvider } from '../src/hooks/useShippingConfig';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

const part = (id: string, name: string, category: string, stock = 3) => ({
  id, slug: `pieza-${id}`, name, category, stock, brand: 'Bajaj', sku: null, description: '', tags: [], colors: [], sizes: [], price: 20_000,
  currency: 'COP', imageUrl: null, images: [`/${id}.jpg`], createdAt: new Date(0), updatedAt: new Date(0),
});
/** Like the store: the newest first, and one of the most opened parts is sold out. */
const shelf = [
  part('nuevo', 'BOBINA DE ALTA PULSAR NS200', 'electrico'),
  part('pastillas', 'PASTILLAS DE FRENO PULSAR NS200', 'frenos'),
  part('agotado', 'BOTELLA IZQUIERDA PULSAR 180', 'suspension', 0),
  part('stop', 'STOP TRASERO PULSAR 180', 'iluminacion'),
  part('guantes', 'GUANTES TALLA XL', 'accesorios'),
];
const seen = ['agotado', 'stop', 'ya-no-existe', 'guantes'];
let combos: object[] = [];
Object.assign(globalThis, { prisma: {
  product: { findMany: async () => shelf },
  combo: { findMany: async () => combos },
  pageView: { groupBy: async () => seen.map((id) => ({ path: `/products/${id}` })) },
} });
const combo = {
  id: 'c1', slug: 'kit-de-mantenimiento', name: 'KIT DE MANTENIMIENTO', description: '', price: 90_000, originalPrice: 110_000, currency: 'COP', imageUrl: '/kit.jpg',
  images: [], isActive: true, isFeatured: true, stock: 3, soldCount: 0, badge: null, expiresAt: null, createdAt: new Date(0), updatedAt: new Date(0), surpriseGift: null,
  items: [{ id: 1, productId: 'pastillas', quantity: 1, product: { ...shelf[1], price: 110_000 } }],
};

/** The home page as the server writes it on a day of the campaign or outside it. */
async function open({ christmas = true } = {}) {
  const { default: Home } = await import('../src/app/page');
  const season = { today: '2026-12-25', children: createElement(CartProvider, null, await Home()) };
  const store = { initial: { ...DEFAULT_SHIPPING_CONFIG, seasonalCampaign: { ...DEFAULT_SEASONAL_CAMPAIGN, enabled: christmas } }, children: createElement(SeasonalGlobalTheme, season) };
  return renderToString(createElement(ShippingConfigProvider, store));
}
const read = (html: string) => html.replace(/<script[^]*?<\/script>/g, '').replace(/<!-- -->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

test('la portada pregunta para qué moto es, y sus respuestas son las motos con repuestos', async () => {
  const html = await open();
  assert.deepEqual([...html.matchAll(/<h1[^>]*>([^]*?)<\/h1>/g)].map(([, title]) => title), ['¿Para qué moto es el repuesto?']);
  const answers = [...html.matchAll(/href="\/repuestos\/([^"]+)"[^>]*>([^]*?)<\/a>/g)].map(([, slug, text]) => [slug, read(text).trim()]);
  assert.deepEqual(answers, [['pulsar-ns200', 'Pulsar NS200 2 repuestos'], ['pulsar-180', 'Pulsar 180 2 repuestos']]);
  assert.match(html, /href="\/products"/);
});

test('primero va lo que más abren y se puede comprar, y lo más nuevo completa la lista', async () => {
  const { getMostSeenForHome } = await import('../src/lib/seo/queries');
  assert.deepEqual((await getMostSeenForHome(4)).map(({ id }) => id), ['stop', 'guantes', 'nuevo', 'pastillas']);
  assert.deepEqual((await getMostSeenForHome(1)).map(({ id }) => id), ['stop']);
});

test('cada tipo de repuesto abre su sección', async () => {
  const types = [...(await open()).matchAll(/href="\/products\/category\/([^"]+)"/g)].map(([, type]) => type);
  assert.deepEqual(types.sort(), ['accesorios', 'electrico', 'frenos', 'iluminacion', 'suspension']);
});

test('la portada solo dice lo que es cierto, y no repite el buscador de arriba', async () => {
  const html = await open();
  assert.doesNotMatch(read(html), /5\.?000|10 años|mismo día|garantizad|top ventas|todas las marcas|stock permanente/i);
  assert.doesNotMatch(html, /<input/);
});

test('solo se descarga al abrir la foto de la temporada', async () => {
  const lazy = (html: string) => Object.fromEntries([...html.matchAll(/<img[^>]*>/g)].map(String)
    .flatMap((img) => { const name = img.match(/navidad-taller|mostrador/)?.[0]; return name ? [[name, img.includes('loading="lazy"')]] : []; }));
  assert.deepEqual(lazy(await open({ christmas: true })), { 'navidad-taller': false, mostrador: true });
  assert.deepEqual(lazy(await open({ christmas: false })), { 'navidad-taller': true, mostrador: false });
});

test('los combos salen cuando hay, con el botón que se escribe en el panel durante la campaña', async (t) => {
  t.after(() => { combos = []; });
  assert.doesNotMatch(await open(), /id="combos"/);
  combos = [combo];
  assert.match(await open({ christmas: true }), /<a[^>]*href="\/combos"[^>]*>Ver combos navideños/);
  assert.match(await open({ christmas: false }), /<a[^>]*href="\/combos"[^>]*>Ver todos/);
});

test('la portada deja para después los bloques que no se ven al abrir', async (t) => {
  t.after(() => { combos = []; });
  combos = [combo];
  const html = await open();
  for (const block of ['vistos', 'tipos', 'combos', 'taller']) {
    assert.match(html, new RegExp(`<section[^>]*id="${block}"[^>]*class="[^"]*deferred-block`), `${block} se calcula al abrir aunque no se vea`);
  }
});
