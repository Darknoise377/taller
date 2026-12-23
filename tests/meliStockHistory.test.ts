import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, paidSales } from '../src/lib/meli/analytics';
import { buildPlan, defaults } from '../src/lib/meli/planning';
import { initialGoals,portfolio } from '../src/lib/meli/portfolio';
import { dailyStock,inventoryStats,localSlot,withStockSignals,type StockHistory } from '../src/lib/meli/stockHistory';
import { computeCompoundStock } from '../src/lib/meli/sync';

const end=Date.parse('2026-12-22T05:00:00Z');
const plan=buildPlan(paidSales([{
  meliOrderId:'1',status:'paid',createdAt:new Date(end),realCommission:100,realShippingCost:0,
  purchaseCost:900,operatingCost:0,basePrice:null,
  rawPayload:{total_amount:2000,date_created:new Date(end-1).toISOString(),
    order_items:[{item:{id:'MCO12'},quantity:7,unit_price:2000/7}]},
}],null),[],[],[],{...defaults,days:7},end);
const {start}=plan.window;
const goals={...initialGoals,mode:'rotation' as const};
const readings=(n:number,value:number)=>Object.fromEntries(Array.from({length:n},(_,i)=>[i,value]));
const history=(value:number):StockHistory=>({
  start,end,current:0,latest:end-1,series:[{itemId:'MCO12',changed:false,
    days:Array.from({length:7},(_,i)=>dailyStock(start+i*DAY,readings(24,value))!)}],
});
const key=portfolio(plan,7,goals)[0].key;
const report=(data:StockHistory)=>portfolio(plan,7,goals,{[key]:99},inventoryStats(data,plan.window))[0];

test('el cambio de año y la medianoche se registran en Bogotá',()=>{
  const jan=Date.parse('2027-01-01T05:00:00Z');
  assert.deepEqual(localSlot(jan-1),{date:'2026-12-31',day:jan-DAY,hour:23});
  assert.deepEqual(localSlot(jan),{date:'2027-01-01',day:jan,hour:0});
});

test('un valor ausente, negativo o una hora inválida no representan inventario cero',()=>{
  for(const invalid of [null,[],{}, {24:1},{0:-1},{0:null},{0:0.1},{'01':1}]) assert.equal(dailyStock(start,invalid),null);
  const empty=history(4);
  empty.series[0].days=[];
  assert.equal(inventoryStats(empty,plan.window).size,0);
  assert.deepEqual(dailyStock(start,{0:0,1:3}),{day:start,count:2,sum:3,min:0,max:3,zeros:1});
});

test('el promedio completo tiene prioridad sobre el manual e incluye lecturas de cero',()=>{
  const data=history(4);
  data.series[0].days[0]=dailyStock(start,readings(24,0))!;
  const result=report(data);
  assert.equal(result.average,24/7);
  assert.equal(result.rotation,7/(24/7));
  assert.equal(result.source,'Automático');
  assert.equal(result.history!.observed,168);
  assert.equal(result.history!.zeros,24);
  const alerts=withStockSignals(plan,inventoryStats(data,plan.window));
  assert.ok(alerts.signals.some(s=>s.reason.includes('24 de 168')));
  assert.equal(alerts.units,plan.units);
});

test('una hora ausente mantiene el respaldo manual incluso con órdenes de hoy o días repetidos',()=>{
  const data=history(4);
  const days=data.series[0].days;
  days[0]=dailyStock(start,readings(23,3))!;
  days.push(days[0],dailyStock(end,readings(24,15))!);
  const result=report(data);
  assert.equal(result.source,'Manual');
  assert.equal(result.average,99);
  assert.equal(result.history!.observed,167);
  assert.equal(result.history!.completeDays,6);
  assert.equal(inventoryStats(data,{start:start+DAY,end}).size,0);
});

test('un promedio automático cero no se sustituye por un valor manual ni produce infinito',()=>{
  const row=report(history(0));
  assert.equal(row.average,0);
  assert.equal(row.rotation,null);
  assert.equal(row.group,'stock');
});

test('un cambio de kit impide automatizar el promedio aunque estén todas las horas',()=>{
  const data=history(9);
  data.series[0].changed=true;
  const stats=inventoryStats(data,plan.window);
  assert.equal(stats.get('MCO12')!.average,null);
  assert.equal(portfolio(plan,7,goals,{},stats)[0].source,'Pendiente');
  assert.ok(withStockSignals(plan,stats).signals.some(s=>s.reason.includes('composición del combo')));
});

test('las líneas repetidas del mismo repuesto comparten existencias al calcular kits completos',()=>{
  const part={productId:'p',quantity:2,product:{stock:9}};
  assert.equal(computeCompoundStock(10,[part,{...part,quantity:1}]),3);
  assert.equal(computeCompoundStock(1,[part]),1);
  assert.equal(computeCompoundStock(10,[{...part,quantity:0}]),0);
});
