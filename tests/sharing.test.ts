import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { Metadata } from 'next';
import * as React from 'react';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });

const CLOUD = 'https://res.cloudinary.com/tienda/image/upload';
const part = (slug: string, category: string, ...images: string[]) => ({
  id: slug, slug, name: `Repuesto ${slug}`, category, brand: 'Bajaj', sku: null, description: '', tags: [], colors: [], sizes: [], price: 20_000, currency: 'COP',
  stock: 3, imageUrl: null, videoUrl: null, images, createdAt: new Date(0), updatedAt: new Date(0),
});
/** The newest brake part was saved without a photo, and no accessory has one. */
const shelf = [
  part('pastilla', 'frenos'),
  part('disco', 'frenos', `${CLOUD}/v1/onelike/disco.png`, `${CLOUD}/v1/onelike/disco-atras.png`),
  part('guaya', 'accesorios'),
  part('farola', 'iluminacion', 'https://fotos.example/farola.jpg'),
];
const combo = (slug: string, imageUrl: string | null) => ({ ...part(slug, 'motor'), imageUrl, description: 'Aceite y filtro', isActive: true, expiresAt: null, items: [], surpriseGift: null });
const combos = [combo('aceite', `${CLOUD}/v1/onelike/aceite.jpg`), combo('sin-foto', null)];
Object.assign(globalThis, { prisma: {
  product: {
    findMany: async ({ where }: { where?: { category?: string } } = {}) => shelf.filter(({ category }) => category === (where?.category ?? category)),
    count: async () => shelf.length,
    findUnique: async ({ where }: { where: { slug: string } }) => shelf.find(({ slug }) => slug === where.slug) ?? null,
  },
  combo: { findUnique: async ({ where }: { where: { slug: string } }) => combos.find(({ slug }) => slug === where.slug) ?? null },
} });

type Picture = { url: string; width?: number; height?: number; alt?: string };
/** The pictures that a page announces for its links in WhatsApp and Facebook. */
const pictures = (about: Metadata) => [about.openGraph?.images ?? []].flat() as Picture[];
/** What a page that depends on the address says about itself. */
const about = async (page: string, params: Record<string, string>) =>
  (await import(`../src/app/${page}/page`)).generateMetadata({ params: Promise.resolve(params) }) as Promise<Metadata>;
/** Width and height written inside a JPEG file. */
const measure = (file: Buffer) => {
  for (let at = 2; ; at += 2 + file.readUInt16BE(at + 2)) {
    if (file[at + 1] >= 0xc0 && file[at + 1] <= 0xc2) return { width: file.readUInt16BE(at + 7), height: file.readUInt16BE(at + 5) };
  }
};

test('todo enlace general de la tienda se comparte con una foto que existe', async () => {
  // A page that writes its own card for shared links loses the picture of the main layout.
  const own = (readdirSync('src/app', { recursive: true }) as string[]).map(file => file.replaceAll('\\', '/'))
    .filter(file => /\/(page|layout)\.tsx$/.test(`/${file}`) && !file.includes('[') && readFileSync(`src/app/${file}`, 'utf8').includes('openGraph: {'));
  assert.ok(['layout.tsx', 'page.tsx', 'products/page.tsx'].every(file => own.includes(file)), own.join(', '));
  const missing: string[] = [];
  for (const file of own.filter(file => file !== 'layout.tsx')) {
    const [picture] = pictures((await import(`../src/app/${file}`)).metadata);
    if (!picture || !existsSync(`public${picture.url}`)) missing.push(`${file}: ${picture?.url ?? 'ninguna'}`);
  }
  assert.deepEqual(missing, []);
  // The main layout loads the styles, which the test runner cannot read.
  assert.ok(readFileSync('src/app/layout.tsx', 'utf8').includes('images: [STORE_PICTURE]'), 'el diseño general no anuncia la foto de la tienda');
});

test('la foto de la tienda mide y pesa lo que admiten WhatsApp y Facebook', async () => {
  const [{ url, width, height }] = pictures((await import('../src/app/page')).metadata);
  const photo = readFileSync(`public${url}`);
  // Facebook recommends 1200 x 630 and WhatsApp leaves out pictures of 600 KB or more.
  assert.deepEqual([{ width, height }, measure(photo)], [{ width: 1200, height: 630 }, { width: 1200, height: 630 }]);
  assert.ok(photo.length < 600 * 1024, `${photo.length} bytes`);
});

test('una categoría se comparte con la foto de uno de sus repuestos', async () => {
  assert.deepEqual(pictures(await about('products/category/[category]', { category: 'frenos' })), [
    { url: `${CLOUD}/b_auto,c_pad,h_630,w_1200/f_jpg,q_auto/v1/onelike/disco.png`, width: 1200, height: 630, alt: 'Frenos para moto' },
  ]);
});

test('un repuesto o un combo se comparte con su foto entera, a la medida de Facebook y ligera para WhatsApp', async () => {
  assert.deepEqual(pictures(await about('products/[id]', { id: 'disco' })), [
    { url: `${CLOUD}/b_auto,c_pad,h_630,w_1200/f_jpg,q_auto/v1/onelike/disco.png`, width: 1200, height: 630, alt: 'Repuesto disco' },
  ]);
  assert.deepEqual(pictures(await about('combos/[slug]', { slug: 'aceite' })), [
    { url: `${CLOUD}/b_auto,c_pad,h_630,w_1200/f_jpg,q_auto/v1/onelike/aceite.jpg`, width: 1200, height: 630, alt: 'Repuesto aceite' },
  ]);
  // The size of a photo kept somewhere else is not known, so none is announced.
  assert.deepEqual(pictures(await about('products/[id]', { id: 'farola' })), [{ url: 'https://fotos.example/farola.jpg', alt: 'Repuesto farola' }]);
});

test('lo que no tiene foto propia se comparte con la de la tienda', async () => {
  const { metadata } = await import('../src/app/page');
  const store = pictures(metadata);
  assert.deepEqual(pictures(await about('products/[id]', { id: 'guaya' })), store);
  assert.deepEqual(pictures(await about('combos/[slug]', { slug: 'sin-foto' })), store);
  assert.deepEqual(pictures(await about('products/category/[category]', { category: 'accesorios' })), store);
});
