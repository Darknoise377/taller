import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import type { MeliOrderRow } from '@/app/admin/meli/types';
import { allocateShipping } from './shippingAllocation';
import { packOrders } from './packOrders';
import { batchLimit,hundredths,saleBasis,validDate,validRef,type SettlementBoard,type SettlementEvent,type SettlementRow } from './settlements';

import { difference,fitsDifference,sameBasis,reasonKeys,type Reason } from './differences';
import { releaseData,releaseList } from './releaseReports';
import { matchReleases,type PaymentLink,type ReleaseData } from './releases';

export class SettlementConflict extends Error {}
const stale='Cambió la orden o su cobro. Actualiza la conciliación antes de continuar.';
const change=z.object({
  id:z.string().regex(/^\d{1,24}$/),version:z.number().int().nonnegative(),
  expected:z.number().int().safe().nullable(),
  credit:z.object({
    reference:z.string().trim().toUpperCase().refine(validRef),
    amount:z.number().int().min(-10000000000000).max(10000000000000),
    credited:z.string().max(10),
  }).strict().nullable(),
}).strict();
const reportId=z.string().regex(/^\d{1,24}$/);
const offset=z.number().int().min(0).max(10000);
const sourceRequest=z.object({
  action:z.literal('releases'),sellerId:reportId,offset,reportId:reportId.optional(),
}).strict();
const request=z.object({
  action:z.literal('save'),sellerId:z.string().regex(/^\d+$/),origin:z.enum(['manual','excel','mercadopago']),
  reportId:reportId.optional(),offset:offset.optional(),
  note:z.string().trim().min(4).max(240),confirm:z.literal(true),
  changes:z.array(change).min(1).max(batchLimit),
}).strict().refine(v=>v.origin==='mercadopago' ? v.reportId!==undefined && v.offset!==undefined :
  v.reportId===undefined && v.offset===undefined && (v.origin==='excel' || v.changes.length===1));
type Db=Prisma.TransactionClient;

async function seller(db:Db) {
  const token=await db.meliToken.findUnique({where:{id:1},select:{meliUserId:true,siteId:true}});
  if (token?.siteId!=='MCO') throw new SettlementConflict('Conecta una cuenta de Mercado Libre Colombia.');
  return token.meliUserId;
}

async function sales(db:Db,sellerId:string,ids?:string[]) {
  const selected=ids?await db.meliOrder.findMany({where:{meliOrderId:{in:ids}},select:{shipmentId:true}}):[];
  const shipments=selected.flatMap(r=>r.shipmentId?[r.shipmentId]:[]);
  const rows=await db.meliOrder.findMany({
    where:ids?{OR:[{meliOrderId:{in:ids}},{shipmentId:{in:shipments}}]}:
      {OR:[{status:'paid'},{settlement:{is:{sellerId}}},{shipmentId:{not:null}}]},
    select:{meliOrderId:true,shipmentId:true,status:true,realShippingCost:true,realCommission:true,
      rawPayload:true,createdAt:true,settlement:true},
    orderBy:{createdAt:'desc'},
  });
  const orders:MeliOrderRow[]=[];
  const records=new Map<string,NonNullable<typeof rows[number]['settlement']>>();
  const uncertain=new Set<string>();
  let omitted=0;
  for (const row of rows) {
    const {rawPayload,settlement,...fields}=row;
    const raw=rawPayload as unknown as MeliOrderRow['rawPayload'] & {seller?:{id:number};id:number;currency_id:string;status:string};
    if (String(raw?.seller?.id)!==sellerId || String(raw.id)!==row.meliOrderId || raw.currency_id!=='COP' ||
        raw.status!==row.status || (settlement && settlement.sellerId!==sellerId) ||
        (row.shipmentId && String(raw.shipping?.id)!==row.shipmentId)) {
      if (row.shipmentId) uncertain.add(row.shipmentId);
      if (row.status==='paid' || settlement) omitted++;
      continue;
    }
    if (settlement) records.set(row.meliOrderId,settlement);
    orders.push({...fields,rawPayload:raw,basePrice:null});
  }
  return {orders,records,omitted,uncertain};
}

