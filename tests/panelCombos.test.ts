import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type { CatalogueItem } from '../src/lib/panel/catalogue';
import { comboNotes, comboPrompt, comboState, comboWords, readCombo, type PanelCombo } from '../src/lib/panel/combos';

Object.assign(globalThis, { React });
const now = Date.parse('2026-12-25T15:00:00Z');
const plain = (text?: string) => text?.replace(/\u00a0/g, ' ');
const piece = (productId: string, quantity: number, name: string, price: number, stock: number, cost: number | null = null) => ({ productId, quantity, product: { name, price, stock, cost, imageUrl: null } });
const rod = [piece('biela', 1, 'KIT BIELA COMPLETO', 120_000, 2), piece('casquete', 1, 'JUEGO DE CASQUETES', 20_300, 10), piece('balinera', 2, 'BALINERA KOYO 63/28', 39_000, 10)];
const oil = [piece('aceite', 1, 'ACEITE DTSI 10W50', 44_000, 30, 30_000), piece('filtro', 1, 'FILTRO ACEITE', 7_700, 99, 5_000)];
const combo = (more: Partial<PanelCombo> = {}): PanelCombo => ({
  id: 'k1', slug: 'kit-biela', name: 'KIT BIELA  BAJAJ', description: 'Todo para la biela.', price: 196_470, imageUrl: '/a.jpg', images: ['/a.jpg'], isActive: true, isFeatured: false, stock: 10, expiresAt: null,
  items: rod, surpriseGift: null, sold: 0, meliExport: false, meliTitle: null, meliListingType: 'gold_special', meliListing: null, ...more,
});

test('se sabe si un combo se ve en la tienda y si se puede comprar', () => {
  const state = (more: Partial<PanelCombo>) => comboState(combo(more), now).label;
  assert.equal(state({}), 'En la tienda');
  assert.equal(state({ expiresAt: '2027-01-21T12:29:00.000Z' }), 'En la tienda hasta el 21 de enero');
  assert.equal(state({ expiresAt: '2026-06-30T13:00:01.000Z' }), 'Terminó el 30 de junio');
  assert.equal(state({ isActive: false }), 'Apagado');
  assert.equal(state({ stock: 0 }), 'Sin unidades');
  assert.equal(state({ items: [piece('biela', 1, 'KIT BIELA', 1, 0)] }), 'Agotado');
});

test('el ahorro que se enseña es el que ve el comprador con los precios de hoy', () => {
  assert.equal(plain(comboWords(combo())), 'Por separado cuesta $ 218.300: se ahorran $ 21.830, el 10 %.');
  assert.equal(comboWords(combo({ price: 84_000, items: oil })), undefined);
});

test('avisa de lo que no deja vender un combo o le hace perder plata', () => {
  const notes = (more: Partial<PanelCombo>) => comboNotes(combo(more)).map(plain);
  assert.deepEqual(notes({}), []);
  assert.deepEqual(notes({ price: 84_000, items: oil }), ['Cuesta $ 32.300 más que comprar sus piezas por separado.']);
  assert.deepEqual(notes({ price: 51_700, items: oil }), ['Cuesta lo mismo que sus piezas por separado.']);
  assert.deepEqual(notes({ price: 30_000, items: oil }), ['Pierdes $ 5.000 en cada unidad.']);
  assert.deepEqual(notes({ items: [piece('biela', 2, 'KIT BIELA COMPLETO', 120_000, 1)] }), ['Falta «Kit biela completo»: no se puede armar.']);
});

test('un combo se guarda completo, y dice qué le falta', () => {
  const says = (more: object) => { const read = readCombo({ ...combo(), ...more }); return 'error' in read ? read.error : read; };
  assert.equal(says({ name: ' ' }), 'Escribe el nombre del combo.');
  assert.equal(says({ items: [] }), 'Elige los repuestos que trae.');
  assert.equal(says({ price: 0 }), 'Escribe el precio del combo.');
  assert.equal(says({ stock: null }), 'Escribe cuántos combos vendes.');
  assert.equal(says({ images: [] }), 'Agrega al menos una foto.');
  assert.equal(says({ description: '' }), 'Escribe la descripción.');
  assert.equal(says({ expiresAt: 'mañana' }), 'Revisa el último día.');
  assert.equal(says({ surpriseGift: { giftName: ' ', hint: 'x' } }), 'Escribe qué regalo lleva.');
  const read = says({ items: [{ productId: 'balinera', quantity: 1 }, { productId: 'balinera', quantity: 1 }], surpriseGift: { giftName: ' Guantes ', hint: '' } });
  assert.ok(typeof read === 'object');
  assert.deepEqual([read.items, read.gift, read.data.imageUrl], [[{ productId: 'balinera', quantity: 2 }], { giftName: 'Guantes', hint: null }, '/a.jpg']);
});

// It promised a gift, a saving and few units to every combo, whatever it had.
test('a la IA se le cuenta solo lo que el combo trae', () => {
  const without = comboPrompt({ items: ['1 × Aceite', '2 × Balinera'], gift: false }), withGift = comboPrompt({ items: ['1 × Aceite'], gift: true });
  assert.match(without, /2 × Balinera/);
  assert.match(without, /No menciones ningún regalo/);
  assert.match(withGift, /trae un regalo sorpresa/);
  assert.match(without, /no inventes/i);
});

