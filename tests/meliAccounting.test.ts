import test from 'node:test';
import assert from 'node:assert/strict';
import { orderAmounts } from '../src/lib/meli/orderAmounts';
import { allocateShipping } from '../src/lib/meli/shippingAllocation';
import { quoteListing, priceBasis, comboBasis } from '../src/lib/meli/priceModel';
import { solvePrice } from '../src/lib/meli/officialPrice';

const config = { fixedCostCOP: 8200, extraMarginPercent: 0, defaultListingType: 'gold_special',
  meliShippingCostCOP: 10000, freeShippingThresholdCOP: 60000, fixedCostMode: 'shipping' };
const order = {
  meliOrderId: '1', createdAt: new Date(), status: 'paid', realCommission: 1936, realShippingCost: 8200,
  shipmentId: '123', rawPayload: { total_amount: 12100 }, purchaseCost: 1200, basePrice: 1900,
};

test('la provisión se sustituye con el flete y la preparación se descuenta una sola vez', () => {
  const estimate = quoteListing(1900, config);
  assert.equal(estimate.meliPrice, 12100);
  assert.equal(estimate.shippingCost, 8200);
  assert.equal(estimate.fixedCostCOP, 0);
  assert.equal(orderAmounts(order, config).contribution, null);
  assert.equal(orderAmounts({ ...order, operatingCost: 0 }, config).contribution, 764);
  assert.equal(orderAmounts({ ...order, operatingCost: 8200 }, config).contribution, -7436);
  assert.equal(orderAmounts({ ...order, operatingCost: 0, purchaseCost: null }, config).contribution, null);
  assert.equal(orderAmounts({ ...order, operatingCost: 0, realCommission: null }, config).contribution, null);
});

test('la tarifa cotizada ya incluye el cargo fijo, incluso si se supera el umbral al recalcular', async () => {
  const result = await solvePrice(41800, 'gold_special', { ...config, fixedCostMode: 'operating' }, async (price, free) =>
    ({ fee: Math.round(price * .16) + 900, fixed: 900, rate: 16, shipping: free ? 10000 : 0, freightSource: 'cotizado' }));
  assert.equal(result.meliPrice, 72500);
  assert.equal(result.net, 41800);
  assert.equal(result.hasFreeShipping, true);
  await assert.rejects(solvePrice(1900, 'gold_special', { ...config, fixedCostMode: 'unconfirmed' }, async () => {
    throw new Error('No debe consultar la API');
  }), /Di en Ajustes qué cubre el costo fijo/);
});

test('el envío de un pack verificado se reparte sin duplicarlo ni perder pesos por redondeo', () => {
  const rows = [1,2,3].map(i => ({ ...order, meliOrderId: String(i), rawPayload: { pack_id: 987, total_amount: 12000 } }));
  const verified = new Map([['987', ['1','2','3']]]);
  const result = allocateShipping(rows, verified);
  assert.deepEqual(Array.from(result.values()), [2733,2734,2733]);
  assert.equal(allocateShipping(rows.slice(1), verified).get('2'), null);
  assert.equal(allocateShipping(rows, new Map()).get('1'), null);
  assert.equal(orderAmounts({ ...rows[0], allocatedShipping: result.get('1') }, config).net, 7331);
  assert.equal(orderAmounts({ ...rows[0], allocatedShipping: null }, config).net, null);
});

test('una comisión menor que la de referencia permite mantenerse debajo del umbral de envío', async () => {
  const quote = await solvePrice(50500, 'gold_special', { ...config, fixedCostMode:'operating', fixedCostCOP:0 },
    async (price, free) => ({ fee: price * .1, fixed: 0, rate: 10, shipping: free ? 10000 : 0, freightSource:'estimado' }));
  assert.equal(quote.meliPrice,56200);
  assert.equal(quote.shipping,0);
  assert.equal(quote.net,50580);
});

test('el objetivo de ingreso protege los costos conocidos de repuestos y kits', () => {
  assert.equal(priceBasis(1800,2000),2000);
  assert.equal(priceBasis(1800,null),1800);
  assert.equal(comboBasis(4000,[{quantity:2,product:{cost:2500}},{quantity:1,product:{cost:500}}]),5500);
});

test('un reembolso o un costo de envío inválido impiden confirmar contribución', () => {
  const sale = {...order,operatingCost:0};
  assert.equal(orderAmounts({...sale,realShippingCost:-1},config).contribution,null);
  const refunded = orderAmounts({...sale,rawPayload:{total_amount:12100,payments:[{status:'approved',transaction_amount_refunded:100}]}},config);
  assert.equal(refunded.net,null);
  assert.equal(refunded.paid,false);
});

test('redondeo y margen objetivo se respetan aun cuando varían comisión y flete',async () => {
  for (const base of [1900,24200,39800,49999,60200,97000]) {
    for (const extraMarginPercent of [0,5,12.5]) {
      const quote = await solvePrice(base,'gold_special',{...config,extraMarginPercent}, async (price,free) =>
        ({fee:Math.round(price*.163)+1250, fixed:1250,rate:16.3,shipping:free?10800:8200,freightSource:'estimado'}));
      assert.equal(quote.meliPrice % 100,0);
      assert.ok(quote.net>=base+quote.meliPrice*extraMarginPercent/100);
      assert.equal(quote.net,quote.meliPrice-quote.fee-quote.shipping);
    }
  }
});
