import { DAY } from './analytics';
import type { PlanSettings } from './planning';

export type InboundItem = {
  productId:string; name:string; sku:string|null; ordered:number; received:number; unitCost:number|null;
};
export type InboundOrder = {
  id:string; supplier:string; reference:string; expected:string; version:number;
  status:'open'|'received'|'cancelled'; items:InboundItem[];
  events:{action:string;createdAt:string;details:{expected?:string;reason?:string;lines?:{productId:string;quantity:number}[]}}[];
};
export const deliveryDate = (ms:number)=>new Date(ms).toISOString().slice(0,10);
export const pending = (order:InboundOrder,item:InboundItem)=>order.status==='open'?item.ordered-item.received:0;
export function orderTotals(order:InboundOrder) {
  let ordered=0,received=0,outstanding=0,amount=0,missing=0;
  for (const item of order.items) {
    const units=pending(order,item);
    ordered+=item.ordered;
    received+=item.received;
    outstanding+=units;
    if (units && item.unitCost==null) missing++;
    else amount+=units*(item.unitCost??0);
  }
  return {ordered,received,outstanding,amount,missing,cancelled:ordered-received-outstanding};
}

export function deliveryStatus(order:InboundOrder,today:string) {
  if (order.status==='cancelled') return 'Cancelado';
  if (order.status==='received') return 'Ya llegó';
  if (order.expected<today) return 'Atrasado';
  return order.items.some(i=>i.received>0)?'Llegó una parte':'En camino';
}

export type Arrival = {inDays:number;units:number};
export function arrivals(orders:InboundOrder[],today:string) {
  const result=new Map<string,Arrival[]>();
  for (const order of orders) {
    if (order.status!=='open') continue;
    const inDays=(Date.parse(order.expected)-Date.parse(today))/DAY;
    for (const line of order.items) {
      const units=pending(order,line);
      if (!units) continue;
      const list=result.get(line.productId)??[];
      list.push({inDays,units});
      result.set(line.productId,list);
    }
  }
  for (const list of result.values()) list.sort((a,b)=>a.inDays-b.inDays);
  return result;
}

// Arrivals are counted at the start of the expected day. The target covers [today, end).
export function netPurchase(demand:number,stock:number,grossBuy:number,settings:PlanSettings,list:Arrival[]=[]) {
  const horizon=settings.lead+settings.reserve+settings.cycle;
  let inbound=0,delayed=0,later=0,gap=0;
  for (const {inDays,units} of list) {
    if (inDays<0) {delayed+=units;continue;}
    if (inDays>=horizon) {later+=units;continue;}
    gap=Math.max(gap,Math.ceil(demand*inDays/settings.days)-stock-inbound);
    inbound+=units;
  }
  return {grossBuy,inbound,delayed,later,gap,buy:Math.max(0,grossBuy-inbound)};
}
