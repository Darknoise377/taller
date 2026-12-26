import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { asItem, ITEM_VIEWS, knownNames, rowChanges, rowProblem, saveEach, type CatalogueItem, type RowEdit } from '../src/lib/panel/catalogue';
import { catalogueWorkbook } from '../src/lib/panel/catalogueFile';
import { NEW_PART, type PartDraft } from '../src/lib/panel/partForm';

Object.assign(globalThis, { React });
const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const show = (element: React.ReactElement) => renderToString(React.createElement(AppRouterContext.Provider, { value: router as never }, element)).replace(/<!-- -->/g, '').replace(/\u00a0/g, ' ');
const words = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

const item = (more: Partial<CatalogueItem> = {}): CatalogueItem => ({
  id: 'p1', slug: 'disco', name: 'DISCO DE FRENO PULSAR NS 200', brand: 'BAJAJ', sku: 'JF-511', category: 'frenos', imageUrl: null, price: 90_000, stock: 3, tags: [], sizes: ['NS 200'],
  createdAt: '2026-06-01T12:00:00Z', cost: 50_000, sold: 2, listing: { status: 'PAUSED', link: null }, ...more,
});
const seller = (whole: CatalogueItem) => Object.fromEntries(Object.entries(whole).filter(([key]) => !['cost', 'sold', 'listing'].includes(key))) as unknown as CatalogueItem;

const list = async (items: CatalogueItem[], more: { owner?: boolean; editing?: boolean; edits?: Record<string, RowEdit>; problems?: Record<string, string>; view?: string; search?: string } = {}) => {
  const { default: ProductList } = await import('../src/app/admin/products/ProductList');
  const { owner = true, editing = false, edits = {}, problems = {}, view = 'todos', search = '' } = more;
  return show(React.createElement(ProductList, { items, view: ITEM_VIEWS.find(({ id }) => id === view)!, search, owner, editing, busy: false, edits, problems, brands: ['Bajaj'], onOpen() {}, onEdit() {} }));
};

test('cada repuesto dice su precio, lo que deja, cuántos quedan y cómo va en Mercado Libre', async () => {
  const html = await list([item(), item({ id: 'p2', stock: 0, cost: null, listing: null }), item({ id: 'p3', stock: 1 })]), text = words(html);
  assert.match(text, /Disco de freno Pulsar NS 200.*?Bajaj, JF-511.*?\$ 90\.000.*?\$ 40\.000.*?44 %.*?Pausado/);
  assert.match(text, /Sin costo/);
  assert.match(text, /Agotado/);
  assert.match(text, /Queda 1/);
});

test('un vendedor ve precios y unidades, y nada de costos ni de Mercado Libre', async () => {
  const html = await list([seller(item())], { owner: false }), text = words(html);
  assert.match(text, /\$ 90\.000/);
  assert.doesNotMatch(text, /costo|quedan? \$|Mercado Libre|Vendid/i);
  // It opens the page that a buyer sees: only who runs the shop can change it.
  assert.match(html, /href="\/products\/disco"/);
});

test('en la lista se escriben precio, costo, unidades y marca de cada uno', async () => {
  const html = await list([item()], { editing: true, edits: { p1: { cost: 95_000 } }, problems: { p1: 'Ahora hay 2 unidades.' } });
  for (const [name, value] of [['price', '90.000'], ['cost', '95.000'], ['stock', '3'], ['brand', 'BAJAJ']]) assert.match(html, new RegExp(`<input(?=[^>]* name="${name}")(?=[^>]* value="${value}")[^>]*>`), name);
  assert.match(words(html), /Pierdes \$ 5\.000 en cada unidad/);
  assert.match(html, /role="alert"[^>]*>Ahora hay 2 unidades\./);
});

test('lo vacío dice por qué está vacío', async () => {
  assert.match(words(await list([], { search: 'tornillo' })), /Ningún repuesto coincide con «tornillo»/);
  assert.match(words(await list([], { view: 'agotados' })), /Ningún repuesto está agotado/);
});

