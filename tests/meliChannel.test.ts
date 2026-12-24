import test from 'node:test';
import assert from 'node:assert/strict';
import { attributesToSend, campaignFigures, changesOf, checkCopy, editableFields, fieldGroups, initialFields, issuesFor, liveListing,
  lostAttributes, pendingFields, publicationFields, publishedFields, validBarcode, validateAnswer, valuesOf } from '../src/lib/meli/editorial';
import type { MeliCategoryAttribute, MeliItemDetail } from '../src/lib/meli/client';

const field = (id:string,value_type='string'):MeliCategoryAttribute=>({ id, name:id, tags:{ required:true }, value_type });

test('no se infieren GTIN, modelo ni un código de barras como número de pieza',()=>{
  const fields = ['BRAND','SELLER_SKU','GTIN','MODEL','PART_NUMBER'].map(id=>field(id));
  const values = initialFields(fields,{brand:'Prueba',sku:'4006381333931'});
  assert.deepEqual(values,{BRAND:'Prueba',SELLER_SKU:'4006381333931'});
  assert.equal(issuesFor(fields,values).length,3);
  assert.throws(()=>publicationFields(fields,values),/Fichas/);
  assert.deepEqual(initialFields(fields),{});
});

test('el número de pieza sale de la referencia cuando trae un código del fabricante',()=>{
  const number = (sku:string)=>initialFields([field('PART_NUMBER')],{sku}).PART_NUMBER;
  for (const [sku,code] of [['JL541223','JL541223'],[' 040181U ','040181U'],['LAM535','LAM535'],['KIT PISTON STANDAR NS 200 CODIGO: JL521200','JL521200'],
    ['36JL0189 CULATA PULSAR 200 NS CARBURADA','36JL0189'],['EXPLORADORA DUAL COLOR CON DIRECCIONAL HP-U168-02','HP-U168-02']]) assert.equal(number(sku),code,sku);
  // Plain words, viscosities and models are not a code.
  for (const sku of ['Swiche clutch dominar 250 400   pulsar 200 fi','ACEITE castrol 20w50','balinera 63/28  C3 KOYO','GUANTES FOX','4006381333931',''])
    assert.equal(number(sku),undefined,sku);
});

test('valida GTIN por longitud y dígito de control',()=>{
  for (const valid of ['96385074','036000291452','4006381333931','10012345000017']) assert.ok(validBarcode(valid),valid);
  for (const invalid of ['0000000000000','4006381333932','SKU123456789012','1234','400638133393']) assert.ok(!validBarcode(invalid));
});

test('valida unidades, opciones y campos de solo lectura con la categoría actual',()=>{
  const fields = [
    {...field('UNIT_VOLUME','number_unit'),allowed_units:[{id:'ml',name:'mL'}]},
    {...field('MODEL','list'),values:[{id:'1',name:'NS200'}]},
    {...field('META'),tags:{required:true,read_only:true}},
  ];
  assert.equal(issuesFor(fields,{UNIT_VOLUME:'1 kg',MODEL:'NS'}).length,2);
  assert.deepEqual(publicationFields(fields,{UNIT_VOLUME:'500 mL',MODEL:'NS200',META:'otro',COST:'123'}),[
    {id:'UNIT_VOLUME',value_name:'500 mL'},{id:'MODEL',value_id:'1',value_name:'NS200'},
  ]);
});

test('muestra los datos que MeLi admite por la API y descarta los que fija la categoría',()=>{
  const fields:MeliCategoryAttribute[] = [
    {...field('BRAND')}, {...field('VEHICLE_TYPE','list'),tags:{required:true,fixed:true}}, {...field('SELLER_SKU'),tags:{hidden:true}},
    {...field('SELLER_PACKAGE_WEIGHT','number_unit'),tags:{hidden:true}}, {...field('DATA_SOURCE'),tags:{hidden:true}},
    {...field('MATERIAL'),tags:{}}, {...field('SIZE_CHART','picture_id'),tags:{}},
  ];
  assert.deepEqual(editableFields(fields).map(a=>a.id),['BRAND','SELLER_SKU','SELLER_PACKAGE_WEIGHT','MATERIAL']);
  assert.deepEqual(fieldGroups(fields).map(g=>g.fields.map(a=>a.id)),[['BRAND'],['MATERIAL'],['SELLER_SKU'],['SELLER_PACKAGE_WEIGHT']]);
  assert.deepEqual(issuesFor(fields,{BRAND:'Bajaj'}),[]);
});

