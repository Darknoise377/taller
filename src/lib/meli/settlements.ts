import type { Evidence,Explanation } from './differences';
import type { MeliOrderRow } from '@/app/admin/meli/types';
import { orderAmounts } from './orderAmounts';
import { saleTime, saleWindow } from './analytics';
import { bogotaDay } from './dispatch';

// All monetary fields in the API and comparison logic are integer hundredths of COP.
export type Credit={reference:string;amount:number;credited:string};
export type SettlementChange={id:string;version:number;expected:number|null;credit:Credit|null};
export type SettlementEvent={actor:string;at:string;note:string;expected:number|null;credit:Credit|null;origin:'manual'|'excel'|'mercadopago'|'explanation';explanation?:Explanation;evidence?:Evidence};
export type SettlementRow=SettlementChange & {
  title:string;time:number|null;reason:string|null;history:SettlementEvent[];
  gross:number|null;fee:number|null;freight:number|null;
};
export type SettlementBoard={sellerId:string;orders:SettlementRow[];omitted:number;now:number};
export const batchLimit=100;

const formatter=new Intl.NumberFormat('es-CO',{
  style:'currency',currency:'COP',minimumFractionDigits:0,maximumFractionDigits:2,
});
export const currency=(n:number|null)=>n==null?'Sin confirmar':formatter.format(n/100);

export function hundredths(value:unknown) {
  if (typeof value!=='number' || !Number.isFinite(value) || Math.abs(value)>100000000000) return null;
  const rounded=Math.round(value*100);
  return Math.abs(value*100-rounded)<Math.max(0.000001,Math.abs(value*100)*Number.EPSILON*2)?rounded:null;
}

export function saleBasis(order:MeliOrderRow) {
  const amounts=orderAmounts(order,null);
  const time=saleTime(order);
  const gross=hundredths(amounts.gross),fee=hundredths(amounts.commission),freight=hundredths(amounts.shipping);
  const reason=!amounts.paid?'Venta cancelada, reembolsada o sin pago confirmado':
    gross==null?'No se sabe en cuánto se vendió':fee==null?'Falta la comisión que cobró Mercado Libre':
    amounts.pack?'El envío va con otra venta y falta repartirlo':freight==null?'Falta lo que costó el envío':null;
  return {reason,gross,fee,freight,time:Number.isFinite(time)?time:null,
    expected:reason===null && gross!==null && fee!==null && freight!==null?gross-fee-freight:null};
}

export const validRef=(ref:string)=>/^[A-Z0-9][A-Z0-9_./-]{1,79}$/.test(ref);
export function validDate(value:string,time:number|null,now:number) {
  const date=Date.parse(value+'T00:00:00Z');
  return /^20\d\d-\d\d-\d\d$/.test(value) && Number.isFinite(date) &&
    new Date(date).toISOString().slice(0,10)===value && value<=bogotaDay(now) && (time===null || value>=bogotaDay(time));
}

export function compare(row:SettlementRow) {
  if (row.expected==null) return {state:row.credit?'review':'unknown',delta:null} as const;
  if (row.credit==null) return {state:'pending',delta:null} as const;
  const delta=row.credit.amount-row.expected;
  return {state:delta<0?'short':delta>0?'extra':'matched',delta} as const;
}
export const states={
  pending:'Sin anotar',matched:'Completo',short:'Te pagaron menos',extra:'Te pagaron de más',unknown:'Falta un dato',review:'Por revisar',
};
export function periodRows(rows:SettlementRow[],days:number,now:number) {
  if (!days) return rows;
  const start=saleWindow(days,now).start;
  return rows.filter(r=>r.time!==null && r.time>=start && r.time<=now);
}
export function settlementTotals(rows:SettlementRow[]) {
  const totals={expected:0,credited:0,short:0,extra:0,matched:0,compared:0,pending:0,unverified:0,pendingAmount:0};
  for (const row of rows) {
    const {delta}=compare(row);
    if (row.expected===null) totals.unverified++;
    else if (delta===null || !row.credit) {totals.pending++;totals.pendingAmount+=row.expected;}
    else {
      totals.compared++;
      totals.expected+=row.expected;
      totals.credited+=row.credit.amount;
      if (delta<0) totals.short-=delta;
      else if (delta>0) totals.extra+=delta;
      else totals.matched++;
    }
  }
  return totals;
}
