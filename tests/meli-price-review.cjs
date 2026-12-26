// Run only on the disposable database from meli-inventory.cjs and meli-channel.cjs.
const assert = require('node:assert/strict');
const url = new URL(process.env.MELI_TEST_DATABASE_URL || 'file:///missing');
if (!['postgresql:','postgres:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname)
    || url.pathname !== '/meli_test' || url.search || url.hash) throw Error('Solo se admite meli_test en localhost');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
global.fetch = async () => {throw Error('Prueba sin red');};
const {prisma:db} = require('../src/lib/prisma.ts');
const {meliApi} = require('../src/lib/meli/client.ts');
const {updateStockAndPrice} = require('../src/lib/meli/sync.ts');
const {planCatalog,propose,applyReview,resolveReview}=require('../src/lib/meli/priceReview.ts');
(async()=>{
  assert.equal((await db.meliToken.findUniqueOrThrow({where:{id:1}})).accessToken,'test');
  const seller='123', itemId='MCO1';
  const live={id:itemId,price:20000,available_quantity:5,status:'active',currency_id:'COP',seller_id:123,
    listing_type_id:'gold_special',category_id:'MCO55',shipping:{logistic_type:'drop_off',mode:'me2'}};
  let priceWrites=0, updates=0, rate=16, fail=false, discount=false;
  meliApi.getItem=async()=>({...live});
  meliApi.salePrice=async()=>({amount:live.price,currency_id:'COP',regular_amount:discount?24000:null});
  meliApi.fees=async p=>[{listing_type_id:'gold_special',sale_fee_amount:Math.round(+p.get('price')*rate/100),
    currency_id:'COP',sale_fee_details:{percentage_fee:rate,fixed_fee:0}}];
  meliApi.updateItem=async (id,body)=>{
    assert.equal(id,itemId);
    updates++;
    if ('price' in body) {
      assert.deepEqual(Object.keys(body),['price']);
      priceWrites++;
      live.price=body.price;
      if (fail) throw Error('Se perdió la respuesta');
    }
    return {...live};
  };
  meliApi.updateItemDescription=async()=>({});
  meliApi.getItemDescription=async()=>({plain_text:'Texto revisado'});
  const {offers}=await planCatalog(seller);
  assert.equal(offers.find(o=>o.itemId==='MCO2').cost,15000);
  discount=true;
  await assert.rejects(()=>propose(itemId,seller,10,20),/promoción/);
  discount=false;
  live.seller_id=456;
  await assert.rejects(()=>propose(itemId,seller,10,20),/cuenta/);
  live.seller_id=123;
  assert.ok((await propose(itemId,seller,10,1)).blocked);
  const stale=await propose(itemId,seller,10,20);
  assert.equal(stale.proposal.price,18500);
  rate=18;
  await assert.rejects(()=>applyReview(stale.id,seller),/Cambió/);
  rate=16;
  const moved=await propose(itemId,seller,10,20);
  let reads=0;
  meliApi.getItem=async()=>({...live,price:++reads===1?live.price:20100});
  await assert.rejects(()=>applyReview(moved.id,seller),/otro precio|Cambió/);
  meliApi.getItem=async()=>({...live});
  live.variations=[{id:123}];
  await assert.rejects(()=>propose(itemId,seller,10,20),/variantes/);
  live.variations=[];
  const expired=await propose(itemId,seller,10,20);
  await db.meliPriceReview.update({where:{id:expired.id},data:{createdAt:new Date(0)}});
  await assert.rejects(()=>applyReview(expired.id,seller),/venció/);
  assert.equal(priceWrites,0);
  const p=await propose(itemId,seller,10,20);
  const sent=await Promise.allSettled([applyReview(p.id,seller),applyReview(p.id,seller)]);
  if (!sent.some(r=>r.status==='fulfilled')) console.log(sent);
  assert.equal(sent.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(priceWrites,1);
  await updateStockAndPrice('a');
  assert.equal(priceWrites,1);
  assert.equal(updates,2);
  await resolveReview(itemId,p.id,seller,true);
  live.price=20000;fail=true;
  const uncertain=await propose(itemId,seller,10,20);
  await assert.rejects(()=>applyReview(uncertain.id,seller),/No sabemos si el precio cambió/);
  await assert.rejects(()=>applyReview(uncertain.id,seller));
  await db.meliPriceReview.update({where:{id:uncertain.id},data:{updatedAt:new Date(0)}});
  assert.equal((await resolveReview(itemId,uncertain.id,seller,false)).status,'applied');
  await resolveReview(itemId,uncertain.id,seller,true);
  assert.equal(priceWrites,2);
  console.log('OK promociones, vendedor, caducidad, tarifa obsoleta, bloqueo, concurrencia y recuperación sin repetir el envío');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
