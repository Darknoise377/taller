import test from 'node:test';
import assert from 'node:assert/strict';
import { readNotice } from '../src/lib/meli/notices';
import { MeliApiError, explainError, meliReasons } from '../src/lib/meli/errors';

const account = {seller:'468424240',appId:'5503910054141466'};
const notice = (changes={})=>JSON.stringify({_id:'f9f08571',resource:'/orders/2195160686',user_id:468424240,topic:'orders_v2',
  application_id:5503910054141466,attempts:1,sent:'2026-12-20T10:00:00.000Z',...changes});

test('acepta un aviso real sin firma y conserva la orden para no repetirla',()=>{
  const now = new Date('2026-12-20T10:00:01Z');
  assert.deepEqual(readNotice(notice(),account,now),{type:'MELI_ORDERS_V2',
    payload:{topic:'orders_v2',resource:'/orders/2195160686',receivedAt:now.toISOString(),orderId:'2195160686'},
    same:{path:['orderId'],equals:'2195160686'}});
  const item = readNotice(notice({topic:'items',resource:'/items/MCO1234567890?attributes=price',user_id:'468424240'}),account);
  assert.equal(item?.payload.resource,'/items/MCO1234567890');
  assert.equal(item?.payload.orderId,undefined);
  assert.deepEqual(item?.same,{path:['resource'],equals:'/items/MCO1234567890'});
  assert.equal(readNotice(notice({topic:'shipments',resource:'/shipments/43001'}),account)?.type,'MELI_SHIPMENTS');
});

test('ignora avisos de otra cuenta, de otra aplicación o sin un recurso conocido',()=>{
  for (const changes of [{user_id:1},{user_id:undefined},{application_id:7},{topic:'questions',resource:'/questions/1'},{topic:'constructor'},
    {resource:'/orders/abc'},{resource:'/orders/1/../../users/me'},{resource:'https://ejemplo.com/orders/1'},{resource:null},
    {topic:'items',resource:'/items/MLA1234'},{resource:'/orders/'+'9'.repeat(40)}])
    assert.equal(readNotice(notice(changes),account),null,JSON.stringify(changes));
  for (const raw of ['','null','[]','"texto"','{mal']) assert.equal(readNotice(raw,account),null);
  assert.equal(readNotice(notice(),{appId:account.appId}),null);
  assert.ok(readNotice(notice({application_id:undefined}),{seller:account.seller}));
});

const refused = (cause:unknown,message='Validation error')=>({message,error:'validation_error',status:400,cause});
test('explica los rechazos de MeLi sin mezclar avisos',()=>{
  assert.deepEqual(meliReasons(refused([
    {type:'warning',code:'shipping.me2_adoption_mandatory',message:'ME2 adoption is mandatory for the user'},
    {type:'error',code:'item.attributes.missing_required',message:'The attributes [BRAND, TOOTH_COUNT] are required for category MCO1 and channel marketplace.'},
  ]),{TOOTH_COUNT:'Dientes'}),['Faltan datos obligatorios: Marca, Dientes']);
  assert.deepEqual(meliReasons(refused([{type:'error',code:'item.description.type.invalid',message:'The description must be in plain text'}])),
    ['La descripción tiene símbolos que Mercado Libre no acepta']);
  assert.deepEqual(meliReasons(refused([{cause_id:509,message:'Picture id 650349 is below the minimum allowed size.'}])),
    ['Cada foto necesita al menos 500 píxeles en uno de sus lados']);
  assert.deepEqual(meliReasons(refused([],'Cannot update item MCO1 [status:active, has_bids:true]')),
    ['La publicación ya tiene ventas y Mercado Libre no permite cambiar este dato']);
  // The reason MeLi gives in the text says more than the field it points to.
  assert.deepEqual(meliReasons(refused([{type:'error',code:'item.category_id.not_modifiable',message:'Category is not modifiable: item has bids'}])),
    ['La publicación ya tiene ventas y Mercado Libre no permite cambiar este dato']);
  assert.deepEqual(meliReasons({message:'item optimistic locking error',status:409,cause:0}),
    ['Mercado Libre todavía está haciendo otro cambio. Espera un minuto e intenta otra vez']);
  assert.deepEqual(meliReasons(refused([{type:'error',code:'nuevo.codigo',message:'x'.repeat(500)}]))[0].length,218);
  assert.deepEqual(meliReasons('texto'),[]);
});

test('no muestra respuestas crudas, consultas ni detalles internos',()=>{
  assert.match(explainError(new MeliApiError(403,'MeLi API GET /orders/1 → 403: {"secreto":1}')),/^Mercado Libre no dio permiso/);
  assert.match(explainError(new MeliApiError(503,'x')),/Mira cómo quedó antes de repetir/);
  assert.match(explainError(new MeliApiError(400,'MeLi API PUT → 400: <html>')),/^Mercado Libre no lo aceptó/);
  assert.match(explainError(Object.assign(new Error('Unique constraint failed on the fields'),{code:'P2002'})),/datos de la tienda/);
  assert.match(explainError(new DOMException('The operation was aborted due to timeout','TimeoutError')),/tardó en responder/);
  assert.equal(explainError(new Error('El combo no tiene imágenes.')),'El combo no tiene imágenes.');
  assert.equal(explainError(null),'No se pudo completar. Intenta otra vez.');
});