function board(sellerId:string,data:Awaited<ReturnType<typeof sales>>,packs:Map<string,string[]>):SettlementBoard {
  const allocated=allocateShipping(data.orders,packs);
  const orders:SettlementRow[]=[];
  for (const order of data.orders) {
    const id=order.meliOrderId;
    const record=data.records.get(id);
    const shipping=order.shipmentId && data.uncertain.has(order.shipmentId)?null:allocated.get(id);
    const basis=saleBasis({...order,allocatedShipping:shipping});
    if (!record && (order.status!=='paid' || order.rawPayload?.payments?.some(p=>p.status==='refunded' || (p.transaction_amount_refunded??0)>0))) continue;
    const amount=record?.amount!=null?hundredths(record.amount.toNumber()):null;
    const credit=record?.reference && record.credited && amount!==null?
      {reference:record.reference,credited:record.credited.toISOString().slice(0,10),amount}:null;
    orders.push({id,...basis,credit,version:record?.version??0,history:(record?.history??[]) as unknown as SettlementEvent[],
      title:order.rawPayload?.order_items?.map(i=>i.item?.title).filter(Boolean).join(' · ') || 'Sin detalle de producto'});
  }
  return {sellerId,orders,omitted:data.omitted,now:Date.now()};
}

export async function settlementBoard() {
  const sellerId=await seller(prisma);
  const data=await sales(prisma,sellerId);
  const packs=await packOrders(data.orders);
  if (await seller(prisma)!==sellerId) throw new SettlementConflict(stale);
  return board(sellerId,data,packs);
}

// Keep payment and buyer payloads on the server. A matching payment may belong to several orders.
async function paymentLinks(db:Db,sellerId:string,data:ReleaseData) {
  const sources=[...new Set(data.movements.map(m=>m.source).filter(s=>/^\d{1,24}$/.test(s)))];
  if (!sources.length) return [];
  return db.$queryRaw<PaymentLink[]>`
    SELECT o."meliOrderId" AS id, p->>'id' AS source,
      (o.status='paid' AND p->>'status'='approved' AND
       NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(o."rawPayload"->'payments') AS other
         WHERE other IS DISTINCT FROM p AND COALESCE(other->>'status','') NOT IN ('rejected','cancelled')
       )) AS eligible
    FROM "MeliOrder" o CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(o."rawPayload"->'payments')='array' THEN o."rawPayload"->'payments' ELSE '[]'::jsonb END
    ) AS p
    WHERE o."rawPayload" #>> '{seller,id}'=${sellerId} AND p->>'id'=ANY(${sources}::text[])`;
}

export async function consultReleases(payload:unknown) {
  const input=sourceRequest.parse(payload);
  if (await seller(prisma)!==input.sellerId) throw new SettlementConflict(stale);
  if (!input.reportId) {
    const list=await releaseList(input.sellerId,input.offset);
    if (await seller(prisma)!==input.sellerId) throw new SettlementConflict(stale);
    return list;
  }
  const data=await releaseData(input.sellerId,input.offset,input.reportId);
  const links=await paymentLinks(prisma,input.sellerId,data);
  const local=await sales(prisma,input.sellerId,[...new Set(links.map(l=>l.id))]);
  const snapshot=board(input.sellerId,local,await packOrders(local.orders));
  if (await seller(prisma)!==input.sellerId) throw new SettlementConflict(stale);
  return matchReleases(data,links,snapshot.orders,snapshot.now);
}

