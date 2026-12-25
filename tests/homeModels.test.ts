import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
// Loaded here and not with import(): on Node 20 that gives a second copy, and the page would not see what this one provides.
import { CartProvider } from '../src/context/CartContext';
import { searchProducts } from '../src/lib/search/productSearch';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

const part = (id: string, name: string, category: string, ...images: string[]) => ({
  id, slug: id, name, category, brand: 'Bajaj', sku: null, description: '', tags: [], colors: [], sizes: [], price: 20_000, currency: 'COP',
  stock: 3, imageUrl: null, images, createdAt: new Date(0), updatedAt: new Date(0),
});
/** Like the store: parts for Bajaj motorcycles, one that fits several, one sold out, two saved without a photo and none for Discover. */
const shelf = [
  part('filtro', 'Filtro de gasolina Pulsar NS200 NS160 Dominar', 'filtros', '/filtro.jpg'),
  { ...part('bobina', 'Bobina de alta Pulsar NS200', 'electrico', '/bobina.jpg'), stock: 0 },
  part('relay', 'Relay de arranque Pulsar NS200', 'electrico', '/relay.jpg'),
  part('farola', 'Farola Pulsar NS160', 'iluminacion', '/farola.jpg'),
  { ...part('guaya', 'Guaya de clutch Pulsar 180', 'accesorios'), imageUrl: '' },
  part('pedal', 'Pedal de cambios Pulsar 180', 'accesorios', '/pedal.jpg'),
  part('bomba', 'Bomba de aceite Boxer CT', 'motor'),
];
let down = false;
Object.assign(globalThis, { prisma: {
  product: { findMany: async ({ where }: { where?: { id?: { in: string[] } } } = {}) => {
    if (down) throw new Error('la base no responde');
    return shelf.filter(({ id }) => where?.id?.in.includes(id) ?? true);
  } },
  combo: { findMany: async () => [] },
} });

/** What the catalogue finds when somebody opens each search link of the page. */
const searches = (html: string) => [...html.matchAll(/href="\/products\?q=([^"]+)"/g)]
  .map(([, query]) => decodeURIComponent(query))
  .map(query => ({ query, ...searchProducts(shelf, query) }));

