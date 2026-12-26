import { compare,type SettlementRow,type SettlementEvent } from './settlements';

export const reasons={
  withholding:'Retención',commission:'Comisión',shipping:'Envío',financing:'Financiación',
  promotion:'Promoción',compensation:'Compensación',other:'Otro ajuste',
};
export const reportFields={
  GROSS_AMOUNT:'Vendido',MP_FEE_AMOUNT:'Comisión',SHIPPING_FEE_AMOUNT:'Envío',
  FINANCING_FEE_AMOUNT:'Financiación',TAXES_AMOUNT:'Retenciones',EFFECTIVE_COUPON_AMOUNT:'Descuento del vendedor',
};
export type Evidence=Partial<Record<keyof typeof reportFields,number>>;
export type Reason=keyof typeof reasons;
export type ExplanationLine={reason:Reason;amount:number};
export type CostBasis={gross:number;fee:number;freight:number};
export type Explanation={lines:ExplanationLine[];basis:CostBasis};
export const stages={open:'Sin explicar',partial:'Explicada en parte',resolved:'Explicada',changed:'Revisar de nuevo',blocked:'Falta un dato'};
export type DifferenceStage=keyof typeof stages;
export const reasonKeys=Object.keys(reasons) as Reason[];
export const evidenceKeys=Object.keys(reportFields) as (keyof Evidence)[];
export const sumReasons=(lines:ExplanationLine[])=>lines.reduce((n,l)=>n+l.amount,0);
export function fitsDifference(delta:number,lines:ExplanationLine[]) {
  const sum=sumReasons(lines);
  return !!delta && Number.isSafeInteger(delta) && !!lines.length &&
    new Set(lines.map(l=>l.reason)).size===lines.length &&
    lines.every(l=>reasonKeys.includes(l.reason) && Number.isSafeInteger(l.amount) && l.amount!==0 && Math.abs(l.amount)<=10000000000000) &&
    Math.sign(sum)===Math.sign(delta) && Math.abs(sum)<=Math.abs(delta);
}

export function sameBasis(row:SettlementRow,basis:CostBasis) {
  return row.gross===basis.gross && row.fee===basis.fee && row.freight===basis.freight;
}

export function latestCredit(row:SettlementRow) {
  return row.history.findLast(e=>e.origin!=='explanation');
}

export function currentEvidence(row:SettlementRow) {
  const event=latestCredit(row);
  return event?.origin==='mercadopago'?event.evidence:undefined;
}

export function difference(row:SettlementRow) {
  const {delta}=compare(row);
  if (!row.credit || delta===0) return null;
  const last=row.history.at(-1);
  const expl=last?.explanation;
  const usable=delta!==null && last?.origin==='explanation' && expl && sameBasis(row,expl.basis) &&
    last.expected===row.expected && last.credit?.amount===row.credit.amount &&
    last.credit.reference===row.credit.reference && last.credit.credited===row.credit.credited &&
    fitsDifference(delta,expl.lines);
  const lines=usable?expl.lines:[];
  const explained=sumReasons(lines);
  const remaining=delta===null?null:delta-explained;
  let stage:DifferenceStage='open';
  if (delta===null) stage='blocked';
  else if (remaining===0) stage='resolved';
  else if (usable) stage='partial';
  else if ((expl && expl.lines.length) || (!expl && row.history.some(e=>e.explanation?.lines.length))) stage='changed';
  return {row,stage,delta,explained,remaining,lines};
}
export type Difference=NonNullable<ReturnType<typeof difference>>;

export function differenceRows(rows:SettlementRow[]) {
  const results=rows.flatMap(row=>{
    const d=difference(row);
    return d?[d]:[];
  });
  return results.sort((a,b)=>Math.abs(b.remaining??0)-Math.abs(a.remaining??0) ||
    Number(a.stage==='resolved')-Number(b.stage==='resolved') || a.row.id.localeCompare(b.row.id));
}
export function differenceTotals(rows:Difference[]) {
  const totals={short:0,extra:0,resolved:0,blocked:0,pending:0,explained:0};
  for (const r of rows) {
    if (r.remaining===null) {totals.blocked++;continue;}
    totals.explained+=Math.abs(r.explained);
    if (r.remaining===0) totals.resolved++;
    else {
      totals.pending++;
      if (r.remaining<0) totals.short-=r.remaining;
      else totals.extra+=r.remaining;
    }
  }
  return totals;
}

export function eventLabel(e:SettlementEvent) {
  if (e.origin==='explanation') return e.explanation?.lines.length?'Explicación':'Reapertura';
  return e.origin==='excel'?'Excel':e.origin==='mercadopago'?'Mercado Pago':'A mano';
}
