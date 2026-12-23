// Sends sheets to a simulated listing. Run after meli-inventory.cjs, on the same disposable database.
const assert = require('node:assert/strict');
const url = new URL(process.env.MELI_TEST_DATABASE_URL || 'file:///missing');
if (!['postgresql:','postgres:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname)
    || url.pathname !== '/meli_test' || url.search || url.hash) throw Error('Se requiere meli_test en localhost');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
global.fetch = async () => { throw Error('Red externa deshabilitada'); };
console.warn = console.error = () => {};
// The category route reads the session from Next.js, which does not run here.
let session;
require.cache[require.resolve('next/headers')] = {exports:{cookies:async()=>({get:()=>session && {value:session}})}};
const { prisma: db } = require('../src/lib/prisma.ts');
const { meliApi, MeliApiError } = require('../src/lib/meli/client.ts');
const { runChannel, channelAction } = require('../src/lib/meli/channel.ts');
const { assertListingClosed, updateStockAndPrice } = require('../src/lib/meli/sync.ts');
const { POST: fixCategory } = require('../src/app/api/admin/meli/categories/fix/route.ts');
const { signAdminToken } = require('../src/lib/auth/jwt.ts');
const run = async payload => runChannel(channelAction.parse(payload),'qa-admin');

const key = 'product:qa-ficha', productId = 'qa-ficha', itemId = 'MCO900';
const PHOTOS = ['https://res.cloudinary.com/qa/1.jpg','https://res.cloudinary.com/qa/2.jpg','https://res.cloudinary.com/qa/3.jpg'];
const fields = [
  { id:'BRAND', name:'Marca', value_type:'string', tags:{required:true} },
  { id:'VEHICLE_TYPE', name:'Tipo de vehículo', value_type:'list', tags:{required:true,fixed:true}, values:[{id:'7',name:'Moto'}] },
  { id:'OEM', name:'OEM', value_type:'string', tags:{multivalued:true} },
  { id:'MATERIAL', name:'Material', value_type:'list', tags:{}, values:[{id:'31',name:'Papel'},{id:'32',name:'Algodón'}] },
  { id:'COLOR', name:'Color', value_type:'string', tags:{} },
  { id:'SELLER_SKU', name:'SKU', value_type:'string', tags:{hidden:true} },
];
// Like MeLi, it replaces the lists it receives, so anything that is not sent again disappears.
const item = { id:itemId, seller_id:123, title:'Filtro aceite NS200 Bajaj', family_name:'Filtro aceite NS200', price:20000, available_quantity:5,
  status:'active', category_id:'MCO55', sold_quantity:0, permalink:'https://articulo.mercadolibre.com.co/MCO-900',
  pictures:[{id:'A',url:'http://a',max_size:'800x800'},{id:'B',url:'http://b'}],
  sale_terms:[{id:'WARRANTY_TYPE',value_id:'2230280',value_name:'Garantía del vendedor'},{id:'WARRANTY_TIME',value_name:'90 días'},{id:'MANUFACTURING_TIME',value_name:'2 días'}],
  attributes:[{id:'BRAND',name:'Marca',value_id:'9',value_name:'Bajaj'},{id:'VEHICLE_TYPE',name:'Tipo de vehículo',value_id:'7',value_name:'Moto'},
    {id:'OEM',name:'OEM',value_name:'JF511200',values:[{name:'JF511200'},{name:'DJ1011'}]},{id:'COLOR',name:'Color',value_name:'Negro'},
    {id:'ITEM_CONDITION',name:'Condición',value_id:'2230284',value_name:'Nuevo'}] };
let text = 'Texto publicado', sent = [], reply = {};
const applied = body => {
  if (body.attributes) item.attributes = [...item.attributes.filter(a=>a.id==='VEHICLE_TYPE'),
    ...body.attributes.filter(a=>a.value_name).map(a=>({...a,name:fields.find(f=>f.id===a.id)?.name ?? a.id}))];
  if (body.family_name) item.family_name = body.family_name;
  if (body.sale_terms) item.sale_terms = body.sale_terms;
  if (body.pictures) item.pictures = body.pictures.map(p=>p.id ? item.pictures.find(x=>x.id===p.id) : {id:'N'+Math.random(),url:p.source});
  if (body.available_quantity != null) item.available_quantity = body.available_quantity;
  return {...item};
};
meliApi.getItem = async (id,internal) => { if (reply.read) throw reply.read; assert.equal(id,itemId); reply.internal ||= internal; return structuredClone(item); };
meliApi.getCategoryAttributes = async () => fields;
meliApi.getCategory = async () => ({ id:'MCO55', name:'Filtros de Aceite', path_from_root:[], settings:{max_title_length:200,max_pictures_per_item:4} });
meliApi.getItemDescription = async () => { if (text == null) throw new MeliApiError(404,'sin descripción'); return { plain_text:text }; };
meliApi.updateItem = async (id,body) => { sent.push(body); const [step] = Object.keys(body); const fail = reply[step]?.shift?.(); if (fail) throw fail; return applied(body); };
meliApi.updateItemDescription = async (id,{plain_text}) => {
  assert.notEqual(text,null,'PUT sin descripción previa'); sent.push({plain_text});
  if (reply.text !== 'lost') text = plain_text;
  if (reply.text) throw Object.assign(Error('timeout'),{name:'TimeoutError'});
};
meliApi.createItemDescription = async (id,{plain_text}) => { assert.equal(text,null,'POST con descripción previa'); sent.push({plain_text}); text = plain_text; };

(async()=>{
  assert.equal((await db.meliToken.findUniqueOrThrow({where:{id:1}})).accessToken,'test');
  await db.auditLog.deleteMany({where:{path:itemId}});
  await db.product.deleteMany({where:{id:productId}});
  await db.product.create({data:{id:productId,name:'FILTRO DE ACEITE PULSAR NS200',description:'Filtro para motor.',category:'filtros',price:20000,stock:5,
    currency:'COP',brand:'Bajaj',sku:'FA-200',meliExport:true,images:PHOTOS}});
  await db.meliListing.create({data:{productId,meliItemId:itemId,meliPrice:20000,priceGuard:'qa'}});
  const changesOf = require('../src/lib/meli/editorial.ts').changesOf;
  const pending = sheet => changesOf(sheet.fields,sheet.live,sheet).map(c=>c.id);
  const save = (sheet,edits) => run({action:'save',key,version:sheet.version,categoryId:sheet.categoryId,title:sheet.title,
    description:sheet.description,attributes:sheet.attributes,...edits});
  const push = (sheet,changes,photos=[],more={}) => run({action:'push',key,version:sheet.version,itemId,stamp:sheet.stamp,changes,photos,confirm:true,...more});

  // The first sheet of an existing listing starts from what buyers see today.
  let sheet = await run({action:'sheet',key});
  assert.ok(reply.internal,'se leen los datos ocultos');
  assert.deepEqual([sheet.version,sheet.title,sheet.description,sheet.titleLimit],[0,'Filtro aceite NS200','Texto publicado',200]);
  assert.deepEqual(sheet.attributes,{BRAND:'Bajaj',OEM:'JF511200, DJ1011',COLOR:'Negro',SELLER_SKU:'FA-200',WARRANTY_TYPE:'Garantía del vendedor',WARRANTY_TIME:'90 días'});
  assert.equal(sheet.suggested.title,'Filtro de Aceite Pulsar NS200');
  assert.deepEqual(sheet.photos,PHOTOS);
  await assert.rejects(()=>push({...sheet,version:1},['SELLER_SKU']),/cambió/);
  sheet = await save(sheet,{title:'Filtro de aceite para Pulsar NS200',description:'Texto nuevo y completo',
    attributes:{...sheet.attributes,MATERIAL:'Papel',COLOR:'',WARRANTY_TIME:'6 meses'}});
  assert.deepEqual(pending(sheet),['title','MATERIAL','COLOR','SELLER_SKU','warranty','description']);
  assert.equal(sent.length,0,'guardar no envía nada');

  // Nothing leaves while the comparison is out of date or the request is not exact.
  item.family_name = 'Otro nombre';
  await assert.rejects(()=>push(sheet,['title']),/cambió en MeLi/);
  item.family_name = 'Filtro aceite NS200';
  await assert.rejects(()=>push(sheet,['title','BRAND']),/ya no son los mismos/);
  await assert.rejects(()=>push(sheet,[],['https://ejemplo.com/ajena.jpg']),/fotos de la tienda/);
  await assert.rejects(()=>push(sheet,[],PHOTOS),/hasta 4 fotos/);
  await assert.rejects(()=>push(sheet,[]),/al menos un cambio/);
  await assert.rejects(()=>push(sheet,['title'],[],{confirm:false}));
  item.catalog_listing = true;
  await assert.rejects(()=>push(sheet,[],[PHOTOS[0]]),/no admite agregar fotos/);
  await assert.rejects(()=>push(sheet,['title']),/catálogo/);
  item.catalog_listing = false;
  item.category_id = 'MCO56';
  await assert.rejects(()=>push(sheet,['title']),/cambió/);
  item.category_id = 'MCO55';
  assert.equal(sent.length,0);
  assert.equal(await db.auditLog.count({where:{path:itemId}}),0);

  // A double click: one request passes and the photo is added once. MeLi answers 409 the first time.
  reply = {family_name:[new MeliApiError(409,'conflicto',{message:'item optimistic locking error'})]};
  const double = await Promise.allSettled([push(sheet,pending(sheet),[PHOTOS[0]]),push(sheet,pending(sheet),[PHOTOS[0]])]);
  const done = double.filter(r=>r.status==='fulfilled');
  assert.equal(done.length,1);
  assert.deepEqual(done[0].value.results.map(r=>[r.id,r.state]),['title','MATERIAL','COLOR','SELLER_SKU','warranty','description','photos'].map(id=>[id,'applied']));
  assert.deepEqual(done[0].value.lost,[]);
  assert.deepEqual(sent[0].attributes,[{id:'BRAND',value_id:'9',value_name:'Bajaj'},{id:'OEM',value_name:'JF511200, DJ1011'},
    {id:'ITEM_CONDITION',value_id:'2230284',value_name:'Nuevo'},{id:'MATERIAL',value_id:'31',value_name:'Papel'},{id:'COLOR',value_id:null,value_name:null},
    {id:'SELLER_SKU',value_name:'FA-200'}]);
  assert.equal(sent.filter(b=>b.family_name).length,2,'repite solo el envío en conflicto');
  assert.deepEqual(sent.find(b=>b.pictures).pictures,[{id:'A'},{id:'B'},{source:PHOTOS[0]}]);
  assert.deepEqual(sent.find(b=>b.sale_terms).sale_terms.map(t=>[t.id,t.value_name]),[['MANUFACTURING_TIME','2 días'],['WARRANTY_TYPE','Garantía del vendedor'],['WARRANTY_TIME','6 meses']]);
  assert.ok(sent.every(b=>!('price' in b) && !('available_quantity' in b)),'no toca precio ni existencias');
  assert.equal(text,'Texto nuevo y completo');
  const logs = await db.auditLog.findMany({where:{path:itemId},orderBy:{id:'asc'}});
  assert.equal(logs.length,2);
  assert.ok(logs.every(l=>l.actorId==='qa-admin' && l.action==='MELI_LISTING_UPDATE'));
  assert.equal(JSON.parse(logs[0].reason).changes.find(c=>c.id==='description').before,'Texto publicado');
  sheet = done[0].value.detail;
  assert.deepEqual(sheet.sentPhotos,[PHOTOS[0]]);
  assert.deepEqual(pending(sheet),[]);
  assert.equal((await db.product.findUniqueOrThrow({where:{id:productId}})).name,'FILTRO DE ACEITE PULSAR NS200','la tienda no cambia');

  // MeLi refuses one part and loses the answer of another: each one is reported by itself.
  item.sold_quantity = 3; sent = [];
  sheet = await save(await run({action:'sheet',key}),{title:'Filtro de aceite original NS200',description:'Tercera versión',attributes:{...sheet.attributes,MATERIAL:'Algodón'}});
  reply = {family_name:[new MeliApiError(400,'rechazo',{message:'Validation error',cause:[{code:'item.family_name.not_modifiable',message:'item has bids'}]})],text:'lost'};
  let result = await push(sheet,pending(sheet));
  assert.deepEqual(result.results.map(r=>[r.id,r.state]),[['title','refused'],['MATERIAL','applied'],['description','unconfirmed']]);
  assert.match(result.results[0].reason,/ya tiene ventas/);
  assert.match(result.results[2].reason,/tardó/);
  reply = {text:'applied'};
  result = await push(result.detail,['description']);
  assert.deepEqual(result.results.map(r=>r.state),['applied'],'la lectura confirma un envío sin respuesta');

  // If the listing cannot be read afterwards, nothing is reported as applied.
  sheet = await save(result.detail,{description:'Cuarta versión'});
  reply = {};
  const update = meliApi.updateItemDescription;
  meliApi.updateItemDescription = async (...args) => { await update(...args); reply.read = new MeliApiError(503,'caído'); };
  result = await push(sheet,['description']);
  assert.deepEqual([result.results[0].state,result.detail],['pending',null]);
  meliApi.updateItemDescription = update; reply = {};

  // Commercial sync: only the approved sheet replaces a published text.
  sent = [];
  assert.equal(await updateStockAndPrice(productId),'approved');
  assert.ok(!sent.some(b=>b.plain_text),'el texto aprobado ya estaba publicado');
  await db.meliSheet.deleteMany({where:{productId}});
  text = 'Texto escrito en MeLi';
  assert.equal(await updateStockAndPrice(productId),'kept');
  assert.equal(text,'Texto escrito en MeLi');
  text = null;
  assert.equal(await updateStockAndPrice(productId),'added');
  assert.match(text,/^Filtro para motor\.\n\nDATOS DEL PRODUCTO\n- Marca: Bajaj/);

  // MeLi decides a category change before the store records it.
  const fix = async body => { const r = await fixCategory(new Request('https://tienda.test',{method:'POST',body:JSON.stringify({productId,newCategoryId:'MCO77',...body})})); return [r.status,await r.json()]; };
  const recorded = async () => [(await db.meliListing.findUniqueOrThrow({where:{productId}})).meliCategoryId,(await db.meliConfig.findUniqueOrThrow({where:{id:1}})).categoryMap?.filtros];
  assert.equal((await fix())[0],401);
  session = await signAdminToken({email:'qa@tienda.test',userId:'qa-admin',role:'ADMIN'});
  const category = {id:'MCO77',name:'Filtros de Moto',path_from_root:[{name:'Repuestos Motos'},{name:'Filtros de Moto'}]};
  meliApi.getCategory = async () => ({...category,children_categories:[{id:'MCO78'}]});
  assert.match((await fix())[1].error,/más específica/);
  meliApi.getCategory = async () => category;
  assert.equal((await fix({newCategoryId:'MLA1'}))[0],400);
  assert.equal((await fix({productId:'b'}))[0],409,'sin publicar y sin guardar como predeterminada no hay nada que cambiar');
  reply = {category_id:[new MeliApiError(400,'rechazo',{cause:[{code:'item.category_id.not_modifiable',message:'item has bids'}]})]};
  let [status,data] = await fix({saveAsDefaultMapping:true});
  assert.equal(status,422);
  assert.match(data.error,/No se cambió.*no admite/);
  assert.equal((await fix({saveAsDefaultMapping:true}))[0],409,'MeLi respondió bien, pero la categoría sigue igual');
  assert.deepEqual(await recorded(),[null,undefined]);
  const send = meliApi.updateItem;
  meliApi.updateItem = async (id,body) => { Object.assign(item,body); return item; };
  assert.equal((await fix())[0],200);
  assert.deepEqual(await recorded(),['MCO77',undefined]);
  assert.equal((await fix({saveAsDefaultMapping:true}))[0],200);
  assert.deepEqual(await recorded(),['MCO77','MCO77']);
  await db.meliConfig.update({where:{id:1},data:{categoryMap:{}}});
  meliApi.updateItem = send;

  // Deleting a product must not leave a listing selling on its own.
  await assert.rejects(()=>assertListingClosed({productId}),/sigue publicado/);
  reply = {read:new MeliApiError(503,'caído')};
  await assert.rejects(()=>assertListingClosed({productId}),/no se pudo comprobar/);
  reply = {read:new MeliApiError(404,'no existe')};
  await assertListingClosed({productId});
  reply = {}; item.status = 'closed';
  await assertListingClosed({productId});
  await assertListingClosed({productId:'b'});

  meliApi.getPerformance = async () => { throw new MeliApiError(404,'sin puntaje'); };
  assert.match((await run({action:'quality',itemIds:[itemId,'MCO999999']}))[0].note,/no calculó/);
  meliApi.itemQuestions = async () => ({total:2,questions:[{id:1,item_id:itemId,seller_id:123,text:'¿Sirve para NS160?',date_created:'2026-12-01',answer:null},{id:2,item_id:'MCO1',seller_id:123,text:'x'}]});
  assert.deepEqual((await run({action:'asked',itemId})).map(q=>[q.text,q.answered]),[['¿Sirve para NS160?',false]]);

  await db.product.delete({where:{id:productId}});
  await db.auditLog.deleteMany({where:{path:itemId}});
  console.log('OK comparación, envío por partes, doble clic, rechazo de MeLi, respuesta perdida, texto publicado, categoría y borrado seguro');
})().catch(e=>{console.log(e);process.exitCode=1;}).finally(()=>db.$disconnect());