test('de lo escrito en la lista solo viaja lo que cambió', () => {
  assert.equal(rowChanges(item(), { price: 90_000, brand: ' BAJAJ ' }), undefined);
  assert.deepEqual(rowChanges(item(), { price: 95_000, cost: 51_000, stock: 7, brand: 'Rombo' }), { price: 95_000, cost: 51_000, stock: 7, expectedStock: 3, brand: 'Rombo' });
  assert.deepEqual(rowChanges(item(), { cost: null, brand: '' }), { cost: null, brand: null });
  assert.deepEqual([rowProblem({ price: null }), rowProblem({ stock: null }), rowProblem({ cost: null })], ['Falta el precio.', 'Faltan las unidades.', undefined]);
});

const form = async (draft: Partial<PartDraft> = {}, more: { isNew?: boolean; problems?: Partial<Record<keyof PartDraft, string>>; listing?: CatalogueItem['listing'] } = {}) => {
  const { default: PartFields } = await import('../src/app/admin/products/PartFields');
  return show(React.createElement(PartFields, { draft: { ...NEW_PART, ...draft }, isNew: more.isNew ?? true, problems: more.problems ?? {}, listing: more.listing, brands: ['Bajaj', 'Rombo'], motorcycles: ['Pulsar NS 200'], onChange() {} }));
};

test('el formulario nombra cada campo y dice al lado qué falta', async () => {
  const html = await form({ price: 90_000, cost: 50_000 }, { problems: { name: 'Escribe el nombre.', category: 'Elige la categoría.' } }), text = words(html);
  for (const label of ['Nombre', 'Precio', 'Costo', 'Unidades', 'Categoría', 'Marca', 'Referencia', 'Descripción', 'Motos que le sirven']) assert.ok(text.includes(label), label);
  assert.match(text, /Te quedan \$ 40\.000 por unidad/);
  assert.match(html, /<input(?=[^>]*aria-invalid="true")(?=[^>]* name="name")/);
  assert.match(html, /role="alert"[^>]*>Escribe el nombre\./);
  assert.match(html, /role="alert"[^>]*>Elige la categoría\./);
  // Nothing is chosen for the person.
  assert.match(html, /<option value="" selected="">Elige una<\/option>/);
});

test('lo ya publicado en Mercado Libre se ve, y lo que no, se puede marcar', async () => {
  const published = words(await form({ meliExport: true }, { isNew: false, listing: { status: 'ACTIVE', link: 'https://articulo.test/1' } }));
  assert.match(published, /Publicado.*?Ver la publicación/);
  assert.match(published, /Al guardar, el precio y las unidades cambian también allá/);
  assert.match(words(await form()), /Quiero venderlo en Mercado Libre/);
});

test('el Excel del catálogo trae costo, ganancia y ventas, y para un vendedor no', async () => {
  const read = async (items: CatalogueItem[], owner: boolean) => {
    const sheet = (await catalogueWorkbook(items, owner)).worksheets[0], names = (sheet.getRow(1).values as string[]).slice(1), values = (sheet.getRow(2).values as unknown[]).slice(1);
    return Object.fromEntries(names.map((name, index) => [name, values[index]]));
  };
  assert.deepEqual(await read([item()], true), {
    'Repuesto': 'DISCO DE FRENO PULSAR NS 200', 'Marca': 'BAJAJ', 'Referencia': 'JF-511', 'Categoría': 'Frenos', 'Precio': 90_000, 'Unidades': 3, 'Costo': 50_000, 'Ganancia por unidad': 40_000, 'Vale al precio': 270_000,
    'Vendidas en 90 días': 2, 'Mercado Libre': 'Pausado',
  });
  assert.deepEqual(Object.keys(await read([seller(item())], false)), ['Repuesto', 'Marca', 'Referencia', 'Categoría', 'Precio', 'Unidades', 'Vale al precio']);
});

