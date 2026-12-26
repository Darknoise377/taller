import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { CatalogueItem } from '../src/lib/panel/catalogue';
import { offerFromClock, offerNotes, offerState, offerToClock, offerWords, readOffer, type PanelOffer } from '../src/lib/panel/offers';
import { calculateDisplayPrices } from '../src/utils/formatCurrency';

Object.assign(globalThis, { React });
const now = Date.parse('2026-12-25T15:00:00Z');
const offer = (more: Partial<PanelOffer> = {}): PanelOffer => ({
  id: 'o1', name: 'Discos de clutch', description: null, discount: 10, startTime: '2026-12-20T05:00:00.000Z', endTime: null, isActive: true, appliesTo: 'PRODUCT', targetCategories: [], targetProductIds: ['p1'], mode: 'REAL', products: [], ...more,
});
const part = (more: Partial<CatalogueItem> = {}): CatalogueItem => ({ id: 'p1', slug: 'disco', name: 'DISCO DE CLUTCH', brand: null, sku: null, category: 'frenos', imageUrl: null, price: 100_000, stock: 3, tags: [], sizes: [], createdAt: '2026-01-01T00:00:00Z', cost: 60_000, ...more });
const plain = (text: string) => text.replace(/\\u00a0/g, ' ').replace(/\u00a0/g, ' ');

test('una oferta terminada no dice que está activa', () => {
  const state = (more: Partial<PanelOffer>) => offerState(offer(more), now).label;
  assert.equal(state({}), 'En curso');
  // At midnight, the last day is the one before.
  assert.equal(state({ endTime: '2026-12-31T05:00:00.000Z' }), 'Hasta el 30 de diciembre');
  assert.equal(state({ endTime: '2026-12-31T20:00:00.000Z' }), 'Hasta el 31 de diciembre, 3:00\u00a0p.\u00a0m.');
  assert.equal(state({ startTime: '2026-07-21T05:00:00.000Z', endTime: '2026-07-27T05:00:00.000Z' }), 'Terminó el 26 de julio');
  assert.equal(state({ startTime: '2027-01-03T05:00:00.000Z' }), 'Empieza el 3 de enero');
  assert.equal(state({ isActive: false }), 'Apagada');
});

test('la oferta se cuenta con lo que hace, no con el nombre de su modo', () => {
  assert.equal(offerWords(offer()), '10 % menos en 1 repuesto');
  assert.equal(offerWords(offer({ appliesTo: 'CATEGORY', targetCategories: ['frenos', 'filtros'] })), '10 % menos en Frenos y Filtros');
  assert.equal(offerWords(offer({ appliesTo: 'ALL', targetProductIds: [] })), '10 % menos en toda la tienda');
  assert.equal(offerWords(offer({ mode: 'FIXED_PRICE', products: [{ productId: 'p1', targetPrice: 80_000 }, { productId: 'p2', targetPrice: 5_000 }] })), 'Precio especial en 2 repuestos');
  assert.equal(offerWords(offer({ mode: 'ANCHOR' })), 'Precio normal con otro tachado, en 1 repuesto');
});

test('avisa lo que le conviene saber al dueño antes que a sus compradores', () => {
  const notes = (more: Partial<PanelOffer>, parts = [part()]) => offerNotes(offer(more), parts, now).map(plain);
  assert.deepEqual(notes({ endTime: '2026-12-31T05:00:00.000Z' }), []);
  assert.deepEqual(notes({}), ['No tiene fecha de fin.']);
  assert.match(notes({ discount: 50 }).join(' '), /Pierdes \$ 10\.000 en cada unidad de Disco de clutch/);
  assert.match(notes({ mode: 'FIXED_PRICE', discount: 20, products: [{ productId: 'p1', targetPrice: 120_000 }] }).join(' '), /Disco de clutch queda en \$ 120\.000, más caro que su precio normal de \$ 100\.000/);
  assert.match(notes({ mode: 'ANCHOR' }).join(' '), /tachado que nunca se cobró/);
  // A finished offer no longer sells anything.
  assert.deepEqual(notes({ discount: 50, endTime: '2026-12-21T05:00:00.000Z' }), []);
});

test('las fechas se escriben y se leen con la hora de Colombia', () => {
  assert.equal(offerToClock('2026-12-31T04:59:00.000Z'), '2026-12-30T23:59');
  assert.equal(offerFromClock('2026-12-30T23:59'), '2026-12-31T04:59:00.000Z');
  assert.deepEqual([offerToClock(null), offerFromClock('')], ['', null]);
});

