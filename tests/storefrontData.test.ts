import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogHref } from '../src/constants/productCategories';

const row = {
  id: 'p1', name: 'Filtro', description: 'Para moto', price: 25_000, currency: 'COP', imageUrl: null, images: ['/1.jpg', '/2.jpg'], category: 'motor',
  brand: 'BAJAJ', sizes: [], colors: [], stock: 3, slug: 'filtro', createdAt: new Date(0), updatedAt: new Date(0),
};
let failures = 0;
let calls = 0;
Object.assign(globalThis, { prisma: {
  product: { findMany: async () => {
    calls++;
    if (failures-- > 0) throw new Error('la base no responde');
    return [row];
  } },
  pageView: { groupBy: async () => [] },
} });

test('una falla momentánea de la base no deja la portada sin productos', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { getMostSeenForHome } = await import('../src/lib/seo/queries');
  failures = 2; calls = 0;
  assert.deepEqual((await getMostSeenForHome()).map(product => product.slug), ['filtro']);
  assert.equal(calls, 3);
});

// The maker was read and never arrived, and each card carried the whole description and every photo.
test('cada tarjeta recibe la marca y una foto, sin la descripción', async () => {
  const { getMostSeenForHome } = await import('../src/lib/seo/queries');
  failures = 0;
  const [card] = await getMostSeenForHome();
  assert.deepEqual([card.brand, card.images, card.description], ['BAJAJ', ['/1.jpg'], undefined]);
});

test('si la base sigue caída, avisa en vez de guardar una página vacía', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { getMostSeenForHome } = await import('../src/lib/seo/queries');
  failures = Infinity;
  await assert.rejects(getMostSeenForHome(), /la base no responde/);
});

test('un teléfono sin URLSearchParams.size (iOS 16 o anterior) también conserva los filtros', (t) => {
  const size = Object.getOwnPropertyDescriptor(URLSearchParams.prototype, 'size')!;
  Object.defineProperty(URLSearchParams.prototype, 'size', { configurable: true, value: undefined });
  t.after(() => Object.defineProperty(URLSearchParams.prototype, 'size', size));
  assert.equal(catalogHref('frenos', new URLSearchParams('sort=price_asc')), '/products/category/frenos?sort=price_asc');
});

test('si la base tarda en fallar, no alarga la espera de quien visita. Al compilar sí insiste', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.timers.enable({ apis: ['Date'] });
  t.after(() => { delete process.env.NEXT_PHASE; });
  const { fromDatabase } = await import('../src/lib/seo/queries');
  const attempts = async () => {
    let n = 0;
    await assert.rejects(fromDatabase(async () => { n++; t.mock.timers.tick(5_000); throw new Error('sin respuesta'); }), /sin respuesta/);
    return n;
  };
  assert.equal(await attempts(), 1);
  process.env.NEXT_PHASE = 'phase-production-build';
  assert.equal(await attempts(), 3);
});

test('las direcciones viejas con ?category= llevan a su categoría, y las búsquedas quedan fuera de Google', async () => {
  const { default: config } = await import('../next.config');
  const redirects = await config.redirects!() as { source: string; destination: string; permanent: boolean; has: { key: string; value: string }[] }[];
  const [rule] = redirects.filter(redirect => redirect.source === '/products');
  assert.equal(rule.destination, '/products/category/:category');
  assert.equal(rule.permanent, false);
  const target = (value: string) => value.match(new RegExp(`^${rule.has[0].value}$`))?.groups?.category;
  assert.equal(target('frenos'), 'frenos');
  assert.equal(target('kit_arrastre'), 'kit_arrastre');
  for (const wrong of ['', 'otra', 'frenos/../admin', 'all']) assert.equal(target(wrong), undefined);

  const headers = await config.headers!();
  for (const key of ['q', 'search']) {
    const rule = headers.find(header => header.source === '/products' && header.has?.some(has => has.type === 'query' && has.key === key));
    assert.deepEqual(rule?.headers, [{ key: 'X-Robots-Tag', value: 'noindex, follow' }]);
  }
});

test('cada categoría tiene su dirección y conserva los demás filtros', () => {
  const from = (query: string) => new URLSearchParams(query);
  // A category page only shows its own, so the button for all of them leaves it.
  assert.equal(catalogHref('all', from('sort=price-asc&category=frenos')), '/products?sort=price-asc');
  assert.equal(catalogHref('all', from('')), '/products');
  assert.equal(catalogHref('cilindros', from('')), '/products/category/cilindros');
  assert.equal(catalogHref('frenos', from('q=pastilla&category=llantas')), '/products/category/frenos?q=pastilla');
  assert.equal(catalogHref('inventada', from('')), '/products');
});
