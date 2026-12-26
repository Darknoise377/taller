import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { CatalogueItem } from '../src/lib/panel/catalogue';
import type { PanelCombo } from '../src/lib/panel/combos';
import type { PanelOffer } from '../src/lib/panel/offers';
import { captionPrompt, comboSubject, firstCaption, offerSubject, partSubject, placeOf, postReason, postState, stillOf, type Connection, type SocialPost } from '../src/lib/panel/social';

Object.assign(globalThis, { React });
const now = Date.parse('2026-12-25T15:00:00Z'), SITE = 'https://tienda.test';
const part = (id: string, change: object = {}) => ({ id, slug: `repuesto-${id}`, name: `DISCO DE CLUTCH ${id.toUpperCase()}`, brand: null, sku: null, category: 'MOTOR', imageUrl: `/${id}.jpg`, price: 50_000, stock: 2, tags: [], sizes: [], createdAt: '2026-01-01T00:00:00Z', ...change }) as unknown as CatalogueItem;
const offer = (change: object = {}) => ({ id: 'o1', name: 'Super oferta', description: null, mode: 'REAL', discount: 10, startTime: '2026-12-01T00:00:00Z', endTime: '2026-12-31T05:00:00Z', isActive: true, appliesTo: 'PRODUCT', targetCategories: [], targetProductIds: ['a', 'b'], products: [], ...change }) as unknown as PanelOffer;

test('una publicación de un repuesto lleva sus fotos y su enlace', () => {
  const subject = partSubject({ id: 'a', slug: 'disco-a', name: 'DISCO DE CLUTCH', description: 'Para la caja.', images: ['/1.jpg', '/2.jpg'], imageUrl: '/1.jpg', videoUrl: null });
  assert.deepEqual([subject.photos, subject.path], [['/1.jpg', '/2.jpg'], '/products/disco-a']);
  assert.equal(firstCaption(subject, SITE), 'Disco de clutch\n\nLo tienes en nuestro almacén de La Ceja, Antioquia, y lo enviamos a toda Colombia.\n\nMíralo aquí: https://tienda.test/products/disco-a');
});

// It sent the photos of the whole catalogue, and its link went to a page that does not exist.
test('una publicación de una oferta lleva solo las fotos de lo que está en oferta', () => {
  const parts = [part('a'), part('b'), part('c')];
  const subject = offerSubject(offer(), parts);
  assert.deepEqual([subject.photos, subject.path], [['/a.jpg', '/b.jpg'], '/products']);
  assert.match(firstCaption(subject, SITE), /^Super oferta\n\n10 % menos en 2 repuestos, hasta el 30 de diciembre\.\n\nMírala aquí: https:\/\/tienda\.test\/products$/);
  assert.equal(offerSubject(offer({ targetProductIds: ['c'] }), parts).path, '/products/repuesto-c');
  // Everything is on sale: no photo stands for all of it.
  assert.deepEqual(offerSubject(offer({ appliesTo: 'ALL', targetProductIds: [] }), parts).photos, []);
  assert.deepEqual(offerSubject(offer({ mode: 'FIXED_PRICE', targetProductIds: [], products: [{ productId: 'b', targetPrice: 9 }] }), parts).photos, ['/b.jpg']);
});

test('una publicación de un combo dice qué trae', () => {
  const combo = { id: 'k', slug: 'kit', name: 'KIT DE FRENO', description: 'Todo.', imageUrl: '/k.jpg', images: ['/k.jpg', '/k2.jpg'], items: [{ productId: 'a', quantity: 2, product: { name: 'PASTILLA', price: 1, stock: 1 } }, { productId: 'b', quantity: 1, product: { name: 'LIQUIDO DE FRENO', price: 1, stock: 1 } }] } as unknown as PanelCombo;
  const subject = comboSubject(combo);
  assert.deepEqual([subject.photos, subject.path], [['/k.jpg', '/k2.jpg'], '/combos/kit']);
  assert.match(firstCaption(subject, SITE), /Trae: 2 × Pastilla y Líquido de freno\./);
});

// It said that the shop is in Bogotá.
test('la IA escribe con los datos de la tienda y sin inventar', () => {
  const prompt = captionPrompt({ name: 'Disco de clutch', text: 'Para la caja.', fact: '10 % menos hasta el 30 de diciembre' });
  assert.match(prompt, /La Ceja, Antioquia[^]*Disco de clutch[^]*10 % menos hasta el 30 de diciembre[^]*Para la caja\./);
  assert.match(prompt, /No inventes nada/);
  assert.doesNotMatch(prompt, /Bogot/);
});

