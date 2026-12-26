import { test } from 'node:test';
import assert from 'node:assert/strict';

const part = (data: object = {}) => ({
  id: '0b71c634-c891-40ae-b426-10a37e28c580', slug: 'kit-arrastre-dominar-250', name: 'KIT ARRASTRE DOMINAR 250 ORIGINAL BAJAJ', description: 'KIT COMPLETO: PIÑON & CORONA\u000b <42T>',
  price: 380600, currency: 'COP', imageUrl: null, images: ['https://res.cloudinary.com/x/image/upload/v1/kit.webp', 'https://res.cloudinary.com/x/image/upload/v1/kit-2.jpg'],
  sku: '36JF0209', brand: null, stock: 2, category: 'kit_arrastre', ...data,
});
const offer = (data: object) => ({ id: 'oferta', mode: 'REAL', discount: 10, targetPrice: null, appliesTo: 'ALL', targetCategories: [], targetProductIds: [], products: [], ...data });

// The first import keeps this database, so each test changes what is inside.
let store: { parts: object[]; sales: object[] };
Object.assign(globalThis, { prisma: { product: { findMany: async () => store.parts }, flashSale: { findMany: async () => store.sales } } });

/** The list that Google or Facebook read, with these parts and offers in the store. */
async function read(reader: 'google' | 'meta', parts: object[] = [part()], sales: object[] = []) {
  store = { parts, sales };
  const { GET } = await (reader === 'google' ? import('../src/app/api/feed/google/route') : import('../src/app/api/feed/meta/route'));
  const response = await GET();
  const xml = await response.text();
  const items = [...xml.matchAll(/<item>([^]*?)<\/item>/g)].map(([, item]) => (field: string) => [...item.matchAll(new RegExp(`<g:${field}>([^]*?)</g:${field}>`, 'g'))].map(([, value]) => value));
  return { response, xml, items };
}

test('cada repuesto va con su propio código, y no como variante de los demás de su tipo', async () => {
  const { xml, items } = await read('google', [part(), part({ id: '94178630-cd4a-4f6a-b93e-befb3b2dc315', slug: 'otro' })]);
  assert.deepEqual(items.map((field) => field('id')[0]), ['0b71c634-c891-40ae-b426-10a37e28c580', '94178630-cd4a-4f6a-b93e-befb3b2dc315']);
  assert.doesNotMatch(xml, /item_group_id/);
});

test('lleva el nombre legible, la marca, la referencia y el tipo de repuesto', async () => {
  const { items: [field, other] } = await read('google', [part(), part({ name: 'FAROLA NS 200', brand: 'UNIVERSAL', sku: 'farola con luz led' })]);
  assert.deepEqual([field('title'), field('brand'), field('mpn'), field('product_type')], [['Kit arrastre Dominar 250 original Bajaj'], ['Bajaj'], ['36JF0209'], ['Repuestos para moto &gt; Kit de arrastre']]);
  assert.match(field('link')[0], /\/products\/kit-arrastre-dominar-250$/);
  // Without a maker or a reference, nothing is made up.
  assert.deepEqual([other('brand'), other('mpn')], [[], []]);
});

test('el precio es el que cobra la tienda, con la rebaja aparte', async () => {
  const prices = async (sale?: object) => {
    const { items: [field] } = await read('google', [part()], sale ? [offer(sale)] : []);
    return [field('price')[0], field('sale_price')[0]];
  };
  assert.deepEqual(await prices(), ['380600.00 COP', undefined]);
  assert.deepEqual(await prices({}), ['380600.00 COP', '342540.00 COP']);
  // An offer that only draws a higher price beside the usual one is not a discount.
  assert.deepEqual(await prices({ mode: 'ANCHOR' }), ['380600.00 COP', undefined]);
  assert.deepEqual(await prices({ mode: 'FIXED_PRICE', products: [{ productId: part().id, targetPrice: 453000 }] }), ['453000.00 COP', undefined]);
});

// The brake pads are still saved in dollars: their page said $ 30.000 and this list, 30000.00 USD.
test('el precio va en pesos aunque el repuesto siga guardado en otra moneda', async () => {
  for (const reader of ['google', 'meta'] as const) {
    const { items: [field] } = await read(reader, [part({ currency: 'USD' })], [offer({})]);
    assert.deepEqual([field('price')[0], field('sale_price')[0]], ['380600.00 COP', '342540.00 COP']);
  }
});

test('Google y Facebook reciben la disponibilidad con sus palabras, también la de lo agotado', async () => {
  const parts = [part(), part({ stock: 0 })];
  const words = async (reader: 'google' | 'meta') => (await read(reader, parts)).items.map((field) => field('availability')[0]);
  assert.deepEqual([await words('google'), await words('meta')], [['in_stock', 'out_of_stock'], ['in stock', 'out of stock']]);
});

test('la lista se puede leer: texto válido, fotos que los dos aceptan y ningún repuesto sin foto', async () => {
  const { items: [field, ...rest], response } = await read('meta', [part(), part({ images: [] })]);
  assert.equal(rest.length, 0);
  assert.equal(field('description')[0], 'Kit completo: piñon &amp; corona &lt;42T&gt;');
  assert.deepEqual([...field('image_link'), ...field('additional_image_link')], ['https://res.cloudinary.com/x/image/upload/v1/kit.jpg', 'https://res.cloudinary.com/x/image/upload/v1/kit-2.jpg']);
  // They read it once a day: an old copy would give them yesterday's prices.
  assert.doesNotMatch(response.headers.get('cache-control') ?? '', /stale/);
});

test('robots.txt deja leer la lista y sigue cerrando el resto de /api', async () => {
  const { default: robots } = await import('../src/app/robots');
  const [rule] = [robots().rules].flat();
  const longest = (starts: string | string[] | undefined, path: string) => Math.max(0, ...[starts ?? []].flat().filter((start) => path.startsWith(start)).map((start) => start.length));
  const open = (path: string) => longest(rule.allow, path) >= longest(rule.disallow, path);
  assert.deepEqual(['/api/feed/google', '/api/feed/meta', '/api/orders', '/admin', '/products'].map(open), [true, true, false, false, true]);
});
