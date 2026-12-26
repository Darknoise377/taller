import type { Evidence } from './differences';
import { bogotaDay } from './dispatch';
import { validDate, type SettlementRow, type SettlementChange } from './settlements';

export type ReleaseReport={id:string;start:string;end:string;created:string};
export type ReleaseList={reports:ReleaseReport[];offset:number;more:boolean;configured:boolean};
export type Movement={
  source:string;order:string;description:string;evidence?:Evidence;timestamp:number|null;credit:number|null;debit:number|null;
};
export type PaymentLink={source:string;id:string;eligible:boolean};
export type ReleaseResult={
  source:string;id:string|null;state:'match'|'difference'|'existing'|'review';reason:string;
  amount:number|null;expected:number|null;day:string|null;change:SettlementChange|null;
};
export type ReleasePreview={rows:ReleaseResult[];unlinked:number;ignored:number};
export type ReleaseData={movements:Movement[];ignored:number};
export const reportPage=30;
export class ReleaseError extends Error {}

export function matchReleases(data:ReleaseData,links:PaymentLink[],orders:SettlementRow[],now:number):ReleasePreview {
  const byOrder=new Map(orders.map(row=>[row.id,row]));
  const groups=new Map<string,Movement[]>();
  const owners=new Map<string,PaymentLink[]>();
  const affected=new Set<string>();
  const seenOrders=new Set<string>();
  const refs=new Set(orders.flatMap(o=>o.credit?[o.credit.reference]:[]));
  for (const link of links) {
    const list=owners.get(link.source)??[];
    list.push(link);
    owners.set(link.source,list);
  }
  for (const m of data.movements) {
    const list=groups.get(m.source)??[];
    list.push(m);
    groups.set(m.source,list);
    if (m.order) {
      if (seenOrders.has(m.order) || m.description!=='payment') affected.add(m.order);
      seenOrders.add(m.order);
    }
  }
  let unlinked=0;
  const rows:ReleaseResult[]=[];
  for (const [source,moves] of groups) {
    const matches=owners.get(source);
    if (!matches?.length) {unlinked+=moves.length;continue;}
    const id=matches.length===1?matches[0].id:null;
    const row=id?byOrder.get(id):null;
    const m=moves[0];
    const day=m.timestamp===null || moves.length!==1?null:bogotaDay(m.timestamp);
    const amount=moves.length===1 && m.description==='payment'?m.credit:null;
    const result:ReleaseResult={source,id,day,amount,expected:row?.expected??null,state:'review',reason:'',change:null};
    rows.push(result);
    const reference='MP-'+source;
    if (!id) result.reason='El pago es de varias ventas';
    else if (!matches[0].eligible) result.reason='La venta tiene varios pagos, un reembolso o aún no se paga';
    else if (moves.length!==1 || m.description!=='payment' || affected.has(id))
      result.reason='Hay ajustes, devoluciones o varios movimientos';
    else if (m.order && m.order!==id) result.reason='El reporte dice que es de otra venta';
    else if (!row || row.expected===null) result.reason='Falta saber cuánto debías recibir';
    else if (amount===null || amount<=0 || m.debit!==0) result.reason='El valor no es claro o trae un descuento';
    else if (m.timestamp===null || m.timestamp>now || !day || !validDate(day,row.time,now))
      result.reason='La fecha del pago no cuadra con la de la venta';
    else if (row.credit) {
      if (row.credit.amount===amount && row.credit.credited===day && row.credit.reference===reference) {
        result.state='existing';
        result.reason='Ya está anotado';
      } else result.reason='Ya hay otro pago anotado. Mira su historial.';
    } else if (refs.has(reference)) result.reason='El comprobante ya está en otra venta';
    else if (row.version>0) result.reason='Antes se quitó un pago de esta venta. Mira el historial.';
    else {
      result.state=amount===row.expected?'match':'difference';
      result.reason=result.state==='match'?'Es lo que debías recibir':'No es lo que debías recibir';
      result.change={id,version:row.version,expected:row.expected,credit:{reference,amount,credited:day}};
    }
  }
  return {rows,unlinked,ignored:data.ignored};
}