const post = (change: Partial<SocialPost> = {}): SocialPost => ({ id: 'p1', platform: 'FACEBOOK', status: 'PUBLISHED', metaPostId: '77_1', mediaUrl: '/a.jpg', caption: 'Disco de clutch', errorMessage: null, createdAt: '2026-12-24T15:00:00Z', ...change });
test('cada publicación dice cómo quedó', () => {
  const label = (change: Partial<SocialPost>) => postState(post(change), now).label;
  assert.equal(label({}), 'Publicada');
  assert.equal(label({ platform: 'BOTH', errorMessage: 'En Instagram no salió. Falta permiso.' }), 'Solo en Facebook');
  assert.equal(label({ platform: 'BOTH', metaPostId: '77_1,99' }), 'Publicada');
  // Before, without an account of Instagram, it was marked as published in both.
  assert.equal(label({ platform: 'BOTH' }), 'Solo en Facebook');
  assert.equal(postReason(post({ platform: 'BOTH' }), now), 'Ese día Instagram no estaba conectado.');
  assert.deepEqual([post(), post({ platform: 'BOTH' }), post({ platform: 'BOTH', metaPostId: '77_1,99' }), post({ platform: 'BOTH', status: 'FAILED', metaPostId: null })].map(placeOf), ['Facebook', 'Facebook', 'Facebook e Instagram', 'Facebook e Instagram']);
  assert.equal(label({ status: 'FAILED' }), 'No salió');
  assert.equal(label({ status: 'PROCESSING', createdAt: '2026-12-25T14:58:00Z' }), 'Publicando');
  assert.equal(label({ status: 'PROCESSING' }), 'Sin confirmar');
  assert.equal(postReason(post({ status: 'FAILED', errorMessage: 'Error publicando en Facebook' }), now), 'Facebook no la aceptó. En ese momento no se guardó el motivo.');
  assert.match(postReason(post({ status: 'PROCESSING' }), now)!, /Mira en tu página/);
});

test('de un video se muestra una foto, y de un sitio ajeno nada', () => {
  assert.equal(stillOf('https://res.cloudinary.com/t/video/upload/v1/a.mp4'), 'https://res.cloudinary.com/t/video/upload/v1/a.jpg');
  assert.equal(stillOf('https://res.cloudinary.com/t/image/upload/v1/a.png'), 'https://res.cloudinary.com/t/image/upload/v1/a.png');
  assert.equal(stillOf('https://otro.sitio/a.jpg'), null);
});

const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const show = (element: React.ReactElement) => renderToString(React.createElement(AppRouterContext.Provider, { value: router as never }, element)).replace(/<!-- -->/g, '');

test('la conexión dice en qué página publica y qué le falta', async () => {
  const { default: ConnectionCard } = await import('../src/app/admin/meta/ConnectionCard');
  const card = (connection: Connection) => show(React.createElement(ConnectionCard, { connection, onDisconnect: async () => {}, onManual: async () => {} }));
  assert.match(card({ connected: true, page: 'Taller A&R', instagram: true }), /Taller A&amp;R[^]*Facebook e Instagram/);
  const only = card({ connected: true, page: 'Taller A&R', instagram: false });
  assert.match(only, /Instagram no está conectado[^]*href="\/api\/meta\/oauth\/login\?storeId=default&amp;instagram=1"/);
  assert.match(card({ connected: false, problem: 'La conexión con Facebook venció. Vuelve a conectarla.' }), /venció[^]*href="\/api\/meta\/oauth\/login\?storeId=default"/);
});

test('el formulario sale listo para publicar, y dice dónde', async () => {
  const { default: Composer, about } = await import('../src/app/admin/meta/Composer');
  const start = about(partSubject({ id: 'a', slug: 'disco-a', name: 'DISCO DE CLUTCH', images: ['/1.jpg', '/2.jpg'] }), SITE);
  const form = (connection: Connection) => show(React.createElement(Composer, { id: 'x', start, connection, site: SITE, now, onPublished() {} }));
  const html = form({ connected: true, instagram: false });
  assert.match(html, /Disco de clutch[^]*2 de 10[^]*Míralo aquí: https:\/\/tienda\.test\/products\/disco-a[^]*Instagram no está conectado[^]*Publicar</);
  assert.doesNotMatch(html, /Crear otra foto con IA/);
  assert.match(form({ connected: true, instagram: true }), /aria-label="Dónde sale"[^]*Facebook e Instagram/);
});

test('la lista dice qué se publicó, dónde y cómo quedó', async () => {
  const { default: PostList } = await import('../src/app/admin/meta/PostList');
  const html = show(React.createElement(PostList, { posts: [post(), post({ id: 'p2', status: 'FAILED', caption: 'Combo' })], now, onOpen() {} }));
  assert.match(html, /Disco de clutch[^]*Facebook, ayer[^]*Publicada[^]*Combo[^]*No salió/);
  assert.match(show(React.createElement(PostList, { posts: [], now, onOpen() {} })), /Aún no has publicado/);
});
