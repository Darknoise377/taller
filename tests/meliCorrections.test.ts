import test from 'node:test';
import assert from 'node:assert/strict';
import { correctionRequest, findLinks, groupFacts, isReady, likeness, linkRequest, needsOf, readModeration, rowId, sendOneByOne, settingsBlockers, startsPicked, summaryOf, withEdit,
  type Correction, type LinkRow, type Outcome } from '../src/lib/meli/correctionModel';
import type { MeliCategoryAttribute, MeliItemDetail } from '../src/lib/meli/client';

const field = (id: string, value_type = 'string', more: Partial<MeliCategoryAttribute> = {}): MeliCategoryAttribute =>
  ({ id, name:id, value_type, tags:{ required:true }, ...more });

test('pide solo los datos obligatorios que una persona puede completar', () => {
  const attrs = [field('BRAND'), field('PART_NUMBER'), field('VEHICLE_TYPE','list',{ tags:{ required:true, fixed:true }, values:[{ id:'1', name:'Moto' }] }),
    field('GENDER','list',{ values:[{ id:'1', name:'Hombre' }, { id:'2', name:'Sin género' }] }),
    field('WIDTH','number_unit',{ allowed_units:[{ id:'cm', name:'cm' }, { id:'mm', name:'mm' }] }), field('COLOR','string',{ tags:{} })];
  assert.deepEqual(needsOf(attrs, { BRAND:'Bajaj', COLOR:'Negro' }), [
    { id:'BRAND', name:'BRAND', value:'Bajaj' }, { id:'PART_NUMBER', name:'PART_NUMBER', value:'' },
    { id:'GENDER', name:'GENDER', value:'', options:['Hombre','Sin género'] }, { id:'WIDTH', name:'WIDTH', value:'', units:['cm','mm'] },
  ]);
});

test('lee el motivo y la solución que da MeLi, en cualquiera de sus formatos', () => {
  assert.deepEqual(readModeration([{ id:9, name:'X', wordings:[{ type:'REASON', value:'La <b>categoría</b> no corresponde.' }, { type:'REMEDY', value:'Cambia la categoría.' }],
    evidence:[{ section_name:'category' }] }]), { reason:'La categoría no corresponde.', remedy:'Cambia la categoría.' });
  assert.deepEqual(readModeration({ infractions:[{ reason:'Foto con texto', remedy:null }] }), { reason:'Foto con texto', remedy:undefined });
  // Two notices about the same listing are both shown, once each.
  assert.equal(readModeration([{ wordings:[{ type:'REASON', value:'A' }] }, { wordings:[{ type:'REASON', value:'A' }, { type:'REASON', value:'B' }] }])?.reason, 'A B');
  for (const empty of [null, undefined, [], {}, 'x', [{ wordings:'x' }], [null]]) assert.equal(readModeration(empty), null);
});

test('compara nombres sin fijarse en el orden, las tildes ni las palabras de relleno', () => {
  assert.equal(likeness('FILTRO ACEITE PULSAR 200- DOMINAR 250', 'Filtro de aceite para Dominar 250, Pulsar 200 Bajaj Original'), 1);
  assert.ok(likeness('BALANCÍN DE ESCAPE PULSAR 200 NS', 'Farola LED Pulsar NS 200') < 0.6);
  assert.equal(likeness('', 'Filtro'), 0);
});

const listing = (id: string, title: string, reference?: string, more: Partial<MeliItemDetail> = {}): MeliItemDetail => ({ id, title, price:1, available_quantity:1,
  status:'active', attributes:reference ? [{ id:'PART_NUMBER', value_name:reference }] : [], ...more });
const product = (id: string, name: string, sku: string | null, itemId: string | null = null) => ({ id, name, sku, itemId });

test('detecta dos productos con la publicación intercambiada', () => {
  const links = findLinks([product('a','Balancín de escape NS200','JL1111','MCO1'), product('b','Farola LED NS200','JL2222','MCO2'), product('c','CDI Pulsar 200','JL3333','MCO3')],
    [listing('MCO1','Farola LED Pulsar NS200','JL2222'), listing('MCO2','Balancín de escape Pulsar','jl-1111'), listing('MCO3','CDI Pulsar 200','OTRO-9')]);
  // The third one only shows another reference: nobody else in the store has it.
  assert.deepEqual(links.map(l => [l.itemId, l.kind, l.productId, l.linkedTo, l.sure]), [['MCO1','crossed','b','a',true], ['MCO2','crossed','a','b',true]]);
});

test('sin referencia compara por nombre y deja la decisión a una persona', () => {
  const products = [product('a','Balancín de escape NS200',null,'MCO1'), product('b','Farola LED Pulsar NS200',null)];
  assert.deepEqual(findLinks(products, [listing('MCO1','Farola LED Pulsar NS200')]).map(l => [l.productId, l.kind, l.sure]), [['b','crossed',false]]);
  // Two versions of the same part look alike, and each one keeps its own.
  assert.deepEqual(findLinks([product('a','Kit cilindro Pulsar 180 FI',null,'MCO1'), product('b','Kit cilindro Pulsar 180 UG GT',null,'MCO2')],
    [listing('MCO1','Kit Cilindro Pulsar 180 Fi'), listing('MCO2','Kit Cilindro Pulsar 180 Ug Gt')]), []);
});

