import test from 'node:test';
import assert from 'node:assert/strict';
import { quoteAtPrice } from '../src/lib/meli/officialPrice';
import type { ListingRow, MeliOrderRow } from '../src/app/admin/meli/types';
import {
  estimateDiscountShipping, analyze, byPublication, comparison, DAY, discountPrice, inPeriod,
  measures, paidSales, saleWindow, simulate, visitsByListing,
} from '../src/lib/meli/analytics';

const now = Date.parse('2026-02-03T04:45:00Z'); // Bogotá, 2 de febrero a las 23:45.
const product: ListingRow = {
  productId:'a', productName:'Filtro', basePrice:10000, meliPrice:14000, meliItemId:'MCO1',
  meliExport:true, stock:3, syncState:'synced', resyncReasons:[], meliVisitsTotal:50, meliVisitsCheckedAt:new Date(now).toISOString(),
};
function order(id: string, time = now, gross = 10000, cost = 6000): MeliOrderRow {
  return { meliOrderId:id, status:'paid', createdAt:new Date(now), purchaseCost:cost, operatingCost:500,
    realShippingCost:1000, realCommission:500, basePrice:5000, rawPayload: {
      total_amount:gross, date_created:new Date(time).toISOString(), order_items:[{quantity:1,item:{id:'MCO1',title:'Filtro'}}],
    } };
}

test('corte de Bogotá y comparación hasta la misma hora sin cruzar fechas', () => {
  const w = saleWindow(7,now);
  assert.equal(new Date(w.start).toISOString(),'2026-01-27T05:00:00.000Z');
  assert.equal(w.end - w.start, w.previousEnd - w.previousStart);
  const orders = [w.start-1,w.start,w.end,w.end+1,w.previousStart,w.previousEnd,w.previousEnd+1]
    .map((t,i)=>order(String(i),t));
  const view = analyze(paidSales(orders,null),7,now);
  assert.deepEqual(view.current.map(s=>s.order.meliOrderId), ['1','2']);
  assert.equal(view.prior.paid,2);
  assert.equal(view.buckets.length,7);
  assert.deepEqual(orders.filter(o=>inPeriod(o,7,now)).map(o=>o.meliOrderId),['1','2']);
});

test('no se usa el día de importación para rellenar una fecha de venta ausente', () => {
  const unplaced = order('1');
  delete unplaced.rawPayload!.date_created;
  const sales = paidSales([unplaced],null);
  assert.equal(analyze(sales,30,now).total.paid,0);
  assert.equal(analyze(sales,0,now).undated,1);
  assert.equal(analyze(sales,0,now).total.paid,1);
  assert.equal(inPeriod(unplaced,0,now),true);
});

test('margen ponderado solo sobre ventas conciliadas, sin devoluciones ni costos ficticios', () => {
  const input = [order('1'), order('2',now,30000,25000), {...order('3'),purchaseCost:null},
    {...order('4'),status:'partially_refunded'}, {...order('5'),status:'cancelled'}];
  const current = measures(paidSales(input,null));
  assert.equal(current.paid,3);
  assert.equal(current.ticket,50000/3);
  assert.equal(current.covered,2);
  assert.equal(current.grossCovered,40000);
  assert.equal(current.contribution,5000);
  assert.equal(current.margin,12.5);
  assert.equal(comparison(current,current,'contribution'),null);
  assert.equal(comparison(current,measures([]),'gross'),null);
});

test('pérdidas y bases cero no producen porcentajes de crecimiento engañosos', () => {
  const profit = measures(paidSales([order('1')],null));
  const loss = measures(paidSales([order('2',now,10000,9000)],null));
  const even = measures(paidSales([order('3',now,10000,8000)],null));
  assert.equal(loss.losses,1);
  assert.deepEqual(comparison(profit,loss,'contribution'),{value:3000,unit:'COP'});
  assert.deepEqual(comparison(profit,even,'contribution'),{value:2000,unit:'COP'});
  assert.deepEqual(comparison(profit,loss,'margin'),{value:30,unit:'pp'});
  assert.equal(measures([]).margin,null);
});

