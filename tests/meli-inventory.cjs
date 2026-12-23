const assert = require("node:assert/strict");
// Execute explicitly with node --import tsx against an empty, disposable local database.
const url = new URL(process.env.MELI_TEST_DATABASE_URL || 'file:///missing');
if (!['postgresql:', 'postgres:'].includes(url.protocol) || !['127.0.0.1', 'localhost'].includes(url.hostname)
    || url.pathname !== '/meli_test' || url.search || url.hash) {
    throw Error('Se requiere MELI_TEST_DATABASE_URL para una base meli_test vacía en localhost');
}
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
global.fetch = async () => { throw Error('Red externa deshabilitada en la prueba'); };
const { prisma: db } = require("../src/lib/prisma.ts");
const { saveOrder } = require("../src/lib/meli/inventory.ts");
const { meliApi } = require("../src/lib/meli/client.ts");
const { drainMeliJobs } = require("../src/lib/meli/jobs.ts");
const { syncProduct } = require("../src/lib/meli/sync.ts");
const { reconcileOrders } = require("../src/lib/meli/reconcile.ts");
(async () => {
    for (const name of ['job', 'meliOrder', 'meliListing', 'comboItem', 'combo', 'product', 'meliConfig', 'meliToken', 'meliPublicationGuard'])
        assert.equal(await db[name].count(), 0, 'La base de prueba debe estar vacía');
    await db.meliConfig.create({ data: { fixedCostMode: 'operating', fixedCostCOP: 3500 } });
    await db.meliToken.create({ data: { accessToken: 'test', refreshToken: 'test', expiresAt: new Date(0), meliUserId: '123' } });
    for (const id of ['a', 'b'])
        await db.product.create({ data: { id, name: id, description: 'qa', category: "frenos", price: 12000, cost: 5000, stock: 12, currency: 'COP', meliExport: true } });
    await db.combo.create({ data: { id: 'kit', name: 'Kit', description: 'qa', slug: 'kit', price: 30000, originalPrice: 36000, currency: 'COP', stock: 5, items: { create: [{ productId: 'a', quantity: 2 }, { productId: 'b', quantity: 1 }] } } });
    await db.meliListing.createMany({ data: [{ productId: 'a', meliItemId: 'MCO1', meliPrice: 20100 }, { comboId: 'kit', meliItemId: 'MCO2', meliPrice: 40200 }] });
    const order = { id: 101, status: 'paid', seller: { id: 123 }, currency_id: 'COP', date_created: new Date().toISOString(), last_updated: new Date().toISOString(), total_amount: 60300, order_items: [{ item: { id: 'MCO1' }, quantity: 1, unit_price: 20100, sale_fee: 2600 }, { item: { id: 'MCO2' }, quantity: 1, unit_price: 40200, sale_fee: 4800 }] };
    const stocks = async () => [(await db.product.findUnique({ where: { id: 'a' } })).stock, (await db.product.findUnique({ where: { id: 'b' } })).stock, (await db.combo.findUnique({ where: { id: 'kit' } })).stock];
    await Promise.all(Array.from({ length: 4 }, () => saveOrder(order, 8200, false)));
    assert.deepEqual(await stocks(), [9, 11, 4]);
    assert.equal((await db.meliOrder.findFirst()).purchaseCost, 20000);
    assert.equal(await db.job.count(), 2);
    await saveOrder({ ...order, status: 'cancelled' }, 8200, true);
    await saveOrder({ ...order, status: 'cancelled' }, 8200, true);
    assert.deepEqual(await stocks(), [12, 12, 5]);
    await saveOrder({ ...order, id: 102, status: 'payment_required' }, 8200, false);
    assert.deepEqual(await stocks(), [12, 12, 5]);
    await saveOrder({ ...order, id: 102 }, 8200, false);
    await saveOrder({ ...order, id: 102, status: 'refunded' }, 8200, false);
    assert.deepEqual(await stocks(), [9, 11, 4]);
    await saveOrder({ ...order, id: 103, order_items: [...order.order_items, { quantity: 1, item: { id: 'MCO9' } }] }, 8200, false);
    assert.deepEqual(await stocks(), [9, 11, 4]);
    assert.equal((await db.meliOrder.findUnique({ where: { meliOrderId: '103' } })).stockState, 'unmapped');
    await saveOrder({ ...order, id: 104, order_items: [{ quantity: 10, item: { id: 'MCO1' } }] }, 0, false);
    assert.deepEqual(await stocks(), [9, 11, 4]);
    // The version before this control debited on import and stored no remote date.
    for (const [id, status] of [['105', 'paid'], ['106', 'payment_required']])
        await db.meliOrder.create({ data: { meliOrderId: id, status, rawPayload: {} } });
    await saveOrder({ ...order, id: 105 }, 8200, false);
    await saveOrder({ ...order, id: 106 }, 8200, false);
    assert.deepEqual(await stocks(), [9, 11, 4]);
    assert.equal(await db.meliOrder.count({ where: { stockState: 'legacy' } }), 2);
    console.log('OK concurrencia, kits, costos, cancelación, pago pendiente, devolución, faltantes y stock insuficiente');
    meliApi.getItem = async () => { throw Error('timeout'); };
    await assert.rejects(() => syncProduct('a'));
    assert.equal(await db.meliListing.count(), 2);
    const updates = [];
    meliApi.getItem = async () => ({ status: 'paused', sub_status: [] });
    meliApi.updateItem = async (id, payload) => { updates.push(payload); return { status: 'paused' }; };
    await drainMeliJobs(30);
    assert(updates.length > 0);
    assert(updates.every(x => !x.price && !x.status));
    meliApi.getOrder = async () => { throw Error('falla remota'); };
    await db.job.create({ data: { type: 'MELI_ORDER_RETRY', payload: { orderId: '101' } } });
    await drainMeliJobs();
    assert.equal(await db.job.count({ where: { status: 'PENDING', attempts: 1 } }), 1);
    meliApi.getMe = async () => ({ id: 123 });
    meliApi.searchOrders = async (_, limit, offset) => ({ results: Array.from({ length: Math.min(limit, 62 - offset) }, (_, i) => ({ id: 500 + i + offset })), paging: { total: 62 } });
    assert.equal(await reconcileOrders(), 62);
    assert.equal(await reconcileOrders(), 0);
    const { receiveReturn } = require("../src/lib/meli/returnService.ts");
    const receipt={action:'receive',confirm:true,sellerId:'123',orderId:'102',version:0,note:'Paquete completo',
      lines:[{id:'a',accepted:3,damaged:0,missing:0},{id:'b',accepted:1,damaged:0,missing:0}]};
    await receiveReturn(receipt,'test');
    await assert.rejects(() => receiveReturn(receipt,'test'));
    assert.equal((await db.combo.findUniqueOrThrow({where:{id:'kit'}})).soldCount,0);
    assert.deepEqual(await stocks(), [12, 12, 5]);
    console.log('OK devolución física única');
    const { markCounted } = require("../src/lib/meli/inventory.ts");
    await markCounted("104");
    await assert.rejects(() => markCounted("104"));
    await saveOrder({ ...order, id: 104 }, 8200, false);
    assert.deepEqual(await stocks(), [12, 12, 5]);
    console.log('OK conteo manual');
    console.log('OK pausas manuales, error remoto, reintento persistente y conciliación de 62 órdenes');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
