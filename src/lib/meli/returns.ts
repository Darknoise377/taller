import { z } from 'zod';

const id=z.string().min(1).max(150);
const units=z.number().int().min(0).max(2147483647);
const movement=z.object({id,quantity:units.positive()});
const parts=z.array(movement).min(1).refine(items=>new Set(items.map(i=>i.id)).size===items.length);
const snapshot=z.object({
  products:parts,
  combos:z.array(movement.extend({parts:parts.optional()})).refine(items=>new Set(items.map(i=>i.id)).size===items.length),
});
const line=z.object({id,accepted:units,damaged:units,missing:units}).strict()
  .refine(l=>l.accepted+l.damaged+l.missing>0);
const lines=z.array(line).min(1).max(200).refine(list=>new Set(list.map(l=>l.id)).size===list.length);
export const receiptRequest=z.object({
  action:z.literal('receive'),sellerId:id,orderId:z.string().regex(/^\d{1,24}$/),
  version:units,confirm:z.literal(true),note:z.string().trim().min(4).max(320),lines,
}).strict();

export type ReceiptLine=z.infer<typeof line>;
export type Receipt={sequence:number;actorId:string;createdAt:string;note:string;lines:ReceiptLine[];kits:string[]};
export type ReturnPart=ReceiptLine & {quantity:number;pending:number;name:string;sku:string|null;available:boolean};
export type ReturnCase={
  id:string;shipmentId:string|null;status:string;parts:ReturnPart[];history:Receipt[];
  blocked:string|null;open:boolean;kitCount:number;unrestoredKits:number;
};
export type ReturnBoard={sellerId:string;orders:ReturnCase[];omitted:number};
export class ReturnConflict extends Error {}

export function returnBalance(original:unknown,events:unknown[]) {
  const data=snapshot.safeParse(original);
  if (!data.success) throw new ReturnConflict('No quedó guardado qué unidades salieron en esta venta. Corrige las unidades en Productos.');
  const products=data.data.products.map(p=>({...p,pending:p.quantity,accepted:0,damaged:0,missing:0}));
  const index=new Map(products.map(p=>[p.id,p]));
  for (const event of events) {
    const parsed=lines.safeParse(event);
    if (!parsed.success) throw new ReturnConflict('Revisa las cantidades que escribiste.');
    for (const l of parsed.data) {
      const p=index.get(l.id);
      const total=l.accepted+l.damaged+l.missing;
      if (!p || total>p.pending) throw new ReturnConflict('No puede volver más de lo que falta por recibir. Actualiza y revisa las cantidades.');
      p.pending-=total;
      p.accepted+=l.accepted;
      p.damaged+=l.damaged;
      p.missing+=l.missing;
    }
  }
  const pending=products.reduce((sum,p)=>sum+p.pending,0);
  const complete=products.every(p=>p.accepted===p.quantity);
  return {products,combos:data.data.combos,pending,complete};
}

// A kit has its own sales counter. Only restore it after all its original parts
// are back in sellable condition and the recipe still matches the one sold.
export function matchingKits(balance:ReturnType<typeof returnBalance>,current:{
  id:string;soldCount:number;items:{productId:string;quantity:number}[];
}[]) {
  if (!balance.complete) return [];
  const remaining=new Map(balance.products.map(p=>[p.id,p.accepted]));
  const matched=[];
  for (const combo of balance.combos) {
    const kit=current.find(k=>k.id===combo.id);
    if (!combo.parts || !kit || kit.soldCount<combo.quantity) continue;
    const quantities=new Map<string,number>();
    for (const item of kit.items) {
      quantities.set(item.productId,(quantities.get(item.productId)??0)+item.quantity);
    }
    if (kit.items.some(i=>!Number.isSafeInteger(i.quantity) || i.quantity<1) ||
        quantities.size!==combo.parts.length || !combo.parts.every(p=>quantities.get(p.id)===p.quantity)) continue;
    for (const p of combo.parts) {
      const left=(remaining.get(p.id)??0)-p.quantity*combo.quantity;
      if (left<0) throw new ReturnConflict('El combo trae más unidades de las que salieron. Corrige las unidades en Combos.');
      remaining.set(p.id,left);
    }
    matched.push({id:kit.id,quantity:combo.quantity});
  }
  return matched;
}
