import test from 'node:test';
import assert from 'node:assert/strict';
import { matchingKits, receiptRequest, returnBalance, ReturnConflict } from '../src/lib/meli/returns';

const parts=[{id:'a',quantity:2},{id:'b',quantity:1}];
const kit={id:'kit',quantity:1,parts};
const sale={products:parts,combos:[kit]};
const current={id:'kit',soldCount:1,items:[{productId:'b',quantity:1},{productId:'a',quantity:2}]};
const line={id:'a',accepted:1,damaged:0,missing:0};
const request={action:'receive',orderId:'101',sellerId:'123',confirm:true,note:'Primer paquete',version:0,lines:[line]};

test('Una recepción parcial conserva el saldo y el kit espera la última pieza',()=>{
  const first=returnBalance(sale,[[line]]);
  assert.equal(first.pending,2);
  assert.deepEqual(matchingKits(first,[current]),[]);
  const last=returnBalance(sale,[[line],[line,{...line,id:'b'}]]);
  assert.equal(last.pending,0);
  assert.deepEqual(matchingKits(last,[current]),[{id:'kit',quantity:1}]);
  assert.deepEqual(matchingKits(last,[{...current,items:[{productId:'a',quantity:1},
    {productId:'b',quantity:1},{productId:'a',quantity:1}]}]),[{id:'kit',quantity:1}]);
  assert.equal(parts[0].quantity,2);
});

test('Daños y faltantes cierran el saldo sin volver a inventario',()=>{
  const final=returnBalance(sale,[[{...line,damaged:1},{...line,id:'b',accepted:0,missing:1}]]);
  assert.equal(final.pending,0);
  assert.equal(final.products[0].accepted,1);
  assert.equal(final.complete,false);
  assert.deepEqual(matchingKits(final,[current]),[]);
});

test('Rechaza duplicados, excesos acumulados, líneas ajenas y descuentos ambiguos',()=>{
  for (const events of [[[line,line]],[[line],[{...line,damaged:2}]],[[{...line,id:'x'}]],[[{...line,accepted:-2}]]])
    assert.throws(()=>returnBalance(sale,events),ReturnConflict);
  for (const products of [[],[...parts,parts[0]],[{id:'b',quantity:1.1}]])
    assert.throws(()=>returnBalance({...sale,products},[]),ReturnConflict);
});

test('Nunca repone el kit con otra composición, sin receta histórica o sin ventas suficientes',()=>{
  const event=[[{...line,accepted:2},{...line,id:'b'}]];
  const result=returnBalance(sale,event);
  assert.deepEqual(matchingKits(result,[{...current,items:[{productId:'a',quantity:3}]}]),[]);
  assert.deepEqual(matchingKits(result,[{...current,soldCount:0}]),[]);
  const old=returnBalance({...sale,combos:[{id:'kit',quantity:1}]},event);
  assert.deepEqual(matchingKits(old,[current]),[]);
});

test('Exige motivo, confirmación y cantidades enteras sin campos inyectados',()=>{
  assert.equal(receiptRequest.safeParse(request).success,true);
  for (const change of [{confirm:false},{note:'   '},{actorId:'otro'},{lines:[]},{lines:[line,line]},
    {lines:[{...line,accepted:0}]},{lines:[{...line,missing:1.5}]},{lines:[{...line,quantity:2}]}])
    assert.equal(receiptRequest.safeParse({...request,...change}).success,false);
});
