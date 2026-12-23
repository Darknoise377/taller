// Run only after meli-inventory.cjs on an isolated test PostgreSQL database.
const assert = require('node:assert/strict');
const url = new URL(process.env.MELI_TEST_DATABASE_URL || 'file:///missing');
if (!['postgresql:','postgres:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname)
    || url.pathname!=='/meli_test' || url.search || url.hash) throw Error('Se requiere meli_test en localhost');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
global.fetch = async()=>{throw Error('Red externa deshabilitada');};
const {prisma:db} = require('../src/lib/prisma.ts');
const {stockHistory,captureStock}=require('../src/lib/meli/stockCapture.ts');
const {inventoryStats,hourMs}=require('../src/lib/meli/stockHistory.ts');
(async()=>{
  const token=await db.meliToken.findUniqueOrThrow({where:{id:1}});
  assert.equal(token.accessToken,'test');
  const seller=token.meliUserId;
  const original=await db.product.findUniqueOrThrow({where:{id:'a'}});
  const part=await db.comboItem.findFirstOrThrow({where:{comboId:'kit',productId:'a'}});
  const start=Date.parse('2034-06-01T05:00:00Z');
  const at=h=>new Date(start+h*hourMs);
  const scope={sellerId:seller,day:{gte:new Date('2034-06-01'),lt:new Date('2034-06-10')}};
  const change=stock=>db.product.update({where:{id:'a'},data:{stock}});
  const recipe=quantity=>db.comboItem.update({where:{id:part.id},data:{quantity}});
  assert.equal(await db.meliStockDay.count({where:scope}),0);
  try {
    await change(9);
    assert.equal((await captureStock('999',at(0))).count,0);
    const attempts=await Promise.all([0,0,0].map(h=>captureStock(seller,at(h))));
    assert.equal(attempts.reduce((n,r)=>n+r.count,0),2);
    await change(0);
    assert.equal((await captureStock(seller,at(0.75))).count,0);
    assert.equal((await captureStock(seller,at(1))).count,2);
    const today=await stockHistory(seller,7,+at(1.25));
    assert.equal(today.current,2);
    assert.equal(today.series.length,0);
    await change(6);
    for(let i=2;i<168;i++) await captureStock(seller,at(i));
    const full=await stockHistory(seller,7,+at(168));
    const stats=inventoryStats(full,full);
    assert.equal(stats.get('MCO1').average,(9+166*6)/168);
    assert.equal(stats.get('MCO2').average,(4+166*3)/168);
    assert.equal(stats.get('MCO2').completeDays,7);
    assert.equal(stats.get('MCO1').zeros,1);
    assert.equal(stats.get('MCO2').days[0].max,4);
    assert.equal((await stockHistory('999',7,+at(168))).series.length,0);
    await captureStock(seller,at(168));
    await recipe(3);
    await captureStock(seller,at(169));
    const later=await stockHistory(seller,7,+at(192));
    const gap=inventoryStats(later,later);
    assert.equal(gap.get('MCO2').changed,true);
    assert.equal(gap.get('MCO1').average,null);
    assert.equal(gap.get('MCO1').observed,146);
    assert.equal(gap.get('MCO2').days.at(-1).min,2);
    console.log('OK concurrencia, aislamiento, 168 horas, stock cero, corte de Bogotá y cambios de kit');
  } finally {
    await change(original.stock);
    await recipe(part.quantity);
    await db.meliStockDay.deleteMany({where:scope});
  }
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
