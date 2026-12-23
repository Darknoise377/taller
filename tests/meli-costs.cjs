// Execute after meli-inventory.cjs, only with a local, disposable database.
const assert = require('node:assert/strict');
const url = new URL(process.env.MELI_TEST_DATABASE_URL || 'file:///missing');
if (!['postgresql:','postgres:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname)
    || url.pathname!=='/meli_test' || url.search || url.hash) throw Error('Se requiere meli_test en localhost');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
global.fetch = async()=>{throw Error('Red externa deshabilitada');};
const {prisma:db} = require('../src/lib/prisma.ts');
const {applyCosts, CostConflict} = require('../src/lib/meli/applyCosts.ts');
const {orderLine} = require('../src/lib/meli/costImport.ts');
(async()=>{
  assert.equal((await db.meliToken.findUniqueOrThrow({where:{id:1}})).accessToken,'test');
  const product = ()=>db.product.findUniqueOrThrow({where:{id:'a'}});
  const sale = (meliOrderId='104')=>db.meliOrder.findUniqueOrThrow({where:{meliOrderId}});
  const original=await product();
  const old=await sale();
  const p={kind:'product',id:'a',name:original.name,ref:original.sku??'',cost:original.cost,
    preparation:null,next:original.cost+500,nextPreparation:null};
  const o={...orderLine(old),next:15000,nextPreparation:0};
  const submit=(...changes)=>applyCosts({confirm:true,changes},'test-costs');
  assert.equal(old.purchaseCost,null);
  await assert.rejects(()=>applyCosts({confirm:false,changes:[p]},'test-costs'));
  await assert.rejects(()=>submit(p,p));
  await assert.rejects(()=>submit({...p,next:0}));
  await assert.rejects(()=>submit({...o,nextPreparation:null}));
  await assert.rejects(()=>submit(p,{...o,cost:1000}),CostConflict);
  const refunded=await sale("102");
  await assert.rejects(()=>submit(p,{...orderLine(refunded),next:3000,nextPreparation:0}),CostConflict);
  assert.equal((await product()).cost,original.cost);
  const results=await Promise.allSettled([submit(p,o),submit(p,o)]);
  const success=results.filter(x=>x.status==='fulfilled');
  if (!success.length) throw results[0].reason;
  assert.equal(success.length,1);
  const {batch,orders,products}=success[0].value;
  assert.deepEqual([products,orders],[1,1]);
  const audit=await db.auditLog.findUniqueOrThrow({where:{id:batch}});
  assert.equal(audit.actorId,'test-costs');
  assert.equal(JSON.parse(audit.reason).changes.length,2);
  assert.equal((await product()).cost,p.next);
  assert.equal((await product()).price,original.price);
  assert.equal((await product()).stock,original.stock);
  assert.equal((await sale()).purchaseCost,15000);
  assert.equal((await sale()).operatingCost,0);
  assert.equal((await sale('103')).purchaseCost,null);
  await assert.rejects(()=>submit(p,o),CostConflict);
  await db.product.update({where:{id:'a'},data:{cost:original.cost}});
  await db.meliOrder.update({where:{meliOrderId:'104'},data:{purchaseCost:old.purchaseCost,operatingCost:old.operatingCost}});
  console.log('OK lote atómico, reembolso, auditoría, concurrencia, repetición e independencia del historial');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
