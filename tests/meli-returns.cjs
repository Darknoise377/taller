// Run only after meli-inventory.cjs on an isolated test PostgreSQL database.
const assert = require('node:assert/strict');
const url = new URL(process.env.MELI_TEST_DATABASE_URL || 'file:///missing');
if (!['postgresql:','postgres:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname)
    || url.pathname!=='/meli_test' || url.search || url.hash) throw Error('Se requiere meli_test en localhost');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
global.fetch = async()=>{throw Error('Red externa deshabilitada');};
const {prisma:db} = require('../src/lib/prisma.ts');
const {saveOrder}=require('../src/lib/meli/inventory.ts');
const {returnBoard,receiveReturn}=require('../src/lib/meli/returnService.ts');
const {ReturnConflict}=require('../src/lib/meli/returns.ts');

(async()=>{
  const token=await db.meliToken.findUniqueOrThrow({where:{id:1}});
  assert.equal(token.accessToken,'test');
  const sellerId=token.meliUserId;
  const ids=['99001','99002','99003','99004','99005'];
  const product='qa-returns-filter';
  const kit='qa-returns-kit';
  const item='MCO9910099';
  const line={id:product,accepted:1,damaged:0,missing:0};
  const sale=(order,status)=>({id:Number(order),status,seller:{id:Number(sellerId)},currency_id:'COP',
    order_items:[{item:{id:item,title:'Prueba'},quantity:1,unit_price:22000}],date_created:new Date().toISOString()});
  const record=(orderId,version=0,lines=[line])=>({action:'receive',orderId,version,confirm:true,sellerId,lines,note:'Prueba recepción'});
  const send=data=>receiveReturn(data,'test-admin');
  const scope={meliOrderId:{in:ids}};
  const jobs={type:'MELI_STOCK',payload:{path:['comboId'],equals:kit}};
  const balance=async()=>{
    const p=await db.product.findUniqueOrThrow({where:{id:product}});
    const c=await db.combo.findUniqueOrThrow({where:{id:kit}});
    return [p.stock,c.stock,c.soldCount];
  };
  const read=async id=>(await returnBoard()).orders.find(row=>row.id===id);
  const prepare=async id=>{
    await saveOrder(sale(id,'paid'),0,false);
    await saveOrder(sale(id,'refunded'),0,false);
  };
  assert.equal(await db.meliOrder.count({where:scope}),0);
  assert.equal(await db.product.count({where:{id:product}}),0);
  assert.equal(await db.combo.count({where:{id:kit}}),0);
  assert.equal(await db.job.count({where:jobs}),0);
  try {
    await db.product.create({data:{id:product,name:'Filtro prueba',category:'frenos',description:'QA',cost:4000,price:10000,stock:20,currency:'COP'}});
    await db.combo.create({data:{id:kit,name:'Kit QA',slug:kit,description:'QA',price:22000,originalPrice:26000,
      stock:10,items:{create:[{productId:product,quantity:1},{productId:product,quantity:2}]}}});
    await db.meliListing.create({data:{comboId:kit,meliItemId:item,meliPrice:22000}});
    await prepare(ids[0]);
    assert.deepEqual(await balance(),[17,9,1]);
    const input=record(ids[0]);
    await assert.rejects(send({...input,sellerId:'different'}),ReturnConflict);
    await assert.rejects(send({...input,confirm:false}));
    await assert.rejects(send({...input,lines:[{...line,id:'a'}]}),ReturnConflict);
    const attempts=await Promise.allSettled([send(input),send(input),send(input)]);
    assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
    assert.equal(attempts.filter(r=>r.status==='rejected' && r.reason instanceof ReturnConflict).length,2);
    assert.deepEqual(await balance(),[18,9,1]);
    const partial=await read(ids[0]);
    assert.equal(partial.parts[0].pending,2);
    assert.equal(partial.history.length,1);
    assert.equal(partial.history[0].actorId,'test-admin');
    await assert.rejects(send(record(ids[0],1,[{...line,accepted:3}])),ReturnConflict);
    await saveOrder(sale(ids[0],'cancelled'),0,true);
    assert.deepEqual(await balance(),[18,9,1]);
    const jobsBefore=await db.job.count({where:jobs});
    const result=await send(record(ids[0],1,[{...line,accepted:0,damaged:1,missing:1}]));
    assert.deepEqual(result,{pending:0,restocked:0,reviewKits:true});
    assert.equal(await db.job.count({where:jobs}),jobsBefore);
    assert.equal((await read(ids[0])).open,false);
    await assert.rejects(send(record(ids[0],2)),ReturnConflict);
    await prepare(ids[1]);
    await send(record(ids[1]));
    await send(record(ids[1],1,[{...line,accepted:2}]));
    assert.deepEqual(await balance(),[18,9,1]);
    assert.deepEqual((await read(ids[1])).history[1].kits,[kit]);
    await prepare(ids[2]);
    await db.comboItem.updateMany({where:{comboId:kit},data:{quantity:2}});
    const changed=await send(record(ids[2],0,[{...line,accepted:3}]));
    assert.equal(changed.reviewKits,true);
    assert.equal((await read(ids[2])).unrestoredKits,1);
    assert.deepEqual(await balance(),[18,8,2]);
    await prepare(ids[3]);
    await db.meliOrder.update({where:{meliOrderId:ids[3]},data:{rawPayload:{...sale(ids[3],'refunded'),seller:{id:999}}}});
    assert.equal(await read(ids[3]),undefined);
    await assert.rejects(send(record(ids[3])),ReturnConflict);
    await prepare(ids[4]);
    await db.meliOrder.update({where:{meliOrderId:ids[4]},data:{stockSnapshot:{products:[],combos:[]}}});
    assert.ok((await read(ids[4])).blocked);
    await assert.rejects(send(record(ids[4])),ReturnConflict);
    assert.deepEqual(await balance(),[10,6,4]);
    assert.equal(await db.meliReturnEvent.count({where:scope}),5);
    console.log('OK recepción parcial, concurrencia, daños, faltantes, reintentos, cambio de kit, cuenta y auditoría');
  } finally {
    await db.meliReturnEvent.deleteMany({where:scope});
    await db.meliOrder.deleteMany({where:scope});
    await db.job.deleteMany({where:jobs});
    await db.meliListing.deleteMany({where:{comboId:kit}});
    await db.comboItem.deleteMany({where:{comboId:kit}});
    await db.combo.deleteMany({where:{id:kit}});
    await db.product.deleteMany({where:{id:product}});
  }
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
