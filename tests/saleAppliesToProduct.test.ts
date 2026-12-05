import assert from 'node:assert/strict';
import { test } from 'node:test';
import { saleAppliesToProduct } from '../src/lib/store/saleAppliesToProduct';

const scope = {
  mode: 'REAL', appliesTo: 'ALL', targetCategories: ['frenos'],
  targetProductIds: ['p1'], products: [{ productId: 'p2' }],
};

test('la oferta respeta el alcance y la primera coincidencia en el orden del servidor', () => {
  assert.equal(saleAppliesToProduct(scope, 'p3', 'otra'), true);
  const categorySale = { ...scope, appliesTo: 'CATEGORY' };
  const productSale = { ...scope, appliesTo: 'PRODUCT' };
  assert.equal(saleAppliesToProduct(categorySale, 'p2', 'otra'), false);
  assert.equal(saleAppliesToProduct(productSale, 'p2', 'frenos'), false);
  assert.equal([categorySale, productSale].find(s => saleAppliesToProduct(s, 'p1', 'frenos')), categorySale);
  assert.equal(saleAppliesToProduct(productSale, 'p1', 'otra'), true);
});

test('precio fijo usa exclusivamente los productos con precio asignado', () => {
  const fixed = { ...scope, mode: 'FIXED_PRICE' };
  assert.equal(saleAppliesToProduct(fixed, 'p1', 'frenos'), false);
  assert.equal(saleAppliesToProduct({ ...fixed, appliesTo: 'PRODUCT' }, 'p2', 'otra'), true);
  assert.equal(saleAppliesToProduct({ ...fixed, products: [] }, 'p2', 'frenos'), false);
});
