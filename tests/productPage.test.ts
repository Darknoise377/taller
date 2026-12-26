import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { CartProvider } from '../src/context/CartContext';
import { CustomerAuthProvider } from '../src/context/CustomerAuthContext';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

const part = (id: string, name: string, category: string, more: Record<string, unknown> = {}) => ({
  id, slug: id, name, category, brand: 'BAJAJ', sku: null, description: 'Pieza para tu moto.', tags: [], colors: [], sizes: [] as string[], price: 100_000, currency: 'COP',
  stock: 8, imageUrl: null, images: [`/${id}.jpg`], videoUrl: null, diagramNumber: null, createdAt: new Date(0), updatedAt: new Date(0), ...more,
});
const shelf = [
  part('disco', 'DISCO FRENO DELANTERO PULSAR 200 NS CON ABS', 'frenos', { sizes: ['Bajaj Pulsar 200 NS', 'Pulsar NS200', '300 ML '], sku: 'JL541211' }),
  part('pastillas', 'PASTILLAS FRENO PULSAR NS200', 'frenos'),
  part('bomba', 'BOMBA FRENO PULSAR NS200', 'frenos', { stock: 0 }),
  part('filtro', 'FILTRO DE ACEITE PULSAR NS200', 'filtros'),
  part('kit', 'KIT ARRASTRE BOXER CT 100', 'transmision', { stock: 1 }),
  part('aceite', 'ACEITE MOTUL 7100 20W50', 'aceites_lubricantes', { sizes: ['Motos 4 tiempos', '1 Litro'], brand: 'MOTUL', price: 45_000, stock: 3 }),
  part('bateria', 'BATERÍA MOTOBATT', 'electrico', { sizes: Array.from({ length: 51 }, (_, index) => `Moto ${index + 1}00`), colors: ['AMARILLO'], stock: 0 }),
];
let offers: object[] = [];
let reviews: { id: number; rating: number; comment: string; author: string; createdAt: Date; verifiedPurchase: boolean }[] = [];
Object.assign(globalThis, { prisma: {
  flashSale: { findMany: async () => offers },
  product: {
    findUnique: async ({ where }: { where: { id?: string; slug?: string } }) => shelf.find(({ id }) => id === (where.slug ?? where.id)) ?? null,
    findMany: async ({ where = {} }: { where?: { id?: { in: string[] }; category?: string } } = {}) =>
      shelf.filter(item => (where.id?.in?.includes(item.id) ?? true) && (!where.category || item.category === where.category)),
    count: async () => shelf.length,
  },
  review: {
    aggregate: async () => ({ _avg: { rating: reviews.length ? reviews.reduce((sum, { rating }) => sum + rating, 0) / reviews.length : null }, _count: { id: reviews.length } }),
    findMany: async () => reviews,
  },
} });

/** The page of a part, as the server writes it. */
const open = async (id: string) => {
  const { default: ProductPage } = await import('../src/app/products/[id]/page');
  return renderToString(createElement(AppRouterContext.Provider, { value: {} as AppRouterInstance },
    createElement(CustomerAuthProvider, null, createElement(CartProvider, null, await ProductPage({ params: Promise.resolve({ id }) })))));
};
const text = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const jsonLd = (html: string) => JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]);

// It said «4.5 · Calidad verificada» in every part, and the store has no reviews: the buyer read «Aún no hay reseñas» further down.
test('las estrellas salen de las reseñas aprobadas, y sin reseñas no hay estrellas', async () => {
  const none = text(await open('disco'));
  assert.doesNotMatch(none, /4\.5|Calidad verificada/);

  const review = { comment: 'Quedó perfecto', author: 'Ana', createdAt: new Date(0), verifiedPurchase: true };
  reviews = [{ id: 1, rating: 5, ...review }, { id: 2, rating: 4, ...review }];
  assert.match(text(await open('disco')), /4,5 de 5 \(2 reseñas\)/);
  reviews = [];
});

// Every part said «Aún no hay reseñas» in big letters, next to a button that asked to log in.
test('sin reseñas no lo anuncia, y con ellas se leen donde llevan las estrellas', async () => {
  const none = await open('disco');
  assert.doesNotMatch(text(none), /no hay reseñas|Reseñas|sesion/);
  assert.match(text(none), /¿Ya lo compraste\?/);

  reviews = [{ id: 1, rating: 5, comment: 'Quedó perfecto', author: 'Ana', createdAt: new Date('2026-12-02T02:00:00Z'), verifiedPurchase: true }];
  const page = await open('disco');
  assert.match(page, /href="#resenas"/);
  const section = text(page.match(/<section[^>]*id="resenas"[\s\S]*?<\/section>/)![0]);
  assert.match(section, /Reseñas .*Ana .*Compra verificada .*1 de diciembre de 2026 .*Quedó perfecto/);
  reviews = [];
});

