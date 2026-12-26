import { test } from 'node:test';
import assert from 'node:assert/strict';

const offer = { id: 'o1', discount: 10, mode: 'REAL', targetPrice: null, appliesTo: 'PRODUCT', targetCategories: [], targetProductIds: ['p1'], products: [] };
const combo = { id: 'c1', price: 90_000, stock: 10, isActive: true, expiresAt: null, items: [{ quantity: 2, product: { price: 50_000, stock: 5 } }] };
let combosAskedWith: unknown;
Object.assign(globalThis, { prisma: {
  product: { findMany: async () => [{ id: 'p1', name: 'FILTRO', price: 50_000, category: 'filtros', stock: 3 }] },
  flashSale: { findMany: async () => [offer] },
  combo: { findMany: async ({ where }: { where: unknown }) => { combosAskedWith = where; return [combo]; } },
} });

// The order charges the price with the offers of the moment: the buyer has to see that same one before paying.
test('el carrito puede preguntar el precio con oferta y las unidades de ahora', async () => {
  const { GET } = await import('../src/app/api/cart/availability/route');
  const response = await GET(new Request('https://tienda.test/api/cart/availability?items=p1:2,p9:1&combos=c1:1,c9:1'));
  assert.equal(response.status, 200);
  const { items, combos } = await response.json();
  assert.deepEqual(items.map(({ productId, price, inStock, available }: Record<string, unknown>) => [productId, price, inStock, available]), [['p1', 45_000, 3, true], ['p9', 0, 0, false]]);
  // Its parts allow two, whatever the combo says.
  assert.deepEqual(combos, [{ comboId: 'c1', price: 90_000, inStock: 2 }, { comboId: 'c9', price: 0, inStock: 0 }]);
  assert.match(JSON.stringify(combosAskedWith), /"isActive":true.*"expiresAt"/, 'un combo apagado o vencido no se puede pagar');
});

test('sin nada que preguntar no consulta la base', async () => {
  const { GET } = await import('../src/app/api/cart/availability/route');
  assert.deepEqual(await (await GET(new Request('https://tienda.test/api/cart/availability?items='))).json(), { available: true, items: [], combos: [] });
});
