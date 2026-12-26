import test from 'node:test';
import assert from 'node:assert/strict';
import { paidSales, DAY } from '../src/lib/meli/analytics';
import { abc, buildPlan, defaults, planWindow, replenishment, type Offer, type Part } from '../src/lib/meli/planning';
import { solvePrice } from '../src/lib/meli/officialPrice';
import type { MeliOrderRow } from '../src/app/admin/meli/types';

const now = Date.parse('2026-12-23T04:30:00Z');
const end = Date.parse('2026-12-22T05:00:00Z');
const parts:Part[] = [
  {id:'a',name:'Filtro',cost:5000,stock:1,sku:'FA'},
  {id:'b',name:'Empaque',cost:null,stock:0,sku:'EB'},
];
const offers:Offer[] = [
  {itemId:'MCO1',name:'Filtro',cost:5000,stock:1,combo:false,status:'ACTIVE',price:12000,guard:null,components:[{id:'a',quantity:1}]},
  {itemId:'MCO2',name:'Kit',cost:null,stock:0,combo:true,status:'ACTIVE',price:26000,guard:null,
    components:[{id:'a',quantity:2},{id:'b',quantity:1}]},
];
const order:MeliOrderRow = {
  meliOrderId:'100',status:'paid',createdAt:new Date(now),realShippingCost:5000,realCommission:2000,
  basePrice:null,purchaseCost:70000,operatingCost:1000,
  rawPayload:{date_created:new Date(end-1).toISOString(),total_amount:64000,order_items:[
    {item:{id:'MCO1'},quantity:1,unit_price:12000},{item:{id:'MCO2'},quantity:2,unit_price:26000},
  ]},
};
const summarize=(orders:MeliOrderRow[])=>buildPlan(paidSales(orders,null),offers,parts,[],defaults,now);

test('usa únicamente días completos de Bogotá y excluye cancelaciones y reembolsos',()=>{
  assert.equal(planWindow(now,30).end,end);
  const orders = [end,end-1,end-30*DAY,end-30*DAY-1,end-60*DAY,end-60*DAY-1].map(t=>
    ({...order,rawPayload:{...order.rawPayload,date_created:new Date(t).toISOString()}}));
  const result=summarize([...orders,{...order,status:'cancelled'},{...order,status:'refunded'}]);
  assert.equal(result.orderCount,2);
  assert.equal(result.ranking.find(r=>r.itemId==='MCO2')!.prior,4);
  assert.equal(result.gross,128000);
});

test('respeta la composición histórica y evita duplicar las piezas del kit y los ingresos',()=>{
  const plan=summarize([{...order,stockSnapshot:{products:[{id:'a',quantity:9},{id:'b',quantity:6}]}}]);
  assert.equal(plan.stock.find(x=>x.id==='a')!.units,9);
  assert.equal(plan.inferred,0);
  assert.equal(plan.gross,64000);
  assert.deepEqual(plan.ranking.map(r=>[r.gross,r.confirmed]),[[52000,0],[12000,0]]);
  assert.equal(plan.signals.filter(s=>s.kind==='Rentabilidad').length,1);
  assert.equal(plan.missingCost,1);
  assert.equal(plan.amount,35000);
});

test('marca demanda reconstruida y deja fuera del ABC líneas que no concilian',()=>{
  const plan=summarize([{...order,rawPayload:{...order.rawPayload,total_amount:60000}}]);
  assert.equal(plan.stock.find(p=>p.id==='a')!.estimated,5);
  assert.equal(plan.stock.find(p=>p.id==='b')!.estimated,2);
  assert.equal(plan.gross,0);
  assert.equal(plan.excludedGross,60000);
  assert.equal(plan.inferred,1);
  assert.equal(plan.stock.find(p=>p.id==='b')!.amount,null);
});

test('una línea sin vínculo impide inventar consumo parcial de una orden antigua',()=>{
  const result=summarize([{...order,rawPayload:{...order.rawPayload,order_items:[
    ...order.rawPayload!.order_items!,{item:{id:'MCO9'},quantity:1,unit_price:0},
  ]}}]);
  assert.equal(result.missingMovements,1);
  assert.deepEqual(result.stock,[]);
  assert.equal(result.gross,64000);
});

test('punto de pedido, cobertura y presupuesto redondean solo al finalizar',()=>{
  assert.deepEqual(replenishment(30,10,defaults),{daily:1,coverage:10,trigger:10,target:24,buy:14});
  assert.equal(replenishment(30,11,defaults).buy,0);
  assert.equal(replenishment(10,1,defaults).buy,7);
  assert.equal(replenishment(0,0,defaults).coverage,null);
  assert.equal(replenishment(0,0,defaults).buy,0);
});

test('de lo que se vende poco se compra cuando se agota, y el plan no se contradice',()=>{
  const slow=(stock:number)=>{const {trigger,buy}=replenishment(1,stock,defaults);return {trigger,buy};};
  assert.deepEqual([slow(1),slow(0)],[{trigger:0,buy:0},{trigger:0,buy:1}]);
  // Whatever sells, with the units of the notice there is something to buy and with one more there is not.
  for (const sold of [1,2,3,5,10,30,90]) {
    const {trigger}=replenishment(sold,0,defaults);
    assert.ok(replenishment(sold,trigger,defaults).buy>0,`${sold} vendidas, quedan ${trigger}`);
    assert.equal(replenishment(sold,trigger+1,defaults).buy,0,`${sold} vendidas, quedan ${trigger+1}`);
  }
});

test('ABC clasifica por monto, conserva empates y separa productos sin ventas',()=>{
  const grades=(values:number[])=>abc(values.map(gross=>({gross}))).map(r=>r.grade);
  assert.deepEqual(grades([1,80,15,4,0]),['A','B','C','C','—']);
  assert.deepEqual(grades([70,12,12,6]),['A','A','A','B']);
  assert.deepEqual(grades([0,0]),['—','—']);
});

test('detecta caídas de demanda con suficiente historial y una lectura reciente sin conversión',()=>{
  const before={...order,rawPayload:{...order.rawPayload,date_created:new Date(end-40*DAY).toISOString()}};
  const plan=buildPlan(paidSales(Array(5).fill(before),null),offers,parts,[{
    productId:'a',productName:'Filtro',basePrice:5000,meliPrice:12000,meliItemId:'MCO1',meliExport:true,localStatus:'ACTIVE',
    stock:1,syncState:'synced',resyncReasons:[],meliVisitsCheckedAt:new Date(now).toISOString(),meliVisitsTotal:55,
  }],defaults,now);
  assert.equal(plan.signals.filter(s=>s.kind==='Demanda').length,2);
  assert.equal(plan.signals.filter(s=>s.kind==='Conversión').length,1);
});

test('el nuevo precio satisface el ingreso de tienda y el margen sobre la venta sin duplicar cargos',async()=>{
  const config={fixedCostMode:'operating',fixedCostCOP:2000,extraMarginPercent:5,defaultListingType:'gold_special',freeShippingThresholdCOP:60000};
  for(const cost of [5000,29000,42000]) {
    for(const target of [0,10,35]) {
      const result=await solvePrice(35000,'gold_special',config,async(price,free)=>({
        fee:Math.round(price*.16)+700,fixed:700,rate:16,shipping:free?10800:0,freightSource:'cotizado',
      }),false,{cost,percent:target});
      assert.ok(result.net>=35000+result.meliPrice*.05);
      assert.ok(result.net-cost>=result.meliPrice*target/100);
      assert.equal(result.net,result.meliPrice-result.fee-result.shipping-2000);
      assert.equal(result.meliPrice%100,0);
    }
  }
});
