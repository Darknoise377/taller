import test from 'node:test';
import assert from 'node:assert/strict';
import { costLines, previewCosts, type CostLine } from '../src/lib/meli/costImport';
import { portfolio, initialGoals } from '../src/lib/meli/portfolio';
import { costWorkbook, readCosts } from '../src/app/admin/meli/components/costWorkbook';
import { paidSales } from '../src/lib/meli/analytics';
import { buildPlan, defaults } from '../src/lib/meli/planning';
import type { MeliOrderRow } from '../src/app/admin/meli/types';

const now = Date.parse('2026-12-22T12:00:00Z');
const order:MeliOrderRow={meliOrderId:'200000000000000123',status:'paid',createdAt:new Date(now),
  realCommission:4000,realShippingCost:1000,purchaseCost:13000,operatingCost:0,basePrice:null,
  rawPayload:{date_created:'2026-12-20T13:00:00Z',total_amount:20000,
    order_items:[{item:{id:'MCO1',title:'Filtro'},quantity:5,unit_price:4000}]}};
const planFor=(orders:MeliOrderRow[])=>buildPlan(paidSales(orders,null),[],[],[],defaults,now);
const plan=planFor([order]);
const lines=costLines([{id:'a',name:'Filtro',cost:null,stock:50,sku:'0012',meliExport:true},
  {id:'b',name:'Otro',cost:100,stock:5,sku:null}],[],paidSales([order],null),plan.window);
const row=(value:unknown,line=2)=>({kind:'product' as const,line,cells:['a','0012','Filtro',null,value]});
const excel=async (book:Awaited<ReturnType<typeof costWorkbook>>)=>{
  const buf=await book.xlsx.writeBuffer();
  return new Uint8Array(buf).buffer;
};

test('plantilla XLSX conserva SKU, identificador largo, preparación cero y separa los costos',async()=>{
  assert.equal(lines.length,2);
  const book=await costWorkbook(lines);
  book.getWorksheet('Repuestos')!.getCell('E2').value=3500;
  book.getWorksheet('Ventas')!.getCell('E2').value=15000;
  const result=await readCosts(await excel(book),lines);
  assert.deepEqual(result.errors,[]);
  assert.deepEqual(result.changes.map(c=>[c.id,c.next,c.nextPreparation]),[['a',3500,null],[order.meliOrderId,15000,0]]);
  assert.equal(lines[1].cost,13000);
});

test('detecta fórmulas aunque tengan resultado y rechaza columnas alteradas',async()=>{
  const book=await costWorkbook(lines);
  const sheet=book.getWorksheet('Repuestos')!;
  sheet.getCell('E2').value={formula:'1+2',result:3};
  assert.equal((await readCosts(await excel(book),lines)).errors.length,1);
  sheet.getCell('B1').value='Otro nombre';
  const invalid=await excel(book);
  await assert.rejects(()=>readCosts(invalid,lines),/Descárgalo de nuevo/);
});

test('rechaza importes ambiguos, duplicados, referencias ajenas y cambios de costo',()=>{
  for(const v of [0,-1,3.5,'1.000','1,50','1e4',true,Infinity,100000000001])
    assert.equal(previewCosts(lines,[row(v)]).errors.length,1);
  assert.equal(previewCosts(lines,[row(1500),row(1800,3)]).errors.length,1);
  assert.equal(previewCosts([], [row(1500)]).errors.length,1);
  assert.equal(previewCosts([{...lines[0],cost:900}],[row(1500)]).errors.length,1);
  assert.equal(previewCosts(lines,[row(null)]).unchanged,1);
  assert.equal(previewCosts(lines,[row('1500')]).changes[0].next,1500);
});

test('la preparación vacía no se convierte en cero cuando faltaba en la venta',()=>{
  const old:CostLine={...lines[1],preparation:null};
  const input={kind:'order' as const,line:2,cells:[old.id,old.ref,old.name,old.cost,15000,null,null]};
  assert.equal(previewCosts([old],[input]).errors.length,1);
  assert.equal(previewCosts([old],[{...input,cells:[...input.cells.slice(0,6),0]}]).changes[0].nextPreparation,0);
});

test('clasifica por margen ponderado y separa ritmo de venta de rotación real',()=>{
  const base=portfolio(plan,30,initialGoals)[0];
  assert.equal(base.group,'grow');
  assert.equal(base.margin,10);
  assert.equal(base.pace,5);
  assert.equal(base.rotation,null);
  const goals={...initialGoals,mode:'rotation' as const};
  assert.equal(portfolio(plan,30,goals)[0].group,'stock');
  for (const invalid of [0,-1,NaN]) assert.equal(portfolio(plan,30,goals,{[base.key]:invalid})[0].rotation,null);
  const low=portfolio(plan,30,goals,{[base.key]:10})[0];
  assert.equal(low.rotation,0.5);
  assert.equal(low.group,'explore');
  assert.equal(portfolio(plan,30,{...goals,margin:11},{[base.key]:2})[0].group,'improve');
  assert.equal(portfolio(plan,30,{...goals,margin:11},{[base.key]:10})[0].group,'limit');
  const mixed=planFor([order,{...order,meliOrderId:'2',rawPayload:{...order.rawPayload,total_amount:40000},purchaseCost:20000}]);
  assert.equal(portfolio(mixed,30,goals)[0].margin,17000*100/60000);
});

test('una orden sin compra o una orden mixta impide atribuir margen completo',()=>{
  const zero=planFor([{...order,purchaseCost:0}]);
  assert.equal(portfolio(zero,30,initialGoals)[0].margin,null);
  const missing=planFor([order,{...order,meliOrderId:'2',purchaseCost:null}]);
  const row=portfolio(missing,30,initialGoals)[0];
  assert.equal(row.group,'partial');
  assert.equal(row.margin,null);
  const mixed=planFor([{...order,rawPayload:{...order.rawPayload,order_items:[
    {item:{id:'MCO1'},quantity:1,unit_price:4000},{item:{id:'MCO2'},quantity:1,unit_price:16000},
  ]}}]);
  assert.ok(portfolio(mixed,30,initialGoals).every(r=>r.group==='partial'));
});