test('encuentra la publicación que ya existe de un producto sin vínculo', () => {
  const products = [product('a','Bomba de aceite Pulsar NS150','JL511001'), product('b','Filtro de aceite Pulsar NS150','JF511200'), product('c','Termostato NS200',null)];
  const links = findLinks(products, [listing('MCO1','Bomba De Aceite Bajaj','JL511001'), listing('MCO2','Termostato Pulsar NS200',undefined,{ status:'under_review' }),
    listing('MCO3','Casco integral'), listing('MCO4','Bomba De Aceite Bajaj','JL511001',{ status:'closed' })]);
  assert.deepEqual(links.map(l => [l.itemId, l.kind, l.productId, l.sure]), [['MCO1','loose','a',true], ['MCO2','loose','c',false]]);
});

test('una referencia repetida en dos publicaciones no se enlaza sola', () => {
  const links = findLinks([product('a','Bomba de aceite NS150','JL511001')], [listing('MCO1','Bomba','JL511001'), listing('MCO2','Bomba','JL511001')]);
  assert.deepEqual(links.map(l => [l.itemId, l.sure]), [['MCO1',false], ['MCO2',false]]);
});

test('avisa lo que falta en Ajustes y propone la logística que ya usa la cuenta', () => {
  const ready = { fixedCostMode:'operating', logisticType:'cross_docking' };
  assert.deepEqual(settingsBlockers(ready, []), []);
  const items = ['cross_docking','drop_off','cross_docking'].map((logistic_type, i) => listing('MCO'+i,'x',undefined,{ shipping:{ logistic_type } }));
  const blockers = settingsBlockers({ fixedCostMode:'unconfirmed', fixedCostCOP:8200, logisticType:null }, items);
  assert.deepEqual(blockers.map(b => [b.id, b.suggested]), [['fixedCost', undefined], ['logistics', 'cross_docking']]);
  assert.match(blockers[0].text, /costo fijo de \$\s?8\.200/, 'dice de qué importe se trata');
  assert.match(blockers[1].text, /2 de 3/);
  assert.equal(settingsBlockers({ ...ready, logisticType:null }, [])[0].suggested, undefined);
});

const row = (more: Partial<Correction> = {}): Correction => ({ key:'product:a', name:'Balancín', itemId:'MCO1', status:'Activo', sold:0, target:{ id:'MCO388600', sure:true },
  needs:[{ id:'BRAND', name:'Marca', value:'Bajaj' }, { id:'MODEL', name:'Modelo', value:'' }], ...more });

test('una fila queda lista cuando tiene sección y todos los datos que pide', () => {
  assert.equal(isReady(row()), false);
  const complete = withEdit(row(), { values:{ MODEL:' NS200 ' } });
  assert.equal(isReady(complete), true);
  assert.equal(isReady({ ...complete, problem:'Falta al menos una foto en la tienda.' }), false);
  assert.equal(isReady({ ...complete, target:null }), false);
  // Another section asks for other data: until they arrive the previous ones are not used.
  const target = { id:'MCO169849', sure:true };
  assert.equal(withEdit(row(), { target }).needs, null);
  assert.equal(isReady(withEdit(row(), { target })), false);
  assert.equal(isReady(withEdit(row(), { target, needs:[] })), true);
});

test('empieza marcado solo lo que no necesita una decisión', () => {
  const complete = withEdit(row(), { values:{ MODEL:'NS200' } });
  assert.equal(startsPicked(complete), true);
  assert.equal(startsPicked(row()), false, 'falta un dato');
  assert.equal(startsPicked({ ...complete, target:{ id:'MCO388600', sure:false } }), false, 'la sección está por confirmar');
  // MeLi took it down for good: publishing it again can repeat the infringement, so a person decides.
  assert.equal(startsPicked({ ...complete, review:{ stage:'Dada de baja', final:true } }), false);
  assert.equal(startsPicked({ ...complete, review:{ stage:'Oculta' } }), true);
  // What MeLi already answered is not sent again by itself.
  for (const state of ['done','refused','pending'] as const) assert.equal(startsPicked(complete, { state, text:'' }), false);
  const [a, b] = [product('product:a','A',null,'MCO1'), product('product:b','B',null)];
  const crossed: LinkRow = { itemId:'MCO1', name:'B', status:'Activo', kind:'crossed', sure:true, product:b, linkedTo:a };
  assert.equal(startsPicked(crossed), true);
  assert.equal(startsPicked({ ...crossed, sure:false }), false);
  assert.equal(startsPicked({ ...crossed, product:undefined }), false);
  assert.equal(startsPicked(crossed, { state:'refused', text:'' }), false);
});

