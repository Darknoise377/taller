// Run only after meli-inventory.cjs on an isolated test PostgreSQL database.
const assert = require('node:assert/strict');
const url = new URL(process.env.MELI_TEST_DATABASE_URL || 'file:///missing');
if (!['postgresql:','postgres:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname)
    || url.pathname!=='/meli_test' || url.search || url.hash) throw Error('Se requiere meli_test en localhost');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
global.fetch = async()=>{throw Error('Red externa deshabilitada');};
const {prisma:db} = require('../src/lib/prisma.ts');
const {saveInbound,InboundConflict}=require('../src/lib/meli/inboundOrders.ts');
const {planCatalog}=require('../src/lib/meli/priceReview.ts');
const {buildPlan,defaults}=require('../src/lib/meli/planning.ts');
const {paidSales}=require('../src/lib/meli/analytics.ts');
(async()=>{
  const token=await db.meliToken.findUniqueOrThrow({where:{id:1}});
  assert.equal(token.accessToken,'test');
  const sellerId=token.meliUserId;
  const product=()=>db.product.findUniqueOrThrow({where:{id:'a'}});
  const original=await product();
  const before=await db.job.aggregate({_max:{id:true}});
  const create={sellerId,action:'create',confirm:true,supplier:'QA proveedor',reference:'COMPRA-700',
    expected:'2031-05-13',lines:[{productId:'a',quantity:12,unitCost:4500},{productId:'b',quantity:4,unitCost:null}]};
  const apply=payload=>saveInbound(payload,'test-inbound');
  const scope={supplier:create.supplier,sellerId};
  assert.equal(await db.meliInboundOrder.count({where:scope}),0);
  const sales=paidSales([{meliOrderId:'900',status:'paid',stockSnapshot:{products:[{id:'a',quantity:30}]},
    rawPayload:{date_created:'2031-05-10T12:00:00Z',total_amount:90000}}],null);
  const state=async()=>{
    const {offers,parts,inbound}=await planCatalog(sellerId);
    const plan=buildPlan(sales,offers,parts,[],defaults,Date.parse('2031-05-12T20:00:00Z'),inbound);
    return {order:inbound.find(o=>o.supplier===create.supplier),row:plan.stock[0]};
  };
  try {
    await assert.rejects(()=>apply({...create,confirm:false}));
    await assert.rejects(()=>apply({...create,expected:'2031-02-29'}));
    await assert.rejects(()=>apply({...create,lines:[create.lines[0],create.lines[0]]}));
    await assert.rejects(()=>apply({...create,sellerId:'wrong'}),InboundConflict);
    await db.product.update({where:{id:'a'},data:{stock:2}});
    const order=await apply(create);
    await assert.rejects(()=>apply({...create,supplier:' QA    PROVEEDOR ',reference:'compra-700'}),e=>e.code==='P2002');
    assert.equal((await state()).row.buy,10);
    assert.equal((await product()).stock,2);
    const receive={sellerId,confirm:true,action:'receive',id:order.id,version:1,lines:[{productId:'a',quantity:5}]};
    await assert.rejects(()=>apply({...receive,lines:[...receive.lines,{productId:'b',quantity:5}]}),InboundConflict);
    assert.equal((await product()).stock,2);
    assert.equal((await state()).order.version,1);
    const other=await db.product.findUniqueOrThrow({where:{id:'b'}});
    try {
      await db.product.update({where:{id:'b'},data:{stock:2147483647}});
      await assert.rejects(()=>apply({...receive,lines:[...receive.lines,{productId:'b',quantity:1}]}),InboundConflict);
      assert.equal((await product()).stock,2,'si falla la segunda línea se revierte la primera');
      assert.equal((await state()).order.version,1);
    } finally {await db.product.update({where:{id:'b'},data:{stock:other.stock}});}
    const results=await Promise.allSettled([apply(receive),apply(receive)]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    assert.equal((await product()).stock,7);
    const partial=await state();
    assert.equal(partial.row.inbound,7);
    assert.equal(partial.row.buy,10);
    assert.equal(partial.order.events.length,2);
    assert.equal((await product()).cost,original.cost);
    const jobs=await db.job.findMany({where:{type:'MELI_STOCK',id:{gt:before._max.id??0}}});
    assert.equal(jobs.length,2);
    assert.ok(jobs.some(j=>j.payload.comboId==='kit'));
    await apply({action:'reschedule',sellerId,confirm:true,id:order.id,version:2,expected:'2031-05-11'});
    assert.equal((await state()).row.delayed,7);
    await apply({action:'cancel',sellerId,confirm:true,id:order.id,version:3,reason:'Cierre del saldo'});
    assert.equal((await state()).row.buy,17);
    assert.equal((await product()).stock,7);
    await assert.rejects(()=>apply({...receive,version:4}),InboundConflict);
    const another=await apply({...create,reference:'COMPRA-701',lines:[create.lines[0]]});
    const done=await apply({...receive,id:another.id,lines:[{productId:'a',quantity:12}]});
    assert.equal(done.status,'received');
    assert.equal((await product()).stock,19);
    await assert.rejects(()=>apply({...receive,id:another.id,version:2}),InboundConflict);
    assert.equal((await planCatalog('999')).inbound.length,0);
    console.log('OK alta, versión, proveedor duplicado, recepción parcial y total, rollback, saldo cancelado y cola de kits');
  } finally {
    await db.product.update({where:{id:'a'},data:{stock:original.stock}});
    await db.job.deleteMany({where:{type:'MELI_STOCK',id:{gt:before._max.id??0}}});
    await db.meliInboundOrder.deleteMany({where:scope});
  }
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
