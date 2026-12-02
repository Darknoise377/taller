import test from 'node:test';
import assert from 'node:assert/strict';
import { quoteListing } from '../src/lib/meli/priceModel';
import { orderAmounts, orderCatalogBase, reportedCommission, summarizeOrders } from '../src/lib/meli/orderAmounts';

const settings = { defaultListingType: 'gold_special', extraMarginPercent: 5, fixedCostCOP: 3000,
  meliShippingCostCOP: 9200, freeShippingThresholdCOP: 80000 };

test('el precio redondeado al umbral incluye el flete configurado', () => {
  const free = { ...settings, defaultListingType: 'free', extraMarginPercent: 0, fixedCostCOP: 0 };
  assert.equal(quoteListing(79900, free).meliPrice, 79900);
  assert.equal(quoteListing(79901, free).meliPrice, 89200);
  assert.equal(quoteListing(80000, free).shippingCost, 9200);
});

test('Premium normaliza los registros anteriores y conserva el margen configurado', () => {
  const premium = quoteListing(100000, settings, 'gold_pro');
  assert.deepEqual(premium, quoteListing(100000, settings, 'gold_premium'));
  assert.equal(premium.meliCommissionRate, 18.5);
  assert.equal(premium.meliPrice % 100, 0);
  assert.ok(premium.netToSeller >= 100000 + premium.meliPrice * .05);
  assert.equal(quoteListing(50000, settings, 'free').meliCommissionAmount, 0);
});

const items = [{ item: { id: 'A' }, quantity: 2, unit_price: 10000, sale_fee: 500 },
  { item: { id: 'B' }, quantity: 3, unit_price: 20000, sale_fee: 0 }];
test('la base suma cada línea y distingue cero de una referencia desconocida', () => {
  const prices = new Map([['A', 7000], ['B', 12000]]);
  assert.equal(orderCatalogBase(items, prices), 50000);
  prices.set('B', 0);
  assert.equal(orderCatalogBase(items, prices), 14000);
  prices.delete('B');
  assert.equal(orderCatalogBase(items, prices), null);
  assert.equal(orderCatalogBase([], prices), null);
});

test('los cobros completos permiten comisión cero y excluyen pagos rechazados', () => {
  assert.equal(reportedCommission({ order_items: items }), 1000);
  assert.equal(reportedCommission({ payments: [{ status: 'approved', marketplace_fee: 0 },
    { status: 'rejected', marketplace_fee: 1500 }], order_items: items }), 0);
  assert.equal(reportedCommission({ order_items: [items[0], { quantity: 1 }] }), null);
});

const sale = { status: 'paid', rawPayload: { total_amount: 80000, order_items: items }, realShippingCost: 0 };
test('el neto usa una vez los cargos de la venta y conserva un flete real de cero', () => {
  const row = orderAmounts(sale, settings);
  assert.equal(row.commission, 1000);
  assert.equal(row.net, 79000);
  assert.equal(row.estimatedCommission, false);
  assert.equal(row.estimatedShipping, false);
});

test('solo estima cargos ausentes y aplica la tarifa de cada línea', () => {
  const row = orderAmounts({ status: 'paid', rawPayload: { order_items: [
    { unit_price: 10000, quantity: 2, sale_fee: 500 },
    { unit_price: 20000, quantity: 3, listing_type_id: 'gold_pro' },
  ] } }, settings);
  assert.equal(row.gross, 80000);
  assert.equal(row.commission, 12100);
  assert.equal(row.shipping, 9200);
  assert.equal(row.net, 58700);
  assert.equal(row.estimatedCommission, true);
});

test('ventas sin conciliar conservan su bruto y no inflan el neto', () => {
  const amounts = [sale, { ...sale, status: 'cancelled' }, { ...sale, status: 'payment_required' },
    { ...sale, rawPayload: { ...sale.rawPayload, payments: [{ transaction_amount_refunded: 500 }] } },
    { ...sale, realShippingCost: 9200, rawPayload: { ...sale.rawPayload, pack_id: 123 } }].map(order => orderAmounts(order, settings));
  const totals = summarizeOrders(amounts);
  assert.equal(totals.paid, 2);
  assert.equal(totals.included, 1);
  assert.equal(totals.gross, 160000);
  assert.equal(totals.net, 79000);
  assert.equal(totals.unsettled, 1);
  assert.equal(orderAmounts({ status: 'paid', rawPayload: {} }, settings).net, null);
});

test('un pack con una sola orden del vendedor conserva el flete atribuido', () => {
  const packSale = { ...sale, rawPayload: { ...sale.rawPayload, pack_id: 123 }, realShippingCost: 9200 };
  assert.equal(orderAmounts({ ...packSale, singleOrderPack: true }, settings).net, 69800);
  assert.equal(orderAmounts({ ...packSale, realShippingCost: 0 }, settings).net, 79000);
});
