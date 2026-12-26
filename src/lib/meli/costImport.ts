import type { Sale } from './analytics';
import type { Offer, Part, Plan } from './planning';

export const batchLimit = 500;
export type CostLine = {
  kind:'product'|'order'; id:string; ref:string; name:string;
  cost:number|null; preparation:number|null;
};
export type CostChange = CostLine & {next:number; nextPreparation:number|null};
export type CostPreview = {changes:CostChange[]; errors:string[]; unchanged:number};
export const keyFor = (row:Pick<CostLine,'kind'|'id'>)=>row.kind+':'+row.id;

export function orderLine(order:Sale['order']):CostLine {
  const lines = order.rawPayload?.order_items ?? [];
  const date = Date.parse(order.rawPayload?.date_created ?? order.rawPayload?.date_closed ?? '');
  return {kind:'order',id:order.meliOrderId,
    ref:Number.isFinite(date)?new Date(date-5*3600000).toISOString().slice(0,10):'Sin fecha',
    name:lines.map(i=>(i.quantity??'?')+' × '+(i.item?.title || i.item?.id || 'Sin título')).join(', ').slice(0,800),
    cost:order.purchaseCost??null,preparation:order.operatingCost??null};
}

export function costLines(parts:Part[], offers:Offer[], sales:Sale[], window:Plan['window']) {
  const linked = new Set(offers.flatMap(o=>o.components.map(c=>c.id)));
  const products:CostLine[] = parts.filter(p=>p.meliExport || linked.has(p.id)).map(p=>({
    kind:'product',id:p.id,ref:p.sku??'',name:p.name,cost:p.cost,preparation:null,
  }));
  products.sort((a,b)=>Number(!!a.cost)-Number(!!b.cost) || a.name.localeCompare(b.name,'es'));
  const orders = sales.filter(s=>s.time>=window.start && s.time<window.end)
    .sort((a,b)=>b.time-a.time).map(s=>orderLine(s.order));
  return [...products,...orders];
}

export const sheets = {
  product:{title:'Repuestos',headers:['Código interno','Referencia','Repuesto','Costo guardado','Costo nuevo']},
  order:{title:'Ventas',headers:['Venta','Fecha','Qué se vendió','Costo de compra guardado','Costo de compra nuevo','Preparación guardada','Preparación nueva']},
};

const empty = (v:unknown)=>v==null || v==='';
function pesos(value:unknown) {
  if (empty(value)) return null;
  // Text with punctuation is ambiguous across Excel regional formats.
  if (typeof value==='string' && /^\d+$/.test(value.trim())) value=Number(value);
  return typeof value==='number' && Number.isSafeInteger(value) && value>=0 && value<=100000000000 ? value : NaN;
}

export function previewCosts(lines:CostLine[], input:{kind:CostLine['kind'];line:number;cells:unknown[]}[]):CostPreview {
  const current = new Map(lines.map(r=>[keyFor(r),r]));
  const seen = new Set<string>();
  const result:CostPreview = {changes:[],errors:[],unchanged:0};
  for (const {kind,line,cells} of input) {
    const [id,ref,name,cost,buy,prep,operating] = cells;
    const error = (message:string)=>result.errors.push(sheets[kind].title+', fila '+line+': '+message);
    if (cells.every(empty)) continue;
    if (cells.some(v=>!empty(v) && typeof v!=='string' && typeof v!=='number') ||
        cells.slice(sheets[kind].headers.length).some(v=>!empty(v))) {
      error('Escribe solo números y no agregues columnas.');continue;
    }
    if (typeof id!=='string' || !id) {error('Falta el código de la primera columna. Déjalo como venía.');continue;}
    const key = keyFor({kind,id});
    if (seen.has(key)) {error('Está dos veces.');continue;}
    seen.add(key);
    if (empty(buy) && empty(operating)) {result.unchanged++;continue;}
    const old = current.get(key);
    if (!old || (ref??'')!==old.ref || (name??'')!==old.name ||
        (empty(cost)?null:cost)!==old.cost || (empty(prep)?null:prep)!==old.preparation) {
      error('Cambió desde que descargaste el Excel. Descárgalo de nuevo.');continue;
    }
    const next = empty(buy)?old.cost:pesos(buy);
    const nextPreparation = empty(operating)?old.preparation:pesos(operating);
    if (next==null || next<=0 || pesos(next)!==next ||
        kind==='order' && (nextPreparation==null || pesos(nextPreparation)!==nextPreparation)) {
      error(kind==='order'?'Escribe el costo y la preparación en pesos, sin puntos ni centavos. La preparación puede ser 0.':'Escribe el costo en pesos, sin puntos ni centavos.');continue;
    }
    if (next===old.cost && nextPreparation===old.preparation) {result.unchanged++;continue;}
    result.changes.push({...old,next,nextPreparation});
  }
  if (result.changes.length>batchLimit) result.errors.push('Caben hasta '+batchLimit+' cambios por archivo.');
  return result;
}