/** The page of a motorcycle, as the server writes it. */
const open = async (modelo: string) => {
  const { default: ModelPage } = await import('../src/app/repuestos/[modelo]/page');
  return renderToString(createElement(CartProvider, null, await ModelPage({ params: Promise.resolve({ modelo }) })));
};
/** The parts that a page shows, in its order. */
const parts = (html: string) => [...new Set([...html.matchAll(/href="\/products\/([^"]+)"/g)].map(([, slug]) => slug))];
/** The motorcycles that a page links to. */
const models = (html: string) => [...html.matchAll(/href="\/repuestos\/([^"]+)"/g)].map(([, slug]) => slug);

test('la portada enseña las motos que tienen repuestos, con una foto distinta mientras haya', async () => {
  const { getModelsForHome } = await import('../src/lib/seo/queries');
  assert.deepEqual(await getModelsForHome(), [
    { slug: 'pulsar-ns200', name: 'Pulsar NS200', count: 3, image: '/filtro.jpg' },
    { slug: 'pulsar-180', name: 'Pulsar 180', count: 2, image: '/pedal.jpg' },
    { slug: 'dominar', name: 'Dominar', count: 1, image: '/filtro.jpg' },
    { slug: 'boxer', name: 'Boxer', count: 1, image: undefined },
    { slug: 'pulsar-ns160', name: 'Pulsar NS160', count: 2, image: '/farola.jpg' },
  ]);
});

test('cada moto de la portada abre una página con los repuestos que anuncia', async () => {
  const { getModelsForHome } = await import('../src/lib/seo/queries');
  const { default: ModelsStrip } = await import('../src/components/home/ModelsStrip');
  const html = renderToString(createElement(ModelsStrip, { models: await getModelsForHome() }));
  const announced = [...html.replace(/<[^>]*>/g, ' ').matchAll(/(\d+)\s+repuestos?\b/g)].map(([, count]) => Number(count));
  assert.deepEqual(models(html), ['pulsar-ns200', 'pulsar-180', 'dominar', 'boxer', 'pulsar-ns160']);
  assert.deepEqual(await Promise.all(models(html).map(async modelo => parts(await open(modelo)).length)), announced);
  assert.equal(renderToString(createElement(ModelsStrip, { models: [] })), '');
});

test('la página de una moto junta los repuestos por tipo y deja los agotados al final', async () => {
  const html = await open('pulsar-ns200');
  assert.match(html, /<h1[^>]*>Repuestos para (<!-- -->)?Pulsar NS200<\/h1>/);
  assert.deepEqual(parts(html), ['relay', 'bobina', 'filtro']);
  const index = [...html.matchAll(/href="#([^"]+)"[^>]*>([^<]+)/g)].map(([, id, label]) => [id, label.trim()]);
  assert.deepEqual(index, [['electrico', 'Sistema eléctrico'], ['filtros', 'Filtros']]);
  for (const [id, label] of index) assert.match(html, new RegExp(`id="${id}"[^]*?<h2[^>]*>${label}`), id);
  // Google and screen readers would read a name and its number together as «Pulsar 1802».
  const text = html.replace(/<[^>]*>/g, '');
  assert.deepEqual([...text.matchAll(/Sistema eléctrico ?\d/g)].map(String), ['Sistema eléctrico 2', 'Sistema eléctrico 2']);
  assert.match(text, /Pulsar 180 2/);
});

test('quien no ve su repuesto lo busca para su moto, pregunta por WhatsApp o mira otra moto', async () => {
  const html = await open('boxer');
  assert.match(html, /<form[^>]* action="\/products"/);
  assert.match(html, /name="model" value="Boxer"/);
  assert.match(html, /wa\.me\/573015271104\?text=[^"]*Boxer/);
  assert.deepEqual(models(html), ['pulsar-ns200', 'pulsar-180', 'dominar', 'pulsar-ns160']);
});

test('una moto sin repuestos, o que la tienda no trabaja, no tiene página', async () => {
  for (const modelo of ['discover', 'ktm-duke-200', 'Pulsar-NS200']) await assert.rejects(open(modelo), /NEXT_HTTP_ERROR_FALLBACK;404/, modelo);
});

test('si la base no responde, la página guardada no se cambia por una vacía', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.after(() => { down = false; });
  down = true;
  await assert.rejects(open('pulsar-ns200'), /la base no responde/);
});

test('Google recibe cada moto con su título, su dirección y una foto', async () => {
  const { generateMetadata } = await import('../src/app/repuestos/[modelo]/page');
  const about = await generateMetadata({ params: Promise.resolve({ modelo: 'pulsar-ns200' }) });
  assert.equal(about.title, 'Repuestos para Pulsar NS200');
  assert.equal(about.alternates?.canonical, '/repuestos/pulsar-ns200');
  assert.match(String(about.description), /^Repuestos para Pulsar NS200.* sistema eléctrico y filtros/);
  assert.deepEqual(about.openGraph?.images, [{ url: '/relay.jpg', alt: 'Repuestos para Pulsar NS200' }]);
});

test('Google puede entrar a las páginas de las motos y las encuentra en el mapa', async () => {
  const { default: robots } = await import('../src/app/robots');
  const { default: sitemap } = await import('../src/app/sitemap');
  const listed = (await sitemap()).map(({ url }) => new URL(url).pathname).filter(path => path.startsWith('/repuestos'));
  assert.deepEqual(listed, ['/repuestos/pulsar-ns200', '/repuestos/pulsar-180', '/repuestos/dominar', '/repuestos/boxer', '/repuestos/pulsar-ns160']);
  const closed = [robots().rules].flat().flatMap(({ disallow }) => disallow ?? []);
  assert.deepEqual(listed.filter(path => closed.some(start => path.startsWith(start))), []);
});

test('los accesos rápidos de la portada no llevan a marcas sin repuestos', async () => {
  const { default: QuickFilters } = await import('../src/components/home/QuickFilters');
  const found = searches(renderToString(createElement(QuickFilters)));
  assert.equal(found.length, 4);
  assert.deepEqual(found.filter(({ exact }) => !exact).map(({ query }) => query), []);
});

test('los ejemplos que ponen los buscadores son motos con repuestos', () => {
  const examples = ['src/components/home/InstantSearch.tsx', 'src/app/products/products-client.tsx']
    .flatMap(file => [...readFileSync(file, 'utf8').matchAll(/placeholder="[^"]*ej\. ([^)"]+)/g)])
    .flatMap(([, names]) => names.split(', '));
  assert.ok(examples.length >= 3);
  assert.deepEqual(examples.filter(name => !searchProducts(shelf, name).exact), []);
});
