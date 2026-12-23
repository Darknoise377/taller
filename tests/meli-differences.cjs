// Run only after meli-inventory.cjs on an isolated test PostgreSQL database.
const assert = require('node:assert/strict');
const url = new URL(process.env.MELI_TEST_DATABASE_URL || 'file:///missing');
if (!['postgresql:','postgres:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname)
    || url.pathname!=='/meli_test' || url.search || url.hash) throw Error('Se requiere meli_test en localhost');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
global.fetch = async()=>{throw Error('Red externa deshabilitada');};
const {prisma:db} = require('../src/lib/prisma.ts');
const {settlementBoard,saveSettlements,saveExplanation,SettlementConflict}=require('../src/lib/meli/settlementService.ts');
const {difference}=require('../src/lib/meli/differences.ts');
(async()=>{
  const token=await db.meliToken.findUniqueOrThrow({where:{id:1}});
  assert.equal(token.accessToken,'test');
  const sellerId=token.meliUserId;
  const id='95102';
  const where={meliOrderId:id};
  assert.equal(await db.meliOrder.count({where}),0);
  const raw={id:Number(id),seller:{id:Number(sellerId)},currency_id:'COP',status:'paid',
    date_created:'2025-11-01T10:00:00-05:00',total_amount:12000,payments:[]};
  const basis={gross:1200000,fee:100025,freight:100000};
  const credit={reference:'CONF-95102',amount:899950,credited:'2025-11-02'};
  const record=(version,c)=>saveSettlements({sellerId,action:'save',origin:'manual',confirm:true,note:'Extracto 1',
    changes:[{id,version,expected:999975,credit:c}]},'admin');
  const read=async()=> (await settlementBoard()).orders.find(r=>r.id===id);
  const receipt=()=>db.meliSettlement.findUniqueOrThrow({where});
  const base={action:'explain',sellerId,id,confirm:true,version:1,intent:'explain',note:'Extracto del día',
    basis,expected:999975,received:credit.amount,lines:[{reason:'withholding',amount:-100000}]};
  const write=(changes={})=>saveExplanation({...base,...changes},'tester');
  try {
    await db.meliOrder.create({data:{...where,status:'paid',rawPayload:raw,realCommission:1000.25,realShippingCost:1000}});
    await record(0,credit);
    await assert.rejects(write({sellerId:'999'}),SettlementConflict);
    await assert.rejects(write({confirm:false}));
    await assert.rejects(write({actor:'otro'}));
    await assert.rejects(write({lines:[{reason:'other',amount:-100026}]}),SettlementConflict);
    await assert.rejects(write({lines:[{reason:'other',amount:1}]}),SettlementConflict);
    await assert.rejects(write({lines:[]}),SettlementConflict);
    const attempts=await Promise.allSettled([write(),write(),write()]);
    assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
    assert.equal((await receipt()).version,2);
    assert.equal(difference(await read()).remaining,-25);
    await assert.rejects(write({version:2}),SettlementConflict);
    await assert.rejects(record(1,credit),SettlementConflict);
    const closed={version:2,lines:[...base.lines,{reason:'shipping',amount:-25}]};
    await write(closed);
    assert.equal(difference(await read()).stage,'resolved');
    const saved=await receipt();
    assert.equal(saved.amount.toNumber(),8999.50);
    assert.equal(saved.reference,credit.reference);
    assert.equal(saved.history[2].actor,'tester');
    assert.equal(saved.history[2].explanation.lines.length,2);
    await write({intent:'reopen',version:3,lines:[]});
    assert.equal(difference(await read()).remaining,-100025);
    await write({...closed,version:4});
    await db.meliOrder.update({where,data:{realCommission:1100.25,realShippingCost:900}});
    assert.equal(difference(await read()).stage,'changed');
    await assert.rejects(write({version:5}),SettlementConflict);
    await record(5,{...credit,amount:850000});
    assert.equal(difference(await read()).remaining,-149975);
    await db.meliOrder.update({where,data:{rawPayload:{...raw,payments:[{transaction_amount_refunded:50}]}}});
    assert.equal(difference(await read()).stage,'blocked');
    await assert.rejects(write({version:6,received:850000,basis:{gross:1200000,fee:110025,freight:90000}}),SettlementConflict);
    assert.equal((await receipt()).history.length,6);
    console.log('OK desglose, saldo parcial, simultaneidad, importe original, cambio de base, corrección y reapertura');
  } finally {
    await db.meliSettlement.deleteMany({where});
    await db.meliOrder.deleteMany({where});
  }
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