test('una respuesta vale para la publicación que se envió, no para otra del mismo producto', () => {
  assert.equal(rowId('wrong', row()), rowId('wrong', row({ status:'Pausada', target:null })));
  assert.notEqual(rowId('wrong', row()), rowId('wrong', row({ itemId:'MCO2' })), 'el producto cambió de publicación');
  assert.notEqual(rowId('wrong', row()), rowId('review', row()));
  assert.notEqual(rowId('missing', row({ itemId:null })), rowId('missing', row({ key:'product:b', itemId:null })));
  const link: LinkRow = { itemId:'MCO1', name:'B', status:'Activa', kind:'loose', sure:false };
  assert.equal(rowId('links', link), rowId('links', { ...link, product:product('product:b','B',null) }), 'elegir otro producto no cambia de fila');
});

test('resume cada envío con lo que se hizo', () => {
  assert.equal(summaryOf({ done:12, refused:1, pending:0 }, 7, ['publicado','publicados']), '12 publicados, 1 no se pudo, 7 sin enviar');
  assert.equal(summaryOf({ done:1, refused:2, pending:3 }, 0, ['corregida','corregidas']), '1 corregida, 2 no se pudieron, 3 sin confirmar');
});

test('envía la sección elegida con los datos que se ven en la fila', () => {
  const complete = withEdit(row(), { values:{ MODEL:' NS200 ' } });
  const sent = { key:'product:a', categoryId:'MCO388600', fields:{ BRAND:'Bajaj', MODEL:'NS200' }, confirm:true };
  assert.deepEqual(correctionRequest(complete, 'move'), { action:'move', ...sent });
  assert.deepEqual(correctionRequest(complete, 'replace'), { action:'replace', itemId:'MCO1', ...sent });
  // MeLi closed the previous one: the link goes to the new listing.
  assert.equal(correctionRequest(complete, 'publish').action, 'replace');
  assert.deepEqual(correctionRequest({ ...complete, itemId:null }, 'publish'), { action:'publish', ...sent });
  const [a, b] = [product('product:a','A',null,'MCO1'), product('product:b','B',null)];
  assert.deepEqual(linkRequest({ itemId:'MCO1', name:'B', status:'Activo', kind:'crossed', sure:true, product:b, linkedTo:a }),
    { action:'link', itemId:'MCO1', key:'product:b', linkedTo:'product:a', current:null, confirm:true });
});

test('envía de a una, sigue tras un rechazo y se detiene si MeLi no responde', async () => {
  const run = async (answers: (Outcome['state'] | number)[], stopAfter = 99) => {
    const seen: string[] = [];
    const reason = await sendOneByOne(answers, async answer => {
      if (typeof answer === 'number') throw Object.assign(new Error('Fallo ' + answer), { status:answer || undefined });
      return { state:answer, text:'' };
    }, (_, outcome) => seen.push(outcome.state), () => seen.length >= stopAfter);
    return [seen.join(' '), reason] as const;
  };
  assert.deepEqual(await run(['done','refused','refused','refused','done']), ['done refused refused refused done', undefined]);
  // A refused request changed nothing. Without an answer nobody knows.
  assert.deepEqual(await run([422,'done',409]), ['refused done refused', undefined]);
  assert.deepEqual(await run(['pending','done',502]), ['pending done pending', undefined]);
  const [seen, reason] = await run(['done',0,502,'done']);
  assert.equal(seen, 'done pending pending');
  assert.match(reason ?? '', /no confirmó/);
  for (const status of [401,403,429]) assert.deepEqual(await run([status,'done']), ['refused', 'Fallo ' + status]);
  assert.deepEqual(await run(['done','done','done'], 2), ['done done', undefined]);
});

test('el detalle de cada grupo cuadra con su número', () => {
  const link = (kind: LinkRow['kind'], known: boolean): LinkRow => ({ itemId:'MCO1', name:'Balinera', status:'Activa', kind, sure:known,
    ...(known && { product:{ id:'product:a', name:'Balinera', sku:null, itemId:null } }) });
  // The number counts the ones that can be corrected. A listing without a known product is told apart.
  assert.equal(groupFacts.links({ links:[link('crossed',true), link('crossed',true), link('loose',true), link('loose',false), link('loose',false)] }),
    '2 cambiadas entre sí, 1 por unir. Además, 2 sin repuesto', 'el número del grupo cuenta 3: las otras 2 van aparte');
  assert.equal(groupFacts.links({ links:[link('crossed',true)] }), '1 cambiada entre sí');
  assert.equal(groupFacts.links({ links:[] }), 'Nada por unir');
  assert.equal(groupFacts.links({ links:[link('loose',false)] }), 'Nada por unir. Además, 1 sin repuesto');
  const row = (sure: boolean): Correction => ({ key:'product:a', name:'Balinera', itemId:'MCO1', status:'Activa', sold:0, target:{ id:'MCO2', sure }, needs:[] });
  assert.equal(groupFacts.wrong({ wrong:[row(true), row(false), row(false)] }), '1 segura, 2 por confirmar');
  assert.equal(groupFacts.missing({ missing:[row(true), { ...row(true), needs:null }] }), '1 con los datos completos');
});
