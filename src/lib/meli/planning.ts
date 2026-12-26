import { arrivals, deliveryDate, netPurchase, type InboundOrder } from './inbound';
import type { ListingRow } from '@/app/admin/meli/types';
import { DAY, visitsByListing, type Sale } from './analytics';
import { dayName } from '@/lib/panel/period';

const units = (count:number)=>count.toLocaleString('es-CO')+(count===1?' unidad':' unidades');
const sold = (count:number)=>(count===1?'Se vendió ':'Se vendieron ')+units(count);
export type Component = { id: string; quantity: number };
export type Part = { meliExport?:boolean; id: string; name: string; sku: string | null; stock: number; cost: number | null };
export type Offer = {
  itemId: string; name: string; stock: number; price: number; cost: number | null; status: string;
  combo: boolean; components: Component[]; guard: string | null;
};
export type PlanSettings = { days:number; lead:number; reserve:number; cycle:number };
export const defaults: PlanSettings = { days:30, lead:7, reserve:3, cycle:14 };

export function planWindow(now:number, days:number) {
  const offset = 5 * 3600000;
  const end = Math.floor((now-offset)/DAY)*DAY+offset;
  return {start:end-days*DAY, end, previous:end-2*days*DAY};
}

export function replenishment(units:number, stock:number, settings:PlanSettings) {
  const {days,lead,reserve,cycle} = settings;
  const daily = units/days;
  const target = Math.ceil(units*(lead+reserve+cycle)/days);
  // For what sells little both round to the same units, and with those there is nothing to buy yet.
  const trigger = Math.max(0,Math.min(Math.ceil(units*(lead+reserve)/days),target-1));
  const buy = units>0 && stock<=trigger ? Math.max(0,target-stock) : 0;
  return {daily, trigger,target,buy,coverage:units ? stock*days/units : null};
}

// All ties enter the same class based on cumulative turnover before their group.
export function abc<T extends {gross:number}>(rows:T[]) {
  const sorted = [...rows].sort((a,b)=>b.gross-a.gross);
  const sum = sorted.reduce((n,r)=>n+r.gross,0);
  let cumulative = 0, beforeGroup = 0;
  return sorted.map((row,i)=>{
    if (!i || row.gross !== sorted[i-1].gross) beforeGroup = cumulative;
    cumulative += row.gross;
    const grade = row.gross <= 0 ? '—' : beforeGroup < sum*.8 ? 'A' : beforeGroup < sum*.95 ? 'B' : 'C';
    return {...row,grade,share:sum ? 100*row.gross/sum : 0,cumulative:sum ? cumulative*100/sum : 0};
  });
}

function originalMovements(raw:unknown): Component[] | null {
  const rows = (raw as {products?:unknown})?.products;
  if (!Array.isArray(rows) || !rows.length || !rows.every(r=>typeof r?.id==='string' &&
      Number.isSafeInteger(r.quantity) && r.quantity>0)) return null;
  return rows;
}
type ItemSales = {itemId:string;name:string;gross:number;units:number;orders:number;prior:number;confirmed:number;
  contribution:number;covered:number;unassigned:number};
export type Signal = {kind:'Reposición'|'Rentabilidad'|'Demanda'|'Conversión'|'Datos';
  priority:number; title:string; reason:string; action:string; itemId?:string; order?:string; purchaseId?:string};
/** How the owner reads the kind of a notice and the group of a listing, on the screen and in the Excel file. */
export const signalNames:Record<Signal['kind'],string> = {Reposición:'Unidades',Rentabilidad:'Ganancia',Demanda:'Ventas',Conversión:'Visitas sin ventas',Datos:'Datos por revisar'};
export const gradeNames:Record<string,string> = {A:'De los más vendidos',B:'De los del medio',C:'De los menos vendidos','—':'Sin ventas en estos días'};