test('un kit explica por qué no tiene código de barras y el código reemplaza ese motivo',()=>{
  const fields:MeliCategoryAttribute[] = [{...field('GTIN'),tags:{}},{...field('EMPTY_GTIN_REASON','list'),tags:{},
    values:[{id:'17055158',name:'La pieza es artesanal'},{id:'17055159',name:'El producto es un kit o un pack'}]}];
  assert.deepEqual(initialFields(fields,undefined,true),{EMPTY_GTIN_REASON:'El producto es un kit o un pack'});
  assert.deepEqual(initialFields(fields,{sku:'1'}),{});
  assert.deepEqual(pendingFields(fields,{GTIN:'4006381333931'}),[]);
  assert.deepEqual(pendingFields(fields,{EMPTY_GTIN_REASON:'La pieza es artesanal'}),[]);
  assert.equal(pendingFields(fields,{}).length,2);
});

test('los datos con varios valores se validan uno por uno',()=>{
  const oem = {...field('OEM'),tags:{multivalued:true}}, size = {...field('SIZES','number'),tags:{multivalued:true}};
  assert.deepEqual(valuesOf(oem,'JF511200, DJ1011,  A1'),['JF511200','DJ1011','A1']);
  assert.deepEqual(valuesOf(size,'1,5, 2'),['1,5','2']);
  assert.deepEqual(issuesFor([size],{SIZES:'1,5, dos'}),['Verifica el número en SIZES']);
  assert.equal(issuesFor([{...field('GTIN'),tags:{multivalued:true}}],{GTIN:'4006381333931, 123'}).length,1);
});

const item = {id:'MCO1',seller_id:5,title:'Filtro Aceite Bajaj NS200',family_name:'Filtro Aceite NS200',price:20000,available_quantity:3,status:'active',
  category_id:'MCO55',sold_quantity:2,sale_terms:[{id:'WARRANTY_TYPE',value_id:'2230280',value_name:'Garantía del vendedor'},{id:'WARRANTY_TIME',value_name:'90 días'}],
  pictures:[{id:'P1',secure_url:'https://http2.mlstatic.com/1.jpg',max_size:'800x800'}],
  attributes:[{id:'BRAND',name:'Marca',value_id:'9',value_name:'Bajaj'},{id:'VEHICLE_TYPE',name:'Tipo de vehículo',value_id:'7',value_name:'Moto'},
    {id:'OEM',name:'OEM',value_name:'JF511200',values:[{name:'JF511200'},{name:'DJ1011'}]},{id:'ITEM_CONDITION',name:'Condición',value_id:'2230284',value_name:'Nuevo'}],
} satisfies MeliItemDetail;
const attrs:MeliCategoryAttribute[] = [{...field('BRAND'),name:'Marca'},{...field('VEHICLE_TYPE','list'),tags:{required:true,fixed:true}},
  {...field('OEM'),tags:{multivalued:true}},{...field('MATERIAL','list'),name:'Material',tags:{},values:[{id:'31',name:'Papel'}]},{...field('MODEL'),tags:{}}];

test('compara la ficha con lo publicado y no toca lo que la ficha no menciona',()=>{
  const live = liveListing(item,'Texto publicado',attrs);
  assert.deepEqual(live.attributes,{BRAND:'Bajaj',OEM:'JF511200, DJ1011'});
  assert.deepEqual(changesOf(attrs,live,{title:'Filtro Aceite NS200',description:'Texto publicado\r\n',attributes:{}}),[]);
  assert.deepEqual(changesOf(attrs,live,{title:live.name,description:'Texto publicado',attributes:publishedFields(live)}),[]);
  const changes = changesOf(attrs,live,{title:'Filtro de aceite Pulsar NS200',description:'Texto nuevo',
    attributes:{MATERIAL:'Papel',OEM:'',WARRANTY_TIME:'6 meses'}});
  assert.deepEqual(changes.map(c=>[c.id,c.before,c.after]),[['title','Filtro Aceite NS200','Filtro de aceite Pulsar NS200'],
    ['OEM','JF511200, DJ1011',''],['MATERIAL','','Papel'],
    ['warranty','Garantía del vendedor: 90 días.','Garantía del vendedor: 6 meses.'],['description','Texto publicado','Texto nuevo']]);
  assert.match(changes[0].warning ?? '',/ventas/);
  assert.ok(changesOf(attrs,liveListing({...item,catalog_listing:true},'x',attrs),{title:'Otro',description:'x',attributes:{}})[0].blocked);
  // Without the published text there is nothing to compare, so it cannot be replaced by accident.
  assert.match(changesOf(attrs,liveListing(item,null,attrs),{title:live.name,description:'x',attributes:{}})[0].blocked ?? '',/leer/);
});