export async function saveSettlements(payload:unknown,actor:string) {
  const {sellerId,changes,origin,note,reportId,offset}=request.parse(payload);
  const ids=changes.map(c=>c.id);
  const refs=changes.flatMap(c=>c.credit?[c.credit.reference]:[]);
  if (new Set(ids).size!==ids.length || new Set(refs).size!==refs.length)
    throw new SettlementConflict('El lote contiene órdenes o comprobantes repetidos.');
  if (await seller(prisma)!==sellerId) throw new SettlementConflict(stale);
  const released=origin==='mercadopago'?await releaseData(sellerId,offset!,reportId!):null;
  const evidence=new Map(released?.movements.map(m=>['MP-'+m.source,m.evidence]));
  // Resolve pack membership before taking database locks. Re-read the sales and amounts inside the transaction.
  const packs=await packOrders((await sales(prisma,sellerId,ids)).orders);
  const now=Date.now();
  return prisma.$transaction(async tx=>{
    if (await seller(tx)!==sellerId) throw new SettlementConflict(stale);
    const current=board(sellerId,await sales(tx,sellerId,ids),packs);
    if (released) {
      const links=await paymentLinks(tx,sellerId,released);
      const preview=matchReleases(released,links,current.orders,now);
      const allowed=new Map(preview.rows.flatMap(r=>r.change?[[r.change.id,r.change.credit] as const]:[]));
      for (const c of changes) {
        const actual=allowed.get(c.id);
        if (!actual || !c.credit || actual.reference!==c.credit.reference ||
            actual.amount!==c.credit.amount || actual.credited!==c.credit.credited)
          throw new SettlementConflict('El movimiento o su vínculo con la venta cambió. Vuelve a consultar Mercado Pago.');
      }
    }
    const writes=changes.map(c=>{
      const row=current.orders.find(r=>r.id===c.id);
      if (!row || row.version!==c.version || row.expected!==c.expected) throw new SettlementConflict(stale);
      const credit=c.credit;
      if (origin!=='manual' && (row.credit || !credit)) throw new SettlementConflict('Corrige o anula los cobros existentes de forma individual.');
      if (!credit && !row.credit) throw new SettlementConflict(stale);
      if (credit) {
        if (row.expected===null || !validDate(credit.credited,row.time,now)) throw new SettlementConflict('Verifica el neto y la fecha de acreditación de la orden '+row.id+'.');
        if (row.credit?.reference===credit.reference && row.credit.credited===credit.credited && row.credit.amount===credit.amount)
          throw new SettlementConflict('El cobro ya está registrado.');
      }
      const charges=credit?evidence.get(credit.reference):undefined;
      const event:SettlementEvent={actor,at:new Date(now).toISOString(),origin,...(charges?{evidence:charges}:{}),note:released?`Liberaciones #${reportId} · ${note}`:note,credit,expected:row.expected};
      return {id:row.id,version:row.version,data:{sellerId,reference:credit?.reference??null,
        credited:credit?new Date(credit.credited+'T00:00:00Z'):null,
        amount:credit?new Prisma.Decimal(credit.amount).dividedBy(100):null,version:row.version+1,
        history:[...row.history,event] as Prisma.InputJsonValue}};
    });
    for (const {id,version,data} of writes.sort((a,b)=>a.id.localeCompare(b.id))) {
      if (!version) await tx.meliSettlement.create({data:{meliOrderId:id,...data}});
      else {
        const result=await tx.meliSettlement.updateMany({where:{meliOrderId:id,sellerId,version},data});
        if (!result.count) throw new SettlementConflict(stale);
      }
    }
    return {saved:writes.length};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:15000}).catch(e=>{
    if (e instanceof Prisma.PrismaClientKnownRequestError && ['P2034','P2002'].includes(e.code))
      throw new SettlementConflict('La orden cambió o el comprobante ya está en uso. Actualiza el historial.');
    throw e;
  });
}

const money=z.number().int().safe();
const reviewRequest=z.object({
  action:z.literal('explain'),sellerId:reportId,id:reportId,version:z.number().int().positive(),
  expected:money,received:money,basis:z.object({gross:money,fee:money,freight:money}).strict(),
  intent:z.enum(['explain','reopen']),confirm:z.literal(true),
  lines:z.array(z.object({reason:z.enum(reasonKeys as [Reason,...Reason[]]),amount:money}).strict()).max(reasonKeys.length),
  note:z.string().trim().min(4).max(240),
}).strict();

export async function saveExplanation(payload:unknown,actor:string) {
  const input=reviewRequest.parse(payload);
  const {id,sellerId,version,lines,intent,note,basis}=input;
  if (await seller(prisma)!==sellerId) throw new SettlementConflict(stale);
  const packs=await packOrders((await sales(prisma,sellerId,[id])).orders);
  return prisma.$transaction(async tx=>{
    if (await seller(tx)!==sellerId) throw new SettlementConflict(stale);
    const current=board(sellerId,await sales(tx,sellerId,[id]),packs);
    const row=current.orders.find(o=>o.id===id);
    if (!row || !row.credit || row.version!==version || row.credit.amount!==input.received ||
        row.expected!==input.expected || !sameBasis(row,basis)) throw new SettlementConflict(stale);
    const d=difference(row);
    if (!d || d.delta===null) throw new SettlementConflict('La venta ya no tiene una diferencia verificable.');
    if (intent==='reopen') {
      if (lines.length || !d.lines.length) throw new SettlementConflict('No hay una explicación vigente para reabrir.');
    } else {
      if (!fitsDifference(d.delta,lines)) throw new SettlementConflict('Revisa los conceptos y sus importes. El total debe cubrir parte o toda la diferencia.');
      if (d.lines.length===lines.length && d.lines.every(l=>lines.some(n=>n.reason===l.reason && n.amount===l.amount)))
        throw new SettlementConflict('Ya se registró el mismo desglose.');
    }
    const event:SettlementEvent={origin:'explanation',actor,at:new Date().toISOString(),note,
      expected:row.expected,credit:row.credit,explanation:{lines,basis}};
    const result=await tx.meliSettlement.updateMany({where:{meliOrderId:id,sellerId,version},
      data:{version:{increment:1},history:[...row.history,event] as Prisma.InputJsonValue}});
    if (!result.count) throw new SettlementConflict(stale);
    return {saved:1};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:15000}).catch(e=>{
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code==='P2034') throw new SettlementConflict(stale);
    throw e;
  });
}
