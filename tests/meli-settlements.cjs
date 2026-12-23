// Run only after meli-inventory.cjs on an isolated test PostgreSQL database.
const assert = require('node:assert/strict');
const url = new URL(process.env.MELI_TEST_DATABASE_URL || 'file:///missing');
if (!['postgresql:','postgres:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname)
    || url.pathname!=='/meli_test' || url.search || url.hash) throw Error('Se requiere meli_test en localhost');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
global.fetch = async()=>{throw Error('Red externa deshabilitada');};
const {prisma:db} = require('../src/lib/prisma.ts');
const {meliApi}=require('../src/lib/meli/client.ts');
const {settlementBoard,saveSettlements,SettlementConflict}=require('../src/lib/meli/settlementService.ts');
const {compare}=require('../src/lib/meli/settlements.ts');
(async()=>{
  const token=await db.meliToken.findUniqueOrThrow({where:{id:1}});
  assert.equal(token.accessToken,'test');
  const sellerId=token.meliUserId;
  const ids=['91001','91002','91003','91004','91005','91006'];
  const scope={meliOrderId:{in:ids}};
  assert.equal(await db.meliOrder.count({where:scope}),0);
  const raw=(i)=>({id:Number(ids[i]),seller:{id:i===3?987:Number(sellerId)},currency_id:'COP',status:'paid',
    date_created:'2025-11-01T10:00:00-05:00',total_amount:12000,order_items:[{item:{id:'MCO1',title:'Filtro'},quantity:1}],
    buyer:{email:'oculto@example.test'},payments:[],...(i>=4?{pack_id:998877,shipping:{id:998877}}:{})});
  const change=(i,reference,amount=999975,version=0)=>({id:ids[i],expected:999975,version,
    credit:{amount,reference,credited:'2025-11-02'}});
  const payload=(changes,origin='manual')=>({sellerId,origin,action:'save',note:'Extracto de prueba',confirm:true,changes});
  const apply=input=>saveSettlements(input,'tester');
  const read=async()=> (await settlementBoard()).orders.filter(r=>ids.includes(r.id));
  meliApi.getPack=async id=>{assert.equal(id,'998877');return {orders:[{id:91005},{id:91006}]};};
  try {
    await db.meliOrder.createMany({data:ids.map((meliOrderId,i)=>({meliOrderId,status:'paid',rawPayload:raw(i),
      shipmentId:i>=4?'998877':null,realCommission:i===2?null:1000.25,realShippingCost:i>=4?2001:1000}))});
    const board=await read();
    assert.equal(board.length,5);
    assert.ok(!JSON.stringify(board).includes('oculto'));
    assert.equal(board.find(r=>r.id===ids[2]).expected,null);
    assert.equal(board.filter(r=>ids.slice(4).includes(r.id)).reduce((sum,r)=>sum+r.expected,0),1999850);
    const input=payload([change(0,'mp-10')]);
    await assert.rejects(apply({...input,sellerId:'5'}),SettlementConflict);
    await assert.rejects(apply(payload([change(3,'mp-11')])),SettlementConflict);
    await assert.rejects(apply(payload([{...change(2,'mp-12'),expected:null}])),SettlementConflict);
    await assert.rejects(apply({...input,confirm:false}));
    const wrong=change(1,'mp-13');
    wrong.credit.credited='2025-10-31';
    await assert.rejects(apply(payload([wrong])),SettlementConflict);
    const attempts=await Promise.allSettled([apply(input),apply(input),apply(input)]);
    assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
    assert.equal((await read()).find(r=>r.id===ids[0]).credit.amount,999975);
    const batch=payload([change(1,'mp-9'),{...change(4,'MP-10'),expected:999875}],'excel');
    await assert.rejects(apply(batch),SettlementConflict);
    assert.equal(await db.meliSettlement.count({where:scope}),1);
    batch.changes[1].credit.reference='MP-12';
    assert.deepEqual(await apply(batch),{saved:2});
    await assert.rejects(apply(batch),SettlementConflict);
    await assert.rejects(apply(payload([change(0,'MP-20',940000,1)],'excel')),SettlementConflict);
    await apply(payload([change(0,'MP-20',940000,1)]));
    const amended=(await read()).find(r=>r.id===ids[0]);
    assert.equal(amended.history.length,2);
    assert.equal(amended.history[0].actor,'tester');
    assert.equal(amended.history[0].credit.reference,'MP-10');
    assert.equal(compare(amended).delta,-59975);
    await db.meliOrder.update({where:{meliOrderId:ids[0]},data:{realCommission:2000}});
    await assert.rejects(apply(payload([change(0,'MP-30',0,2)])),SettlementConflict);
    await db.meliOrder.update({where:{meliOrderId:ids[0]},data:{rawPayload:{...raw(0),payments:[{transaction_amount_refunded:1000}]}}});
    assert.equal(compare((await read()).find(r=>r.id===ids[0])).state,'review');
    await apply(payload([{id:ids[0],expected:null,version:2,credit:null}]));
    const voided=(await read()).find(r=>r.id===ids[0]);
    assert.equal(voided.history.length,3);
    assert.equal(voided.credit,null);
    assert.equal((await db.meliOrder.findUniqueOrThrow({where:{meliOrderId:ids[0]}})).realCommission,2000);
    console.log('OK cobros, vendedor, fechas, paquetes, concurrencia, lote atómico, cambios, reembolsos e historial');
  } finally {
    await db.meliSettlement.deleteMany({where:scope});
    await db.meliOrder.deleteMany({where:scope});
  }
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