test('la gráfica y el resumen conservan los mismos totales en todos los períodos', () => {
  const sales = paidSales(Array.from({length:185},(_,i)=>order(String(i),now-i*DAY)),null);
  for (const days of [0,7,30,90]) {
    const view = analyze(sales,days,now);
    assert.equal(view.buckets.reduce((n,b)=>n+b.current.gross,0),view.total.gross);
    assert.equal(view.buckets.reduce((n,b)=>n+b.prior.gross,0),view.prior.gross);
  }
});

test('órdenes mixtas y artículos repetidos conservan ingresos, unidades y conversiones', () => {
  const mixed = order('1',now-DAY);
  mixed.rawPayload!.order_items!.push({quantity:2,item:{id:'MCO2'}});
  const repeated = order('2',now-2*DAY);
  repeated.rawPayload!.order_items!.push({quantity:3,item:{id:'MCO1'}});
  const sales = paidSales([mixed,repeated],null);
  const groups = byPublication(sales,[product]);
  assert.equal(groups.length,2);
  assert.equal(groups.find(g=>g.id==='mixed')?.units,3);
  assert.equal(groups.find(g=>g.id==='MCO1')?.units,4);
  assert.equal(groups.reduce((n,g)=>n+g.gross,0),20000);
  const [traffic] = visitsByListing([product],sales,now);
  assert.equal(traffic.count,2);
  assert.equal(traffic.rate,4);
});

test('conversión limitada al intervalo de visitas con cero explícito y lecturas antiguas', () => {
  const end = Date.parse('2026-02-03T00:00:00Z');
  const sales = paidSales([end-30*DAY-1,end-30*DAY,end-1,end].map((t,i)=>order(String(i),t)),null);
  assert.equal(visitsByListing([product],sales,now)[0].count,2);
  assert.equal(visitsByListing([{...product,meliVisitsTotal:0}],sales,now)[0].rate,null);
  assert.equal(visitsByListing([product],sales,now+3*DAY)[0].stale,true);
  assert.equal(visitsByListing([{...product,meliVisitsTotal:null}],sales,now).length,0);
});

test('el precio mínimo cubre el margen con los cargos informados y el descuento redondea a pesos', () => {
  const quote = {meliPrice:12100,fee:1936,shipping:8200,operating:0,freightSource:'cotizado'};
  const result = simulate(quote,1200,10);
  assert.equal(result.contribution,764);
  assert.equal(result.minimum,12596);
  assert.ok(simulate({...quote,meliPrice:result.minimum!},1200,10).margin! >= 10);
  assert.ok(simulate({...quote,meliPrice:result.minimum!-1},1200,10).margin! < 10);
  assert.equal(simulate(quote,null,10).contribution,null);
  assert.equal(simulate(quote,0,10).minimum,null);
  assert.equal(discountPrice(12101,12.5),10588);
  assert.equal(discountPrice(64000,10),57600);
  assert.throws(()=>discountPrice(12100,100));
});

test('el descuento recotiza envío y tarifa según el precio final y respeta el envío gratuito obligatorio', async () => {
  const config = { fixedCostMode:'shipping', fixedCostCOP:8200, defaultListingType:'gold_special',
    freeShippingThresholdCOP:60000, extraMarginPercent:0 };
  const charge = async (price:number, free:boolean) => ({
    fee: price * 0.16 + (price < 60000 ? 900 : 0), fixed:0, rate:16, shipping:free ? 10800 : 8200, freightSource:'estimado',
  });
  const price = discountPrice(64000,10);
  const quote = await quoteAtPrice(35000,'gold_special',config,price,charge);
  assert.equal(estimateDiscountShipping(64000,price,8200,10800,60000),10800);
  assert.equal(quote.meliPrice,57600);
  assert.equal(quote.fee,10116);
  assert.equal(quote.shipping,8200);
  assert.equal(quote.net,39284);
  assert.equal((await quoteAtPrice(35000,'gold_special',config,price,charge,true)).shipping,10800);
  assert.equal((await quoteAtPrice(35000,'gold_special',config,60000,charge)).shipping,10800);
  await assert.rejects(quoteAtPrice(35000,'gold_special',config,0,charge));
  await assert.rejects(quoteAtPrice(35000,'gold_special',config,price,async (p,f)=>({...await charge(p,f),shipping:-1})));
});