test('al cambiar un dato reenvía los demás y detecta si MeLi quitó alguno',()=>{
  assert.deepEqual(attributesToSend(item,attrs,{MATERIAL:'Papel',OEM:''}),[
    {id:'BRAND',value_id:'9',value_name:'Bajaj'},{id:'ITEM_CONDITION',value_id:'2230284',value_name:'Nuevo'},
    {id:'MATERIAL',value_id:'31',value_name:'Papel'},{id:'OEM',value_id:null,value_name:null}]);
  assert.deepEqual(attributesToSend(item,attrs,{MATERIAL:'Papel'}).find(a=>a.id==='OEM'),{id:'OEM',value_name:'JF511200, DJ1011'});
  const after = {...item,attributes:item.attributes.filter(a=>a.id!=='ITEM_CONDITION' && a.id!=='OEM')};
  assert.deepEqual(lostAttributes(item,after,{OEM:''}),['Condición']);
});

test('lo publicado no bloquea la ficha, pero no se puede borrar un dato obligatorio',()=>{
  const live = {MATERIAL:'Fibra antigua',BRAND:'Bajaj'};
  assert.deepEqual(issuesFor(attrs,{BRAND:'Bajaj',MATERIAL:'Fibra antigua'},live),[]);
  assert.deepEqual(issuesFor(attrs,{MATERIAL:'Fibra antigua'},live),['Falta Marca']);
  assert.deepEqual(issuesFor(attrs,{BRAND:'Bajaj'},{}),[]);
  assert.deepEqual(issuesFor(attrs,{BRAND:'Bajaj',MATERIAL:'Otra'},live),['Elige una opción válida para Material']);
  assert.equal(issuesFor(attrs,{BRAND:'Bajaj',WARRANTY_TIME:'tres meses'}).length,1);
  assert.deepEqual(issuesFor(attrs,{BRAND:'Bajaj',WARRANTY_TIME:'3 meses',WARRANTY_TYPE:'Garantía de fábrica'}),[]);
  assert.doesNotThrow(()=>checkCopy('FILTRO **GRATIS**','Texto nuevo',60,{name:'FILTRO **GRATIS**',description:'x'}));
});

test('no envía respuestas ajenas, duplicadas o con datos de contacto',()=>{
  const q={id:1234,seller_id:5,status:'UNANSWERED',text:'¿Está disponible?',item_id:'MCO55',date_created:'2026-12-10'};
  assert.doesNotThrow(()=>validateAnswer(q,'5','1234','MCO55','¿Qué modelo tienes?'));
  assert.throws(()=>validateAnswer(q,'6','1234','MCO55','Texto'));
  assert.throws(()=>validateAnswer(q,'5','1234','MCO65','Texto'));
  assert.throws(()=>validateAnswer({...q,answer:{text:'Enviada'}},'5','1234','MCO55','Texto'));
  for (const text of [' ','https://ejemplo.com','cliente@example.com','300 123 4567','a'.repeat(2001)]) {
    assert.throws(()=>validateAnswer(q,'5','1234','MCO55',text));
  }
});

test('rechaza copias promocionales y HTML inesperado',()=>{
  assert.throws(()=>checkCopy('Filtro gratis','Filtro'));
  assert.throws(()=>checkCopy('Filtro','<script>texto</script>'));
  assert.doesNotThrow(()=>checkCopy('Filtro de aceite','Filtro de aceite NS 200.'));
});

test('métricas de publicidad preservan ceros y evitan divisiones inválidas',()=>{
  const ad = {id:1,name:'Filtro',status:'active'};
  assert.deepEqual(campaignFigures({...ad,metrics:{clicks:20,prints:1000,cost:20000,total_amount:80000}}),
    {roas:4,acos:25,ctr:2,cpc:1000});
  assert.deepEqual(campaignFigures({...ad,metrics:{clicks:0,prints:50,cost:20000,total_amount:0}}),
    {roas:0,acos:null,ctr:0,cpc:null});
  assert.deepEqual(campaignFigures(ad),{roas:null,acos:null,ctr:null,cpc:null});
});
