// Corrects a simulated account in bulk. Run after meli-inventory.cjs, on the same disposable database.
const assert = require('node:assert/strict');
const url = new URL(process.env.MELI_TEST_DATABASE_URL || 'file:///missing');
if (!['postgresql:','postgres:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname)
    || url.pathname !== '/meli_test' || url.search || url.hash) throw Error('Se requiere meli_test en localhost');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
global.fetch = async () => { throw Error('Red externa deshabilitada'); };
console.warn = console.error = () => {};
const { prisma: db } = require('../src/lib/prisma.ts');
const { meliApi, MeliApiError } = require('../src/lib/meli/client.ts');
const { runChannel, channelAction } = require('../src/lib/meli/channel.ts');
const { publishProduct } = require('../src/lib/meli/sync.ts');
const { saveOrder } = require('../src/lib/meli/inventory.ts');
const { correctionRequest, linkRequest, withEdit } = require('../src/lib/meli/correctionModel.ts');
const run = async payload => runChannel(channelAction.parse(payload),'qa-admin');

const MOTO = 'Accesorios para Vehículos > Repuestos Motos y Cuatrimotos > ';
const CATEGORIES = { MCO169849:'Motor > Otros', MCO388600:'Motor > Tapas de Cilindros > Balancines', MCO429228:'Aceites > Para Motor',
  MCO456037:'Motor > Rodamientos de Cigueñal', MCO456038:'Chasis > Rodamientos de Ruedas', MCO388603:'Motor > Tapas de Cilindros Completas',
  MCO437064:'Motor > Bombas de Aceite', MCO169869:'Encendido > Cdi', MCO436920:'Farolas y Direccionales > Vitrinas', MCO169844:'Filtros > Filtros de Aceite',
  MCO169832:'Chasis > Frenos > Pastillas de Freno', MCO414014:'Accesorios > Cubre Puños', MCO457957:'Motor > Conjuntos para Motores', MCO1000:'Motor' };
const text = (id, more = {}) => ({ id, name:id === 'PART_NUMBER' ? 'Número de pieza' : id === 'BRAND' ? 'Marca' : id === 'MODEL' ? 'Modelo' : id,
  value_type:'string', tags:{ required:true }, ...more });
const basic = [text('BRAND'), text('PART_NUMBER'), text('SELLER_SKU',{ tags:{ hidden:true } }), text('COLOR',{ tags:{} }),
  text('POSITION',{ tags:{}, value_type:'list', values:[{ id:'1', name:'Delantera' }] })];
const attributes = { default:basic, MCO456038:[...basic, text('MODEL')], MCO429228:[text('BRAND')] };

// A small account: every write is recorded in order, and one can be told to fail.
const items = new Map(), sent = [], fail = {};
let next = 7000;
const item = (id, data) => items.set(id, { id, seller_id:123, title:data.family_name, status:'active', sub_status:[], tags:[], price:50000, currency_id:'COP', available_quantity:5,
  sold_quantity:0, permalink:'https://articulo.mercadolibre.com.co/' + id, shipping:{ mode:'me2', logistic_type:'cross_docking' }, listing_type_id:'gold_special', attributes:[], ...data });
const brand = { id:'BRAND', name:'Marca', value_name:'Bajaj' }, part = value => ({ id:'PART_NUMBER', name:'Número de pieza', value_name:value });
const step = async (name, id, body, work) => { sent.push([name, id, body]); if (fail[name]) { const error = fail[name]; if (!error.sticky) delete fail[name]; throw error; } return structuredClone(work()); };
const refusal = (code, message) => new MeliApiError(400, 'rechazo', { message:'Validation error', cause:[{ code, message }] });
meliApi.accountItems = async (seller, offset) => { assert.equal(seller,'123'); if (fail.search) throw fail.search; const all = [...items.keys()]; return { results:all.slice(offset, offset + 50), paging:{ total:all.length } }; };
meliApi.compareItems = async ids => { assert.ok(ids.length <= 20); return ids.map(id => items.has(id) ? { code:200, body:structuredClone(items.get(id)) } : { code:404, body:null }); };
meliApi.getItem = async id => { if (!items.has(id)) throw new MeliApiError(404,'no existe'); return structuredClone(items.get(id)); };
meliApi.lastModeration = async id => {
  if (id === 'MCO502') return [{ wordings:[{ type:'REASON', value:'La foto tiene texto.' }, { type:'REMEDY', value:'Sube una foto sin texto.' }] }];
  throw new MeliApiError(404,'Not moderated item');
};
meliApi.getCategory = async id => ({ id, name:(CATEGORIES[id] ?? id).split(' > ').at(-1), path_from_root:(MOTO + (CATEGORIES[id] ?? id)).split(' > ').map(name => ({ id:name, name })),
  children_categories:id === 'MCO1000' ? [{ id:'MCO1001' }] : [], settings:{ listing_allowed:true, max_title_length:200, max_pictures_per_item:12 } });
meliApi.predictCategory = async name => { assert.match(name,/LLANTA/,'solo se pregunta por lo que no se reconoce'); return [{ domain_id:'MCO-TIRES', domain_name:'Llantas', category_id:'MCO429999', category_name:'Llantas para Motos' }]; };
meliApi.getCategoryAttributes = async id => attributes[id] ?? attributes.default;
meliApi.fees = async params => ({ listing_type_id:'gold_special', currency_id:'COP', sale_fee_amount:Number(params.get('price')) * 0.15, sale_fee_details:{ fixed_fee:0, percentage_fee:15 } });
meliApi.updateItem = (id, body) => step('update', id, body, () => Object.assign(items.get(id), fail.ignored ? {} : body));
meliApi.pauseItem = id => step('pause', id, null, () => Object.assign(items.get(id), { status:'paused' }));
meliApi.resumeItem = id => step('resume', id, null, () => Object.assign(items.get(id), { status:'active' }));
meliApi.closeItem = id => step('close', id, null, () => Object.assign(items.get(id), { status:'closed' }));
meliApi.createItem = body => step('create', null, body, () => { const id = 'MCO' + next++; item(id, { ...body, status:'active' }); return items.get(id); });
meliApi.getItemDescription = async () => ({ plain_text:'Texto' });

const product = (id, name, sku, more = {}) => db.product.create({ data:{ id:'fix-' + id, name, description:'Repuesto de prueba', category:'motor', price:40000, cost:20000, stock:5, currency:'COP',
  brand:'Bajaj', sku, images:['https://res.cloudinary.com/qa/' + id + '.jpg'], ...more } });
const listing = (id, itemId, category, more = {}) => db.meliListing.create({ data:{ productId:'fix-' + id, meliItemId:itemId, meliPrice:50000, status:'ACTIVE',
  meliCategoryId:category, meliCategoryName:CATEGORIES[category]?.split(' > ').at(-1), meliCategoryPath:MOTO + CATEGORIES[category], ...more } });
const row = id => db.meliListing.findUnique({ where:{ productId:'fix-' + id } });
const clean = async () => {
  await db.combo.deleteMany({ where:{ id:'fix-kit' } });
  await db.product.deleteMany({ where:{ id:{ startsWith:'fix-' } } });
  await db.auditLog.deleteMany({ where:{ action:{ in:['MELI_SECTION_MOVE','MELI_LISTING_REPLACED','MELI_LISTING_LINKED'] } } });
  await db.meliPublicationGuard.deleteMany({ where:{ key:{ contains:':fix-' } } });
  await db.meliOrder.deleteMany({ where:{ meliOrderId:{ in:['9901','9902','9903'] } } });
};

(async()=>{
  assert.equal((await db.meliToken.findUniqueOrThrow({where:{id:1}})).accessToken,'test');
  await clean();
  const settings = await db.meliConfig.findUniqueOrThrow({where:{id:1}});
  await db.meliConfig.update({ where:{id:1}, data:{ fixedCostMode:'unconfirmed', logisticType:null } });

  // ── What the board says about each listing ──
  await product('balancin','BALANCÍN DE ESCAPE PULSAR 200 NS','JL1111AA');       // wrong section, certain
  await product('aceite','ACEITE MOTUL 7100 20W50','104092');                    // right section, under review
  await product('balinera','BALINERA KOYO 63/28 C3','JL2222AA');                 // wrong section, to be confirmed
  await product('bomba','BOMBA DE ACEITE PULSAR NS150','JL511001');              // not published
  await product('cerrada','CDI PULSAR 200 NS','JL3333AA');                       // MeLi closed it
  await product('filtro','FILTRO DE ACEITE PULSAR NS150','JF511200');            // already in the account, without a link
  await product('sinfoto','PASTILLAS DE FRENO NS200','JL4444AA',{ images:[], brand:null });
  await product('agotado','FAROLA LED NS200','JL5555AA',{ stock:0 });
  await product('llanta','LLANTA TRASERA 130/70','JL8888AA');                    // a part the rules do not know
  await product('baja','CADENA DE TRANSMISION 428','JL1212AA');                   // wrong section, taken down for good
  await listing('balancin','MCO501','MCO169849');
  await listing('aceite','MCO502','MCO169832');
  await listing('balinera','MCO503','MCO388603');
  await listing('cerrada','MCO504','MCO169869',{ status:'CLOSED' });
  await listing('baja','MCO509','MCO169849');
  item('MCO509',{ family_name:'Cadena 428', category_id:'MCO169849', status:'under_review', sub_status:['forbidden'], attributes:[brand, part('JL1212AA')] });
  item('MCO501',{ family_name:'Balancín de escape', category_id:'MCO169849', attributes:[brand, part('JL1111AA')] });
  item('MCO502',{ family_name:'Aceite Motul 7100', category_id:'MCO429228', status:'under_review', sub_status:['waiting_for_patch'], attributes:[brand] });
  item('MCO503',{ family_name:'Balinera Koyo 63/28', category_id:'MCO388603', attributes:[brand, part('JL2222AA')], shipping:{ mode:'me2', logistic_type:'drop_off' } });
  item('MCO504',{ family_name:'CDI Pulsar', category_id:'MCO169869', status:'closed', attributes:[brand, part('JL3333AA')] });
  item('MCO505',{ family_name:'Filtro aceite Bajaj', category_id:'MCO169844', attributes:[brand, part('JF511200')] });
  item('MCO506',{ family_name:'Casco integral talla L', category_id:'MCO21947' });
  item('MCO507',{ family_name:'Publicación de otra cuenta', category_id:'MCO21947', seller_id:999 });
  const mine = rows => rows.filter(r => (r.key ?? r.itemId ?? '').match(/fix-|MCO50/));
  let board = await run({action:'corrections'});
  assert.deepEqual(board.blockers.map(b => [b.id, b.suggested]), [['fixedCost',undefined],['logistics','cross_docking']]);
  assert.deepEqual(mine(board.wrong).map(r => [r.key, r.itemId, r.target.sure]), [['product:fix-baja','MCO509',true],['product:fix-balancin','MCO501',true],['product:fix-balinera','MCO503',false]]);
  assert.deepEqual(mine(board.wrong).map(r => !!r.review?.final), [true,false,false]);
  const wrong = Object.fromEntries(board.wrong.map(r => [r.key, r]));
  assert.deepEqual([wrong['product:fix-balancin'].target.id, wrong['product:fix-balinera'].target.id], ['MCO388600','MCO456038']);
  assert.equal(wrong['product:fix-balancin'].from,'Motor > Otros');
  assert.match(wrong['product:fix-balancin'].reason,/Balancines/);
  // Only what MeLi does not have yet is asked for.
  assert.deepEqual(wrong['product:fix-balancin'].needs.map(n => [n.id,n.value]), [['BRAND','Bajaj'],['PART_NUMBER','JL1111AA']]);
  assert.deepEqual(wrong['product:fix-balinera'].needs.filter(n => !n.value).map(n => n.name), ['Modelo']);
  assert.deepEqual(mine(board.review).map(r => [r.key, r.review.reason, r.review.remedy]), [['product:fix-aceite','La foto tiene texto.','Sube una foto sin texto.']]);
  assert.match(board.review.find(r => r.key === 'product:fix-aceite').review.stage,/[Oo]culta/);
  const missing = Object.fromEntries(board.missing.map(r => [r.key, r]));
  assert.deepEqual(mine(board.missing).map(r => r.key).sort(), ['product:fix-bomba','product:fix-cerrada','product:fix-filtro','product:fix-llanta','product:fix-sinfoto']);
  assert.deepEqual(missing['product:fix-bomba'].needs.map(n => [n.id,n.value]), [['BRAND','Bajaj'],['PART_NUMBER','JL511001']]);
  assert.equal(missing['product:fix-bomba'].problem,undefined);
  assert.deepEqual(missing['product:fix-bomba'].offer,{ price:40000, stock:5 },'sin los ajustes no se anuncia un precio');
  // What can be sent goes first, and then what needs something from a person.
  const complete = board.missing.map(r => !r.problem && !!r.target?.sure && r.needs.every(n => n.value));
  assert.deepEqual(complete, [...complete].sort((a, b) => Number(b) - Number(a)));
  assert.equal(missing['product:fix-cerrada'].itemId,'MCO504','la que MeLi cerró se vuelve a publicar');
  assert.deepEqual(missing['product:fix-llanta'].target,{ id:'MCO429999', sure:false, name:'Llantas para Motos' });
  assert.match(missing['product:fix-filtro'].problem,/MCO505/);
  assert.match(missing['product:fix-sinfoto'].problem,/foto/);
  assert.equal(missing['product:fix-sinfoto'].needs.find(n => n.id === 'BRAND').value,'');
  assert.deepEqual(mine(board.links).map(l => [l.itemId, l.kind, l.product?.id ?? null, l.sure]), [['MCO505','loose','product:fix-filtro',true],['MCO506','loose',null,false]]);
  assert.equal(sent.length,0,'consultar no cambia nada en MeLi');
  // The store keeps what it read, so the other tabs agree with this one.
  const oil = await row('aceite');
  assert.deepEqual([oil.status, oil.meliCategoryId, oil.meliCategoryName, oil.meliCategoryPath], ['UNDER_REVIEW','MCO429228','Para Motor',MOTO + 'Aceites > Para Motor']);
  // Without the account search the linked listings are still checked, and the board says what is missing.
  fail.search = new MeliApiError(500,'caído');
  board = await run({action:'corrections'});
  assert.equal(mine(board.wrong).length,3);
  assert.match(board.notes.join(' '),/no están unidas a un repuesto/);
  fail.search = new MeliApiError(401,'sin permiso');
  await assert.rejects(() => run({action:'corrections'}), e => e.status === 401);
  delete fail.search;

  // ── Moving a listing to its section ──
  const move = (id, categoryId, fields = {}) => run({ action:'move', key:'product:fix-' + id, categoryId, fields, confirm:true });
  const rowOf = (rows, id) => rows.find(r => r.key === 'product:fix-' + id);
  await assert.rejects(async () => run({ action:'move', key:'product:fix-balancin', categoryId:'MCO388600', fields:{} }));
  await assert.rejects(() => move('balancin','MCO1000'), /más específica/);
  fail.update = refusal('item.category_id.not_modifiable','item has sales');
  let result = await move('balancin','MCO388600');
  assert.deepEqual([result.state, (await row('balancin')).meliCategoryId], ['refused','MCO169849']);
  assert.match(result.text,/^Mercado Libre no dejó moverla\. .*ventas/);
  assert.equal(result.again,true,'publicarla de nuevo es la salida');
  // A datum MeLi does not accept is corrected in the row: another listing would be refused for the same reason.
  fail.update = refusal('item.attributes.missing_required','The attributes [BRAND] are required');
  result = await move('balancin','MCO388600');
  assert.deepEqual([result.state, result.again, /Marca/.test(result.text)], ['refused',undefined,true]);
  fail.update = Object.assign(Error('timeout'),{name:'TimeoutError'});
  result = await move('balancin','MCO388600');
  assert.deepEqual([result.state, result.again], ['pending',undefined]);
  fail.ignored = true;
  result = await move('balancin','MCO388600');
  assert.deepEqual([result.state, result.again, (await row('balancin')).meliCategoryId], ['pending',true,'MCO169849'],'no se da por hecho sin leerlo');
  assert.match(result.text,/unos minutos\. Si sigue igual/,'primero se espera, porque otra publicación pierde las visitas');
  delete fail.ignored; sent.length = 0;
  result = await move('balancin','MCO388600');
  assert.equal(result.state,'done');
  assert.deepEqual(sent,[['update','MCO501',{ category_id:'MCO388600' }]],'no reenvía datos que no cambian');
  assert.deepEqual([(await row('balancin')).meliCategoryId, (await row('balancin')).meliCategoryName], ['MCO388600','Balancines']);
  const logs = await db.auditLog.findMany({ where:{ action:'MELI_SECTION_MOVE', path:'MCO501' } });
  assert.deepEqual([logs.length, logs[0].actorId, JSON.parse(logs[0].reason).from], [5,'qa-admin','MCO169849']);
  sent.length = 0;
  assert.match((await move('balancin','MCO388600')).text,/Ya estaba/);
  assert.equal(sent.length,0);
  // The new section can ask for something that was not needed before.
  sent.length = 0;
  await assert.rejects(() => move('balinera','MCO456038'), /Falta Modelo/);
  assert.equal(sent.length,0);
  assert.equal((await run(correctionRequest(withEdit(wrong['product:fix-balinera'],{ values:{ MODEL:'NS200' } }),'move'))).state,'done');
  assert.deepEqual(sent[0][2],{ category_id:'MCO456038', attributes:[{id:'BRAND',value_name:'Bajaj'},{id:'PART_NUMBER',value_name:'JL2222AA'},{id:'MODEL',value_name:'NS200'}] });
  // A timeout can hide a change that did happen.
  item('MCO503',{ ...items.get('MCO503'), category_id:'MCO388603' });
  meliApi.updateItem = async (id, body) => { Object.assign(items.get(id), body); throw Object.assign(Error('timeout'),{name:'TimeoutError'}); };
  assert.equal((await move('balinera','MCO456038',{ MODEL:'NS200' })).state,'done');
  meliApi.updateItem = (id, body) => step('update', id, body, () => Object.assign(items.get(id), body));
  assert.equal((await run({ action:'needs', key:'product:fix-bomba', categoryId:'MCO456038' })).find(n => n.id === 'MODEL').value,'');

  // ── Publishing what is missing ──
  const publish = (id, categoryId, fields, key = 'product:fix-' + id) => run({ action:'publish', key, categoryId, fields, confirm:true });
  result = await publish('bomba','MCO437064',{});
  assert.deepEqual([result.state, /Ajustes/.test(result.text)], ['refused',true],'explica el ajuste que falta');
  await db.meliConfig.update({ where:{id:1}, data:{ fixedCostMode:'operating', logisticType:'cross_docking' } });
  board = await run({action:'corrections'});
  assert.deepEqual(board.blockers,[]);
  const { offer } = board.missing.find(r => r.key === 'product:fix-bomba');
  assert.ok(offer.estimate > offer.price,'con los ajustes se anuncia el precio que cubre la comisión');
  result = await publish('sinfoto','MCO169832',{ BRAND:'Genérica', PART_NUMBER:'X1' });
  assert.match(result.text,/fotos/);
  await db.product.update({ where:{id:'fix-sinfoto'}, data:{ images:['https://res.cloudinary.com/qa/x.jpg'] } });
  sent.length = 0;
  result = await publish('sinfoto','MCO169832',{});
  assert.match(result.text,/Falta Marca/);
  assert.equal(sent.length,0);
  const double = await Promise.all([publish('bomba','MCO437064',{ BRAND:'Bajaj' }), publish('bomba','MCO437064',{ BRAND:'Bajaj' })]);
  assert.deepEqual(double.map(r => r.state).sort(),['done','refused'],'un doble clic publica una sola vez');
  assert.match(double.find(r => r.state === 'done').text,/^Publicado a \$\s?\d{2}\.\d{3}\.$/);
  assert.equal(sent.filter(s => s[0] === 'create').length,1);
  const body = sent.find(s => s[0] === 'create')[2];
  assert.deepEqual([body.category_id, body.attributes.map(a => a.id + '=' + a.value_name)], ['MCO437064',['BRAND=Bajaj','PART_NUMBER=JL511001','SELLER_SKU=JL511001']]);
  assert.ok(!('quote' in body));
  let saved = await row('bomba');
  assert.deepEqual([saved.meliItemId, saved.meliCategoryId, saved.syncedProductStock], [items.get(saved.meliItemId).id,'MCO437064',5]);
  const published = await db.product.findUniqueOrThrow({ where:{id:'fix-bomba'} });
  assert.equal(published.meliExport,true,'queda incluido en la sincronización');
  assert.ok(published.updatedAt <= saved.lastSyncAt,'no aparece con cambios pendientes');
  // Without a confirmed section only a certain one is used.
  await product('dudosa','TAPA CORTAVIENTO UNIVERSAL','JL6666AA');
  await assert.rejects(() => publishProduct('fix-dudosa'), /Elige la sección.*Cubre Puños/);
  await product('segura','CDI PULSAR 180','JL7777AA');
  await publishProduct('fix-segura');
  assert.equal((await row('segura')).meliCategoryId,'MCO169869');
  // An answer that never arrived blocks a second attempt until it can be checked.
  fail.create = Object.assign(Error('timeout'),{name:'TimeoutError'});
  result = await publish('dudosa','MCO414014',{});
  assert.equal(result.state,'pending');
  result = await publish('dudosa','MCO414014',{});
  assert.deepEqual([result.state, /sin confirmar/.test(result.text)], ['refused',true]);
  assert.match((await run({action:'corrections'})).missing.find(r => r.key === 'product:fix-dudosa').problem,/sin confirmar/);
  await db.meliPublicationGuard.update({ where:{key:'product:fix-dudosa'}, data:{ createdAt:new Date(Date.now() - 2*3600000) } });
  assert.equal((await run({action:'corrections'})).missing.find(r => r.key === 'product:fix-dudosa').problem,undefined);
  assert.equal((await publish('dudosa','MCO414014',{})).state,'done');
  await db.combo.create({ data:{ id:'fix-kit', name:'Kit motor NS200', description:'qa', slug:'fix-kit', price:90000, originalPrice:99000, currency:'COP', stock:3, items:{ create:[{ productId:'fix-bomba', quantity:1 }] } } });
  assert.equal((await run({action:'corrections'})).missing.find(r => r.key === 'combo:fix-kit').target.id,'MCO437064','el kit va donde su producto principal');
  assert.equal((await publish('','MCO457957',{ BRAND:'Bajaj', PART_NUMBER:'KIT-1' },'combo:fix-kit')).state,'done');
  assert.equal((await db.meliListing.findUniqueOrThrow({ where:{comboId:'fix-kit'} })).meliCategoryId,'MCO457957');
  assert.ok(!(await run({action:'corrections'})).wrong.some(r => r.key === 'combo:fix-kit'));

  // ── When MeLi does not allow the move: a new listing takes over and the old one closes ──
  const replace = (id, itemId, categoryId, fields = {}) => run({ action:'replace', key:'product:fix-' + id, itemId, categoryId, fields, confirm:true });
  await assert.rejects(() => replace('balancin','MCO999','MCO388600'), /cambió/);
  sent.length = 0; fail.create = refusal('item.price.invalid','price');
  result = await replace('balancin','MCO501','MCO388600');
  assert.deepEqual([result.state, sent.map(s => s[0]), items.get('MCO501').status, (await row('balancin')).meliItemId], ['refused',['pause','create','resume'],'active','MCO501']);
  // What buyers already read passes to the new one, except a value the new section does not accept.
  items.get('MCO501').attributes.push({ id:'COLOR', value_name:'Negro' }, { id:'POSITION', value_name:'Superior' });
  sent.length = 0;
  result = await replace('balancin','MCO501','MCO388600');
  const again = sent.find(s => s[0] === 'create')[2];
  assert.deepEqual([again.family_name, again.description.plain_text, again.attributes.map(a => a.id + '=' + a.value_name)],
    ['Balancín de escape','Texto',['BRAND=Bajaj','PART_NUMBER=JL1111AA','SELLER_SKU=JL1111AA','COLOR=Negro']]);
  saved = await row('balancin');
  assert.deepEqual([result.state, sent.map(s => s[0]), items.get('MCO501').status, saved.meliItemId === result.itemId], ['done',['pause','create','close'],'closed',true]);
  assert.equal(await db.meliListing.count({ where:{productId:'fix-balancin'} }),1);
  // An order of the old listing that arrives later still takes its unit.
  const order = { id:9901, status:'paid', seller:{id:123}, currency_id:'COP', date_created:new Date().toISOString(), last_updated:new Date().toISOString(), total_amount:50000,
    order_items:[{ item:{id:'MCO501'}, quantity:1, unit_price:50000 }] };
  await saveOrder(order,0,false);
  assert.deepEqual([(await db.meliOrder.findUniqueOrThrow({where:{meliOrderId:'9901'}})).stockState, (await db.product.findUniqueOrThrow({where:{id:'fix-balancin'}})).stock], ['debited',4]);
  await saveOrder({ ...order, id:9902, order_items:[{ item:{id:'MCO777'}, quantity:1, unit_price:1 }] },0,false);
  assert.equal((await db.meliOrder.findUniqueOrThrow({where:{meliOrderId:'9902'}})).stockState,'unmapped');
  // One that MeLi already closed only needs the new one.
  sent.length = 0;
  assert.equal((await run(correctionRequest(rowOf((await run({action:'corrections'})).missing,'cerrada'),'publish'))).state,'done');
  assert.deepEqual(sent.map(s => s[0]),['create']);
  // Without an answer about the new one, the old one stays paused so that two never sell at once.
  sent.length = 0; fail.create = Object.assign(Error('timeout'),{name:'TimeoutError'});
  const current = (await row('balinera')).meliItemId;
  result = await replace('balinera',current,'MCO456038',{ MODEL:'NS200' });
  assert.deepEqual([result.state, sent.map(s => s[0]), items.get(current).status], ['pending',['pause','create'],'paused']);
  assert.match(result.text,/pausada/);

  // ── Links ──
  const link = (itemId, productId, linkedTo, current) => run({ action:'link', itemId, key:'product:fix-' + productId, linkedTo:linkedTo && 'product:fix-' + linkedTo, current, confirm:true });
  await assert.rejects(() => link('MCO505','filtro','bomba',null), /cambió/);
  await assert.rejects(() => link('MCO507','filtro',null,null), /cuenta conectada/);
  await db.job.deleteMany({ where:{ type:'MELI_STOCK' } });
  board = await run({action:'corrections'});
  assert.equal((await run(linkRequest(board.links.find(l => l.itemId === 'MCO505')))).state,'done');
  saved = await row('filtro');
  assert.deepEqual([saved.meliItemId, saved.meliCategoryId, saved.meliPrice, saved.syncedProductStock, saved.quote], ['MCO505','MCO169844',50000,null,null]);
  assert.equal(await db.job.count({ where:{ type:'MELI_STOCK' } }),1,'las existencias se envían solas');
  const [pump, filter] = [(await row('bomba')).meliItemId, 'MCO505'], swapped = rows => rows.filter(r => [pump,filter].includes(r.itemId)).map(r => r.key);
  // Only the name says it sells another part: nothing about it goes out without a person.
  Object.assign(items.get(filter),{ family_name:'Bomba de aceite Pulsar NS150', category_id:'MCO437064', attributes:[brand] });
  board = await run({action:'corrections'});
  assert.deepEqual(board.links.filter(l => l.itemId === filter).map(l => [l.kind, l.sure]), [['crossed',false]]);
  assert.equal(board.wrong.find(r => r.itemId === filter).target.sure,false);
  // Two products that sell each other's part exchange their listings.
  items.get(pump).attributes = [brand, part('JF511200')]; items.get(filter).attributes = [brand, part('JL511001')];
  board = await run({action:'corrections'});
  const crossed = board.links.filter(l => l.kind === 'crossed');
  assert.deepEqual(crossed.map(l => [l.itemId, l.linkedTo.id, l.product.id, l.product.itemId, l.sure]).sort(), [[filter,'product:fix-filtro','product:fix-bomba',pump,true],[pump,'product:fix-bomba','product:fix-filtro',filter,true]].sort());
  // Its section depends on the part it sells, so it is checked once the link is right.
  assert.deepEqual(swapped(board.wrong),[]);
  const { right } = board;
  // Correcting one fixes both, and sending the other one does not undo it.
  for (const pair of crossed) assert.equal((await run(linkRequest(pair))).state,'done');
  assert.deepEqual([(await row('filtro')).meliItemId, (await row('bomba')).meliItemId], [pump,filter]);
  board = await run({action:'corrections'});
  assert.ok(!board.links.some(l => l.kind === 'crossed'));
  assert.deepEqual([swapped(board.wrong), board.right], [['product:fix-filtro'],right + 1]);
  await assert.rejects(() => link('MCO506','segura',null,'MCO1'), /cambió/);
  const own = (await row('segura')).meliItemId;
  await assert.rejects(() => link('MCO506','segura',null,own), /sigue publicada/);
  // Once that one is closed the product can take over another listing, and its late orders still count.
  items.get(own).status = 'closed';
  board = await run({action:'corrections'});
  const chosen = board.free.find(p => p.id === 'product:fix-segura');
  assert.ok(!board.free.some(p => p.id === 'product:fix-bomba'),'solo se ofrecen los que no tienen publicación');
  assert.equal((await run(linkRequest({ ...board.links.find(l => l.itemId === 'MCO506'), product:chosen }))).state,'done');
  assert.equal((await row('segura')).meliItemId,'MCO506');
  await saveOrder({ ...order, id:9903, order_items:[{ item:{id:own}, quantity:1, unit_price:50000 }] },0,false);
  assert.equal((await db.product.findUniqueOrThrow({where:{id:'fix-segura'}})).stock,4);
  // A listing MeLi created and the store could not save is linked, never published twice.
  await product('perdida','CDI BOXER CT 100','JL9999AA');
  item('MCO508',{ family_name:'Módulo electrónico', category_id:'MCO169869' });
  await db.meliPublicationGuard.create({ data:{ key:'product:fix-perdida', remoteId:'MCO508', createdAt:new Date(Date.now() - 2*3600000) } });
  board = await run({action:'corrections'});
  assert.deepEqual(board.links.filter(l => l.itemId === 'MCO508').map(l => [l.product.id, l.sure]), [['product:fix-perdida',true]]);
  assert.match((await publish('perdida','MCO169869',{})).text,/ya creó la publicación MCO508/);
  assert.equal((await run(linkRequest(board.links.find(l => l.itemId === 'MCO508')))).state,'done');
  assert.equal(await db.meliPublicationGuard.count({ where:{key:'product:fix-perdida'} }),0);
  assert.equal(await db.auditLog.count({ where:{ action:'MELI_LISTING_LINKED' } }),4);

  await clean();
  await db.meliConfig.update({ where:{id:1}, data:{ fixedCostMode:settings.fixedCostMode, logisticType:settings.logisticType } });
  console.log('OK lectura de la cuenta, cambio de sección, faltantes, reemplazo sin duplicar, orden tardía y vínculos cruzados');
})().catch(e=>{console.log(e);process.exitCode=1;}).finally(()=>db.$disconnect());
