import { test } from 'node:test';
import assert from 'node:assert/strict';

const promotion = { code: 'MOTO10', discount: 10, description: '', isActive: true, expiresAt: null as Date | null, appliesTo: 'ALL', targetCategories: [], targetProductIds: [] };
const offer = { id: 'o1', discount: 5, mode: 'REAL', targetPrice: null, appliesTo: 'PRODUCT', targetCategories: [], targetProductIds: ['p1'], products: [] };
Object.assign(globalThis, { prisma: {
  seller: { findUnique: async ({ where }: { where: { code: string } }) => where.code === 'ANA' ? { id: 's1', name: 'Ana', code: 'ANA', userId: 'u1' } : null },
  promotion: { findFirst: async ({ where }: { where: { code: string } }) => where.code === promotion.code ? promotion : null },
  flashSale: { findMany: async () => [offer] },
} });

/** What the payment page receives when a buyer writes a code. */
async function apply(code: string, ...parts: string[]) {
  const { GET } = await import('../src/app/api/codes/validate/route');
  const items = JSON.stringify(parts.map((id) => ({ id, category: 'filtros' })));
  const response = await GET(new Request(`https://tienda.test/api/codes/validate?code=${encodeURIComponent(code)}&items=${encodeURIComponent(items)}`));
  return { status: response.status, ...await response.json() };
}

test('un código sirve aunque se escriba en minúsculas y con espacios', async () => {
  const { status, type, data } = await apply(' moto10 ', 'p2');
  assert.deepEqual([status, type, data.discount], [200, 'promotion', 10]);
});

test('de quien vende solo se sabe el nombre y el código', async () => {
  assert.deepEqual(await apply('ana', 'p1'), { status: 200, type: 'seller', data: { id: 's1', name: 'Ana', code: 'ANA' } });
});

// The page said «applied» and took the money off; only when paying the order answered that the code had expired.
test('un código vencido se dice antes de pagar', async (t) => {
  promotion.expiresAt = new Date(Date.now() - 1000);
  t.after(() => { promotion.expiresAt = null; });
  assert.deepEqual(await apply('MOTO10', 'p2'), { status: 400, error: 'Ese código ya venció.' });
});

test('si el código no sirve, dice por qué con palabras de todos los días', async () => {
  assert.deepEqual(await apply('NADA', 'p2'), { status: 404, error: 'No encontramos ese código. Revísalo e intenta de nuevo.' });
  assert.deepEqual(await apply('MOTO10', 'p2', 'p1'), { status: 409, error: 'Un repuesto de tu carrito ya tiene oferta, y el código no se suma a ella.' });
});
