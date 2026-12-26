import test from 'node:test';
import assert from 'node:assert/strict';
import { paidSales } from '../src/lib/meli/analytics';
import { buildPlan, defaults } from '../src/lib/meli/planning';
import { arrivals, deliveryStatus, netPurchase, orderTotals, type InboundOrder } from '../src/lib/meli/inbound';

const today='2026-12-22';
const order:InboundOrder={id:'doc1',supplier:'Andina',reference:'OC-001',expected:'2026-12-24',status:'open',
  version:1,events:[],items:[{productId:'a',name:'Filtro',sku:'F-01',ordered:12,received:0,unitCost:1200}]};
const split=(received:number):InboundOrder=>({...order,items:[{...order.items[0],received}]});
const sales=paidSales([{meliOrderId:'100',status:'paid',stockSnapshot:{products:[{id:'a',quantity:30}]},
  createdAt:today,basePrice:null,rawPayload:{date_created:'2026-12-21T18:00:00Z',total_amount:120000}}],null);
const summary=(orders:InboundOrder[],stock=2)=>buildPlan(sales,[],[
  {id:'a',stock,sku:'F-01',name:'Filtro',cost:1200}],[],defaults,Date.parse(today+'T05:00:00Z'),orders);

test('la recepción parcial transfiere el saldo al stock sin descontarlo de nuevo',()=>{
  const initial=summary([order]);
  const partial=summary([split(5)],7);
  assert.equal(initial.units,10);
  assert.equal(partial.units,10);
  assert.equal(partial.amount,12000);
  assert.equal(partial.stock[0].inbound,7);
  assert.equal(partial.stock[0].coverage,7);
  assert.equal(partial.stock[0].grossBuy,17);
  assert.equal(partial.stock[0].gap,0);
  assert.equal(deliveryStatus(split(5),today),'Llegó una parte');
});

test('solo las entregas dentro del horizonte reducen la sugerencia',()=>{
  const plan=summary([{...order,expected:'2026-12-21'},{...order,expected:'2027-01-15'},
    {...order,expected:today}]);
  const row=plan.stock[0];
  assert.equal(row.delayed,12);
  assert.equal(row.later,12);
  assert.equal(row.inbound,12);
  assert.equal(row.buy,10);
  assert.ok(plan.signals.some(s=>s.purchaseId==='doc1' && s.priority===1));
  assert.equal(deliveryStatus({...order,expected:'2026-12-21'},today),'Atrasado');
});

test('pedidos ya recibidos y saldos cancelados no afectan la siguiente compra',()=>{
  const closed:InboundOrder={...split(5),status:'cancelled'};
  const full:InboundOrder={...split(12),status:'received'};
  assert.equal(summary([closed,full],7).units,17);
  assert.deepEqual(orderTotals(closed),{ordered:12,received:5,outstanding:0,amount:0,missing:0,cancelled:7});
  assert.equal(orderTotals(full).cancelled,0);
  assert.equal(orderTotals(split(5)).amount,8400);
});

test('el riesgo previo a la entrega usa fechas en orden y suma las entregas anteriores',()=>{
  const list=arrivals([{...order,expected:'2026-12-31'},{...split(10),expected:'2026-12-23'}],today);
  const net=netPurchase(30,2,22,defaults,list.get('a'));
  assert.equal(net.gap,5);
  assert.equal(net.inbound,14);
  assert.equal(net.buy,8);
});

test('exceso de mercancía en camino no produce compras ni importes negativos',()=>{
  const result=summary([order,{...order,id:'doc2'}]);
  assert.equal(result.amount,0);
  assert.equal(result.units,0);
  assert.equal(result.stock[0].gap,0);
  assert.equal(summary([order],11).units,0);
});

test('un costo pendiente queda separado de los importes verificados',()=>{
  const mixed={...order,items:[...order.items,{...order.items[0],productId:'b',unitCost:null}]};
  const result=orderTotals(mixed);
  assert.equal(result.amount,14400);
  assert.equal(result.missing,1);
  assert.equal(result.outstanding,24);
});