export function buildPlan(sales:Sale[], offers:Offer[], parts:Part[], listings:ListingRow[], settings:PlanSettings, now:number, inboundOrders:InboundOrder[]=[]) {
  const window = planWindow(now,settings.days);
  const byId = new Map(offers.map(o=>[o.itemId,o]));
  const partIds = new Set(parts.map(p=>p.id));
  const demand = new Map<string,{units:number;estimated:number}>();
  const items = new Map<string,ItemSales>();
  const signals:Signal[] = [];
  let missingMovements = 0, excludedGross = 0, unknownGross = 0, orderCount = 0, inferred = 0;
  function getItem(id:string, name?:string) {
    if (!items.has(id)) items.set(id,{itemId:id,name:byId.get(id)?.name || name || id,gross:0,units:0,orders:0,prior:0,
      confirmed:0,contribution:0,covered:0,unassigned:0});
    return items.get(id)!;
  }
  for (const offer of offers) getItem(offer.itemId);
  for (const s of sales) {
    if (!Number.isFinite(s.time) || s.time<window.previous || s.time>=window.end) continue;
    const current = s.time>=window.start;
    const lines = s.order.rawPayload?.order_items ?? [];
    const complete = !!lines.length && lines.every(l=>!!l.item?.id && Number.isSafeInteger(l.quantity) && l.quantity!>0);
    const grouped = new Map<string,{units:number;amount:number}>();
    if (complete) for (const line of lines) {
      const id = line.item!.id!;
      getItem(id,line.item?.title);
      const g = grouped.get(id) ?? {units:0,amount:0};
      g.units += line.quantity!;
      g.amount += Number.isFinite(line.unit_price) && line.unit_price!>=0 ? line.unit_price!*line.quantity! : NaN;
      grouped.set(id,g);
    }
    if (!current) {
      for (const [id,g] of grouped) getItem(id).prior += g.units;
      continue;
    }
    orderCount++;
    const only = grouped.size===1;
    const balanced = complete && s.gross!=null && (only ||
      Math.abs([...grouped.values()].reduce((n,g)=>n+g.amount,0)-s.gross)<.001);
    if (s.gross==null) unknownGross++;
    else if (!balanced) excludedGross += s.gross;
    for (const [id,g] of grouped) {
      const item = getItem(id);
      item.orders++;
      item.units += g.units;
      if (balanced) item.gross += only ? s.gross! : g.amount;
      else item.unassigned++;
      if (only && s.contribution!=null && s.gross!=null) {
        item.contribution += s.contribution;
        item.covered += s.gross;
        item.confirmed++;
      }
    }
    if (s.contribution!=null && s.contribution<0) signals.push({
      kind:'Rentabilidad',priority:1,title:'Venta con pérdida',
      reason:'La venta '+s.order.meliOrderId+' te dejó $ '+Math.abs(s.contribution).toLocaleString('es-CO')+' de pérdida.',
      action:'Revisa el precio, lo que te cuesta y lo que cobró Mercado Libre.',order:s.order.meliOrderId,
      itemId:only ? [...grouped.keys()][0] : undefined,
    });
    // A snapshot already contains loose items AND all components of each kit.
    const original = originalMovements(s.order.stockSnapshot);
    const fallback = !original && complete && [...grouped.keys()].every(id=>byId.get(id)?.components.length);
    const moves = original ?? (fallback ? [...grouped].flatMap(([id,g])=>byId.get(id)!.components
      .map(c=>({id:c.id,quantity:c.quantity*g.units}))) : []);
    if (!moves.length || moves.some(m=>!partIds.has(m.id) || !Number.isSafeInteger(m.quantity) || m.quantity<=0)) {
      missingMovements++;
      continue;
    }
    if (!original) inferred++;
    for (const m of moves) {
      const d = demand.get(m.id) ?? {units:0,estimated:0};
      d.units += m.quantity;
      if (!original) d.estimated += m.quantity;
      demand.set(m.id,d);
    }
  }

  const today=deliveryDate(window.end);
  const incoming=arrivals(inboundOrders,today);
  for (const order of inboundOrders) {
    if (order.status==='open' && order.expected<today) signals.push({kind:'Reposición',priority:1,
      title:order.supplier+', pedido '+order.reference,purchaseId:order.id,
      reason:'Debía llegar el '+dayName(Date.parse(order.expected+'T12:00:00Z'))+' y no se descuenta de lo que debes comprar.',
      action:'Pregúntale al proveedor cuándo llega antes de volver a pedir.'});
  }
  const stock = parts.flatMap(p=>{
    const d = demand.get(p.id);
    if (!d) return [];
    const gross = replenishment(d.units,p.stock,settings);
    const r = {...gross,...netPurchase(d.units,p.stock,gross.buy,settings,incoming.get(p.id))};
    if (r.gap) signals.push({kind:'Reposición',priority:1,title:p.name,
      reason:'Te pueden faltar '+units(r.gap)+' antes de que llegue el pedido.',
      action:'Mira si el proveedor puede entregar antes.'});
    const amount = !r.buy ? 0 : p.cost!=null && p.cost>0 ? p.cost*r.buy : null;
    if (r.buy) signals.push({kind:'Reposición',priority:p.stock===0 ? 1 : 2,title:p.name,
      reason:p.stock===0 ? 'Está agotado. '+sold(d.units)+'.' :
        (p.stock===1?'Te queda 1 unidad':'Te quedan '+units(p.stock))+' y conviene comprar cuando '+(r.trigger===1?'quede ':'queden ')+r.trigger+'.',
      action:r.delayed || r.later?'Mira los pedidos atrasados antes de pedir '+units(r.buy)+'.':'Compra '+units(r.buy)+'.'});
    if (amount==null) signals.push({kind:'Datos',priority:2,title:p.name,reason:'No tiene costo de compra guardado.',
      action:'Escríbelo en la ficha del repuesto para saber cuánto te cuesta comprar '+units(r.buy)+'.'});
    return [{...p,...d,...r,amount}];
  }).sort((a,b)=>Number(!!b.buy)-Number(!!a.buy) || a.coverage!-b.coverage! || b.units-a.units);
  const ranking = abc([...items.values()].filter(i=>i.units || i.prior || byId.has(i.itemId)));
  for (const r of ranking) {
    const offer = byId.get(r.itemId);
    if (r.prior>=5 && r.units<=r.prior*.5 || r.prior>=3 && r.units>=r.prior*2 && r.units-r.prior>=5)
      signals.push({kind:'Demanda',priority:2,title:r.name,itemId:r.itemId,
        reason:(r.units?sold(r.units):'No se vendió ninguna')+' y en los '+settings.days+' días anteriores '+units(r.prior)+'.',
        action:r.units<r.prior ? 'Revisa el precio y si estuvo en pausa o agotado.' : 'Mira si necesitas comprar más.'});
    if (offer?.status==='ACTIVE' && offer.stock===0)
      signals.push({kind:'Datos',priority:1,title:r.name,itemId:r.itemId,reason:'Está publicado y en la tienda ya no quedan unidades.',action:'Envía las unidades desde Publicaciones para no vender lo que no tienes.'});
  }
  for (const r of visitsByListing(listings,sales,now)) {
    if (!r.stale && r.visits>=30 && !r.count && r.product.localStatus==='ACTIVE' && r.product.stock>0)
      signals.push({kind:'Conversión',priority:3,title:r.product.productName,itemId:r.product.meliItemId,
        reason:'Tuvo '+r.visits.toLocaleString('es-CO')+' visitas en 30 días y ninguna venta.',
        action:'Revisa la ficha, las motos compatibles, las fotos y el precio.'});
  }
  if (missingMovements) signals.push({kind:'Datos',priority:1,title:'Ventas sin repuesto claro',
    reason:missingMovements===1?'Una venta no dice qué repuestos salieron.':missingMovements+' ventas no dicen qué repuestos salieron.',
    action:'Une esas publicaciones con su repuesto y cuenta las unidades que quedan.'});
  signals.sort((a,b)=>a.priority-b.priority);
  return {window,ranking,stock,signals,inboundOrders,orderCount,excludedGross,unknownGross,missingMovements,inferred,
    undated:sales.filter(s=>!Number.isFinite(s.time)).length,
    gross:ranking.reduce((s,r)=>s+r.gross,0),amount:stock.reduce((s,p)=>s+(p.amount??0),0),
    missingCost:stock.filter(p=>p.amount==null).length,units:stock.reduce((s,p)=>s+p.buy,0)};
}
export type Plan = ReturnType<typeof buildPlan>;