test('no se guarda una oferta que no se entiende', () => {
  const read = (more: object) => readOffer({ ...offer(), ...more });
  const says = (more: object) => { const answer = read(more); return 'error' in answer ? answer.error : answer.data; };
  assert.equal(says({ name: ' ' }), 'Escribe el nombre de la oferta.');
  assert.equal(says({ discount: 0 }), 'El descuento va de 1 a 90 %.');
  assert.equal(says({ discount: 95 }), 'El descuento va de 1 a 90 %.');
  assert.equal(says({ startTime: 'ayer' }), 'Revisa la fecha de inicio.');
  assert.equal(says({ endTime: '2026-12-01T05:00:00.000Z' }), 'La oferta tiene que terminar después de empezar.');
  assert.equal(says({ targetProductIds: [] }), 'Elige al menos un repuesto.');
  assert.equal(says({ appliesTo: 'CATEGORY', targetCategories: ['inventada'] }), 'Elige al menos una categoría.');
  assert.equal(says({ mode: 'FIXED_PRICE', products: [{ productId: 'p1', targetPrice: 0 }] }), 'Escribe el precio de cada repuesto.');
  assert.deepEqual(read({ mode: 'FIXED_PRICE', discount: 0, appliesTo: 'ALL', products: [{ productId: 'p1', targetPrice: 80_000 }] }), {
    data: { name: 'Discos de clutch', description: null, discount: 0, startTime: new Date('2026-12-20T05:00:00Z'), endTime: null, isActive: true, mode: 'FIXED_PRICE', targetPrice: null, appliesTo: 'PRODUCT', targetCategories: [], targetProductIds: ['p1'] },
    prices: [{ productId: 'p1', targetPrice: 80_000 }],
  });
});

test('apagar una oferta no le cambia el modo ni los precios', async () => {
  const saved = { ...offer({ mode: 'FIXED_PRICE', products: [{ productId: 'p1', targetPrice: 80_000 }] }), startTime: new Date('2026-12-20T05:00:00Z') };
  let written: Record<string, unknown> = {};
  Object.assign(globalThis, { prisma: { flashSale: { findUnique: async () => saved, update: async ({ data }: { data: Record<string, unknown> }) => { written = data; return { ...saved, ...data, products: saved.products }; } } } });
  const { changeOffer } = await import('../src/app/api/admin/flash-sales/save');
  const answer = await changeOffer('o1', { isActive: false });
  assert.equal(answer.status, 200);
  assert.deepEqual([written.isActive, written.mode, written.products], [false, 'FIXED_PRICE', { deleteMany: {}, create: [{ productId: 'p1', targetPrice: 80_000 }] }]);
});

test('un precio especial muestra tachado el precio normal de la tienda, y ninguno si no es menor', () => {
  const show = (targetPrice: number, discountPercentage = 0) => calculateDisplayPrices({ basePrice: 100_000, discountPercentage, mode: 'FIXED_PRICE', targetPrice });
  assert.deepEqual(show(80_000), { displayPrice: 80_000, originalPrice: 100_000, discountPercentage: 20 });
  assert.deepEqual(show(120_000), { displayPrice: 120_000, originalPrice: null, discountPercentage: 0 });
  // The ones saved before with a percentage stay as their owner left them.
  assert.deepEqual(show(80_000, 50), { displayPrice: 80_000, originalPrice: 160_000, discountPercentage: 50 });
});

const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const show = (element: React.ReactElement) => plain(renderToString(React.createElement(AppRouterContext.Provider, { value: router as never }, element)).replace(/<!-- -->/g, ''));
const words = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

test('la lista junta lo que está en curso, lo que viene y lo que ya pasó', async () => {
  const { default: OfferList } = await import('../src/app/admin/flash-sales/OfferList');
  const text = words(show(React.createElement(OfferList, { offers: [offer({ id: 'a', endTime: '2026-07-27T05:00:00.000Z', startTime: '2026-07-21T05:00:00.000Z' }), offer({ id: 'b', name: 'Fin de año', endTime: '2027-01-02T05:00:00.000Z' }), offer({ id: 'c', name: 'Regreso a clases', startTime: '2027-01-20T05:00:00.000Z' })], parts: [part()], now, onOpen() {} })));
  assert.match(text, /En curso.*?Fin de año.*?10 % menos en 1 repuesto.*?Programadas.*?Regreso a clases.*?Terminadas y apagadas.*?Discos de clutch/);
});

test('el formulario enseña cómo queda el precio y lo que deja', async () => {
  const { default: OfferForm } = await import('../src/app/admin/flash-sales/OfferForm');
  const view = (saved?: PanelOffer) => words(show(React.createElement(OfferForm, { offer: saved, parts: [part()], now, onSave: async () => {}, onDelete: async () => {} })));
  assert.match(view(offer()), /Disco de clutch.*?\$ 100\.000.*?\$ 90\.000.*?Te quedan \$ 30\.000/);
  assert.match(view(), /Crear la oferta/);
  assert.doesNotMatch(view(), /tachado/, 'inventar el precio anterior no se ofrece en una oferta nueva');
});