test('las marcas y las motos ya escritas se ofrecen una sola vez, primero las más usadas', () => {
  const items = [item({ brand: 'Rombo', sizes: ['NS 200'] }), item({ brand: 'BAJAJ', sizes: ['Dominar 400', 'ns 200'] }), item({ brand: 'Bajaj ', sizes: ['Dominar 400', 'Dominar 400 '] }), item({ brand: null, sizes: ['Dominar 400'] })];
  assert.deepEqual(knownNames(items.map(({ brand }) => brand)), ['Bajaj', 'Rombo']);
  assert.deepEqual(knownNames(items.flatMap(({ sizes }) => sizes)), ['Dominar 400', 'NS 200']);
});

test('lo guardado entra en la lista sin perder lo que solo ella sabe', () => {
  const answer = { ...item(), price: 95_000, stock: 1, description: 'No va en la lista', images: ['a.jpg'], createdAt: '2026-06-01T12:00:00Z', sold: undefined, listing: undefined };
  assert.deepEqual(asItem(answer, item()), item({ price: 95_000, stock: 1 }));
  const added = asItem({ ...answer, id: 'nuevo' });
  assert.deepEqual([added.sold, added.listing, 'description' in added], [0, null, false]);
});

test('los cambios de la lista se guardan de a pocos, y uno que falla no detiene a los demás', async () => {
  let together = 0, most = 0;
  const steps: number[] = [];
  const failed = await saveEach([1, 2, 3, 4, 5], async (number) => {
    most = Math.max(most, ++together);
    await new Promise((ready) => setTimeout(ready, 2));
    together--;
    if (number === 2) throw new Error('Ahora hay 2 unidades.');
  }, (done) => steps.push(done));
  assert.deepEqual(failed.map(({ item: number, message }) => [number, message]), [[2, 'Ahora hay 2 unidades.']]);
  assert.deepEqual(steps, [1, 2, 3, 4, 5]);
  assert.ok(most > 1 && most <= 3, String(most));
});

const partForm = async (more: Record<string, unknown> = {}) => {
  const { default: PartForm } = await import('../src/app/admin/products/PartForm');
  return show(React.createElement(PartForm, { brands: [], motorcycles: [], onSave: async () => {}, ...more } as never));
};
const saved = { id: 'p1', slug: 'disco', name: 'Disco', category: 'frenos', description: 'De acero', price: 90_000, cost: 50_000, stock: 3, images: ['/a.jpg'] };

test('un repuesto nuevo solo se puede agregar o cerrar', async () => {
  const html = await partForm(), text = words(html);
  assert.match(text, /Agregar el repuesto.*?Cerrar/);
  assert.doesNotMatch(text, /Eliminar|Ver en la tienda|Recuperamos/);
});

test('uno que ya existe se puede ver en la tienda, cobrar y eliminar, y no se guarda si nada cambió', async () => {
  const html = await partForm({ saved, onDelete: async () => {}, onCharge() {} });
  assert.match(html, /href="\/products\/disco"[^>]*>.*?Ver en la tienda/);
  assert.match(words(html), /Cobrar con un enlace.*?Eliminar/);
  assert.match(html, /<button[^>]* disabled=""[^>]*>Guardar los cambios/);
});

const charge = async (asked: string, items = [item(), item({ id: 'p2', name: 'Guaya de freno', stock: 0, price: 20_000 })]) => {
  const { default: PaymentLink } = await import('../src/app/admin/products/PaymentLink');
  return show(React.createElement(PaymentLink, { items, asked }));
};

test('para cobrar con un enlace primero se elige el repuesto', async () => {
  const text = words(await charge('1'));
  assert.match(text, /Qué vas a cobrar/);
  assert.match(text, /Disco de freno Pulsar NS 200.*?\$ 90\.000.*?Guaya de freno.*?Agotado/);
});

test('el enlace dice cuánto se cobra antes de crearlo, y avisa si no hay unidades', async () => {
  const html = await charge('p1'), text = words(html);
  for (const label of ['Precio de cada uno', 'Unidades', 'Envío', 'Nombre', 'Celular']) assert.ok(text.includes(label), label);
  assert.match(text, /Total \$ 90\.000/);
  assert.match(text, /Crear el enlace/);
  assert.doesNotMatch(text, /agotado/i);
  assert.match(words(await charge('p2')), /está agotado/);
});
