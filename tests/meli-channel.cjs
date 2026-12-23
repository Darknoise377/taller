// Integration check on the disposable fixtures from tests/meli-inventory.cjs.
const assert = require('node:assert/strict');
const url = new URL(process.env.MELI_TEST_DATABASE_URL || 'file:///missing');
if (!['postgresql:', 'postgres:'].includes(url.protocol) || !['127.0.0.1', 'localhost'].includes(url.hostname)
    || url.pathname !== '/meli_test' || url.search || url.hash) throw Error('Se requiere meli_test en localhost');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
global.fetch = async () => { throw Error('Red externa deshabilitada'); };
const { prisma: db } = require('../src/lib/prisma.ts');
const { meliApi } = require('../src/lib/meli/client.ts');
const { runChannel, channelAction } = require('../src/lib/meli/channel.ts');
const run = payload => runChannel(channelAction.parse(payload));
(async()=>{
  assert.equal((await db.meliToken.findUniqueOrThrow({where:{id:1}})).accessToken,'test');
  let replies = 0, writes = 0, accepted = 0;
  const id = Date.now();
  meliApi.getItem = async id=>({id,seller_id:123,status:'active',title:'Filtro publicado NS200',family_name:'Filtro publicado NS200',category_id:'MCO55',
    attributes:[{id:'MODEL',value_name:'NS200'}],tags:['pending_compatibilities'],catalog_product_id:'MCO77'});
  meliApi.getItemDescription = async ()=>({plain_text:'Texto publicado'});
  meliApi.getCategoryAttributes = async ()=>[{id:'MODEL',name:'Modelo',tags:{required:true},value_type:'string'}];
  meliApi.updateItem = meliApi.updateItemDescription = meliApi.createItemDescription = async ()=>{writes++;};
  const base = await run({action:'sheet',key:'product:a'});
  assert.equal(base.title,'Filtro publicado NS200');
  assert.equal(base.description,'Texto publicado');
  const data = {action:'save',key:'product:a',title:'Filtro NS200',description:'Texto revisado',
    version:base.version,categoryId:base.categoryId,attributes:{MODEL:'NS200'}};
  await assert.rejects(()=>run({...data,attributes:{MODEL:''}}),/Falta Modelo/);
  const saved = await run(data);
  assert.equal(saved.version,base.version+1);
  await assert.rejects(()=>run(data),/cambió/);
  await assert.rejects(async()=>run({action:'push',key:data.key,version:saved.version,itemId:'MCO1',stamp:saved.stamp,changes:['title'],photos:[]}));
  assert.equal(writes,0);
  assert.equal((await run({action:'sheet',key:'combo:kit'})).itemId,'MCO2');
  const catalog = await run({action:'catalog'});
  assert.deepEqual(catalog.map(r=>[r.key,r.itemId]).sort(),[['combo:kit','MCO2'],['product:a','MCO1'],['product:b',undefined]]);
  meliApi.fit = async ()=>({products:[{catalog_product_name:'Prueba',total:4}]});
  meliApi.acceptFit = async ()=>{accepted++;return {created_compatibilities_count:2,failed_compatibilities:[{}]};};
  const fit = await run({action:'fit',itemId:'MCO1'});
  assert.equal(fit.products[0].total,4);
  const accept = {action:'accept',itemId:'MCO1',confirm:true,catalogId:fit.catalogId};
  await assert.rejects(async()=>run({...accept,catalogId:'MCO88'}),/cambiaron/);
  assert.deepEqual(await run(accept),{created:2,failed:1});
  assert.equal(accepted,1);
  meliApi.question = async ()=>({id,seller_id:123,item_id:'MCO1',status:'UNANSWERED'});
  meliApi.answer = async ()=>{replies++;};
  const question = {action:'answer',questionId:String(id),itemId:'MCO1',text:'Gracias por tu pregunta',confirm:true};
  await assert.rejects(async()=>run({...question,confirm:false}));
  const attempts = await Promise.allSettled([run(question),run(question),run(question)]);
  assert.equal(attempts.filter(a=>a.status==='fulfilled').length,1);
  assert.equal(replies,1);
  meliApi.advertisers = async ()=>({advertisers:[{site_id:'MLA',advertiser_id:1},{site_id:'MCO',advertiser_id:2}]});
  meliApi.campaigns = async advertiser=>{assert.equal(advertiser,2);return {results:[]};};
  assert.equal((await run({action:'ads',days:7})).advertiser,2);
  console.log('OK ficha, control de versiones, combo, compatibilidad, una respuesta concurrente y anunciante MCO');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