/** The database of the shop, with one combo that was never sold. */
const wrote: Record<string, unknown>[] = [];
let orders = 0;
{
  const row = () => { const { sold, ...saved } = combo({ expiresAt: null }); return { ...saved, soldCount: sold, originalPrice: 1, currency: 'COP' }; };
  const parts = [...rod, ...oil].map(({ productId, product }) => ({ id: productId, ...product }));
  const written = ({ data }: { data: Record<string, unknown> }) => { wrote.push(data); return { ...row(), ...data, items: rod, surpriseGift: null, meliListing: null }; };
  Object.assign(globalThis, { prisma: {
    combo: {
      findUnique: async ({ where }: { where: { id?: string; slug?: string } }) => where.id === 'k1' || where.slug === 'kit-biela' ? row() : null,
      create: async (query: { data: Record<string, unknown> }) => ({ ...written(query), id: 'nuevo' }), update: async (query: { data: Record<string, unknown> }) => written(query),
      delete: async () => { wrote.push({ deleted: true }); },
    },
    product: { findMany: async ({ where }: { where: { id: { in: string[] } } }) => parts.filter(({ id }) => where.id.in.includes(id)) },
    orderCombo: { count: async () => orders }, meliListing: { findUnique: async () => null },
  } });
}
test.beforeEach(() => { wrote.length = 0; orders = 0; });
const answer = async (response: Response) => ({ status: response.status, ...await response.json() });

test('cambiar el nombre no rompe el enlace que ya se compartió', async () => {
  const { saveCombo } = await import('../src/app/api/admin/combos/save');
  await saveCombo('k1', { name: 'Kit de biela Bajaj' });
  assert.deepEqual([wrote[0].name, 'slug' in wrote[0], wrote[0].originalPrice], ['Kit de biela Bajaj', false, 218_300]);
  // A new one with the same name gets an address of its own.
  await saveCombo(undefined, { ...combo({ name: 'KIT BIELA' }), id: undefined });
  assert.equal(wrote[1].slug, 'kit-biela-2');
});

test('no se guarda un combo con un repuesto que ya no existe', async () => {
  const { saveCombo } = await import('../src/app/api/admin/combos/save');
  const { answer: response } = await saveCombo('k1', { items: [{ productId: 'borrado', quantity: 1 }] });
  assert.deepEqual(await answer(response), { status: 400, error: 'Uno de los repuestos ya no existe. Quítalo del combo.' });
});

test('al quitar un combo de Mercado Libre se cierra su publicación, y al dejarlo se actualiza', async () => {
  const { saveCombo } = await import('../src/app/api/admin/combos/save');
  assert.equal((await saveCombo('k1', { price: 1_000 })).channel, undefined);
  assert.equal((await saveCombo('k1', { meliExport: true })).channel, 'publicar');
});

test('un combo que ya se vendió se apaga, no se elimina', async () => {
  const { removeCombo } = await import('../src/app/api/admin/combos/save');
  orders = 1;
  assert.deepEqual(await answer((await removeCombo('k1')).answer), { status: 409, error: 'Este combo ya tiene ventas y sus pedidos lo necesitan. Apágalo: deja de verse en la tienda.' });
  orders = 0;
  assert.equal((await removeCombo('k1')).answer.status, 200);
  assert.deepEqual(wrote, [{ deleted: true }]);
});

const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const show = (element: React.ReactElement) => renderToString(React.createElement(AppRouterContext.Provider, { value: router as never }, element)).replace(/<!-- -->/g, '').replace(/\u00a0/g, ' ');
const catalogue = [...rod, ...oil].map(({ productId, product }) => ({ id: productId, slug: productId, brand: null, sku: null, category: 'motor', tags: [], sizes: [], createdAt: '', sold: 0, listing: null, ...product })) as CatalogueItem[];

test('el formulario dice cuántos se pueden armar y cuánto ahorra quien compra', async () => {
  const { default: ComboForm } = await import('../src/app/admin/combos/ComboForm');
  const html = show(React.createElement(ComboForm, { combo: combo(), parts: catalogue, onSave: async () => {}, onDelete: async () => {}, onCopy: async () => {} }));
  assert.match(html, /Por separado cuesta \$ 218\.300: se ahorran \$ 21\.830, el 10 %\./);
  assert.match(html, /Con lo que hay se arman 2/);
  assert.match(html, /196\.470/);
});

test('la lista separa los que se ven de los que no, con su aviso', async () => {
  const { default: ComboList } = await import('../src/app/admin/combos/ComboList');
  const html = show(React.createElement(ComboList, { combos: [combo(), combo({ id: 'k2', name: 'KIT PROTECCION', price: 84_000, items: oil }), combo({ id: 'k3', isActive: false })], now, onOpen() {} }));
  assert.match(html, /En la tienda[^]*Kit biela Bajaj[^]*Kit protección[^]*Cuesta \$ 32\.300 más[^]*No se ven[^]*Apagado/);
  assert.match(show(React.createElement(ComboList, { combos: [], now, onOpen() {} })), /Aún no hay combos/);
  // With a few, they are all in sight.
  assert.doesNotMatch(html, /type="search"/);
  assert.match(show(React.createElement(ComboList, { combos: Array.from({ length: 9 }, (_, index) => combo({ id: `k${index}` })), now, onOpen() {} })), /type="search"/);
});