test('las unidades se dicen una vez y sin inventar demanda', async () => {
  assert.match(text(await open('kit')), /Queda 1 unidad\b/);
  assert.match(text(await open('aceite')), /Quedan 3 unidades/);
  assert.doesNotMatch(text(await open('disco')), /Quedan? \d/);
  for (const id of ['kit', 'aceite', 'disco']) assert.doesNotMatch(text(await open(id)), /alta demanda|¡Solo/i, id);
});

// The buyer had to choose among the motorcycles that a part fits, and the order never carried the choice.
test('las motos se leen en una lista y las medidas en la ficha, sin pedir que elija', async () => {
  const page = await open('disco');
  const list = page.match(/<section[^>]*aria-labelledby="motos"[\s\S]*?<\/section>/)![0];
  assert.equal(text(list).match(/Pulsar NS200/g)?.length, 1, 'la misma moto una sola vez');
  assert.doesNotMatch(list, /300 ML|<button/);
  assert.match(text(page), /Medidas 300 ML/);
  assert.doesNotMatch(text(page), /Medida \/ referencia|Selecciona una/);

  const long = await open('bateria');
  assert.match(text(long), /Ver las otras 43 motos/, 'una lista larga se pliega');
  assert.match(text(long), /Color Amarillo/);
  assert.match(text(await open('aceite')), /Motos 4 tiempos/);
});

test('cualquiera puede preguntar por WhatsApp si le sirve, con el repuesto ya escrito', async () => {
  const link = decodeURIComponent((await open('disco')).match(/href="(https:\/\/wa\.me\/573015271104\?text=[^"]+)"/)![1]);
  assert.match(link, /Disco freno delantero Pulsar 200 NS con ABS/);
  assert.match(link, /JL541211/);
});

test('un repuesto agotado ofrece preguntar cuándo llega', async () => {
  const page = await open('bateria');
  assert.match(text(page), /Agotado/);
  assert.match(text(page), /Avísame cuando llegue/);
});

// It showed the same four parts of the category in every page, also the ones sold out.
test('sugiere repuestos para la misma moto que se pueden comprar', async () => {
  const page = await open('disco');
  const suggested = page.match(/<section[^>]*aria-labelledby="relacionados"[\s\S]*?<\/section>/)![0];
  assert.match(text(suggested), /Más repuestos para Pulsar NS200/);
  assert.match(suggested, /href="\/repuestos\/pulsar-ns200"/);
  assert.deepEqual([...new Set([...suggested.matchAll(/href="\/products\/([^"]+)"/g)].map(([, slug]) => slug))], ['pastillas', 'filtro']);

  const oil = await open('aceite');
  assert.doesNotMatch(oil, /aria-labelledby="relacionados"/, 'sin moto propia ni otros aceites no hay nada que sugerir');
});

test('el nombre se lee bien en la página, en Google y al compartir', async () => {
  const page = await open('disco');
  assert.match(page, /<h1[^>]*>Disco freno delantero Pulsar 200 NS con ABS<\/h1>/);
  const { name, additionalProperty, brand } = jsonLd(page);
  assert.equal(name, 'Disco freno delantero Pulsar 200 NS con ABS');
  assert.equal(brand.name, 'Bajaj');
  assert.deepEqual(additionalProperty.map(({ name: property, value }: { name: string; value: string }) => [property, value]),
    [['Compatible con', 'Pulsar NS200'], ['Medidas', '300 ML']]);
  const { generateMetadata } = await import('../src/app/products/[id]/page');
  const { title, openGraph } = await generateMetadata({ params: Promise.resolve({ id: 'disco' }) });
  assert.deepEqual(title, { absolute: 'Disco freno delantero Pulsar 200 NS con ABS | Motoservicio A&R' });
  assert.equal(openGraph?.title, 'Disco freno delantero Pulsar 200 NS con ABS');
});

test('con una oferta, Google y el enlace compartido dicen el precio rebajado', async () => {
  const { generateMetadata } = await import('../src/app/products/[id]/page');
  const { price } = shelf.find(({ id }) => id === 'disco')!;
  const said = async () => {
    const { description, other } = await generateMetadata({ params: Promise.resolve({ id: 'disco' }) });
    return [jsonLd(await open('disco')).offers.price, Number(other!['product:price:amount']), Number(description!.match(/^\$\s?([\d.]+)/)![1].replaceAll('.', ''))];
  };
  assert.deepEqual(await said(), [price, price, price]);
  offers = [{ id: 'semana', mode: 'REAL', discount: 10, targetPrice: null, appliesTo: 'ALL', targetCategories: [], targetProductIds: [], products: [] }];
  assert.deepEqual(await said(), [price * 0.9, price * 0.9, price * 0.9]);
  offers = [];
});
