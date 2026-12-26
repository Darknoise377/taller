import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { meliApi, type MeliOrderResponse, type MeliShipmentResponse } from './client';
import {
  carrierSubstatuses, dispatchBatch, needsDeadline, orderProblem, printableShipment, validDeadline,
  type DispatchData, type DispatchOrder, type DispatchReading,
} from './dispatch';

export class DispatchError extends Error {}

type Sale = Pick<MeliOrderResponse,'id'|'pack_id'|'seller'|'shipping'|'order_items'|'payments'|'date_created'|'currency_id'>;
function hasRefund(order:Sale) {
  return !!order.payments?.some(p=>p.status==='refunded' || (p.transaction_amount_refunded??0)>0);
}

async function localOrders(sellerId:string,ids?:string[]) {
  const rows=await prisma.meliOrder.findMany({
    where:ids?{shipmentId:{in:ids}}:{OR:[{status:{in:['paid','partially_refunded']}},{stockState:'review_return'},{shipmentId:{not:null}}]},
    select:{shipmentId:true,meliOrderId:true,stockState:true,status:true,rawPayload:true},
    orderBy:{createdAt:'desc'},
  });
  let omitted=0;
  const orders:DispatchOrder[]=[];
  for (const row of rows) {
    const payload=row.rawPayload as unknown as Sale;
    if (String(payload?.id)!==row.meliOrderId || String(payload?.seller?.id)!==sellerId || payload.currency_id!=='COP' ||
        (row.shipmentId && String(payload.shipping?.id)!==row.shipmentId)) {
      if (ids) throw new DispatchError('No se pudo leer una de las ventas. Toca «Traer las ventas nuevas» e intenta otra vez.');
      omitted++;
      continue;
    }
    orders.push({id:row.meliOrderId,shipmentId:row.shipmentId,status:row.status,stockState:row.stockState,
      packId:payload.pack_id==null?null:String(payload.pack_id),date:payload.date_created??null,refunded:hasRefund(payload),
      lines:(payload.order_items??[]).map(l=>({title:l.item?.title||'Sin nombre',itemId:l.item?.id??'',
        variationId:l.item?.variation_id==null?null:String(l.item.variation_id),
        quantity:Number.isSafeInteger(l.quantity) && l.quantity>0?l.quantity:null}))});
  }
  if (ids && ids.some(id=>!orders.some(o=>o.shipmentId===id))) throw new DispatchError('Ese envío no tiene ventas en esta cuenta.');
  const relevant=(o:DispatchOrder)=>o.status==='paid'||o.status==='partially_refunded'||o.stockState==='review_return';
  const active=new Set(orders.filter(relevant).map(o=>o.shipmentId).filter(Boolean));
  return {omitted,orders:ids?orders:orders.filter(o=>relevant(o) || !!o.shipmentId && active.has(o.shipmentId))};
}

export async function dispatchBoard(sellerId:string):Promise<DispatchData> {
  const {orders,omitted}=await localOrders(sellerId);
  const ids=[...new Set(orders.map(o=>o.shipmentId).filter((id):id is string=>!!id))];
  const data=await prisma.meliDispatch.findMany({where:{sellerId,shipmentId:{in:ids}}});
  const readings:Record<string,DispatchReading>={};
  for (const r of data) readings[r.shipmentId]={status:r.status,substatus:r.substatus,mode:r.mode,
    logistic:r.logistic,tracking:r.tracking,deadline:r.deadline?.getTime()??null,
    checkedAt:r.checkedAt?.getTime()??null,attempted:r.attempted.getTime()};
  return {orders,omitted,readings};
}

export function validateShipment(live:MeliShipmentResponse,id:string,sellerId:string) {
  const sender=live.sender_id??live.sender?.id;
  if (String(live.id)!==id || !live.status || (sender!=null && String(sender)!==sellerId))
    throw new DispatchError('Ese envío no es de la cuenta conectada.');
}

async function updateShipment(sellerId:string,shipmentId:string) {
  const attempted=new Date();
  let fields;
  try {
    const live=await meliApi.getShipment(shipmentId);
    validateShipment(live,shipmentId,sellerId);
    const sla=needsDeadline(live)?await meliApi.getShipmentSla(shipmentId).catch(()=>null):null;
    const deadline=validDeadline(sla?.expected_date);
    fields={status:live.status,substatus:live.substatus??null,mode:live.mode??null,logistic:live.logistic_type??null,
      tracking:live.tracking_number??null,deadline:deadline!=null?new Date(deadline):null,checkedAt:attempted};
  } catch {
    // Keep the last successful reading but mark it unverified until the next successful check.
  }
  const key={sellerId,shipmentId};
  await prisma.meliDispatch.createMany({data:[{...key,attempted,...fields}],skipDuplicates:true});
  await prisma.meliDispatch.updateMany({where:{...key,attempted:{lt:attempted}},data:{attempted,...fields}});
  return !!fields;
}

export async function refreshShipments(sellerId:string,ids:string[]) {
  await localOrders(sellerId,ids);
  const results=await Promise.all(ids.map(id=>updateShipment(sellerId,id)));
  return {checked:results.length,failed:results.filter(r=>!r).length};
}

// Select only the due shipments. Keep the full order payloads out of the cron process.
export async function updateDispatchQueue(sellerId:string) {
  const short=new Date(Date.now()-20*60000);
  const long=new Date(Date.now()-120*60000);
  const due=await prisma.$queryRaw<{shipmentId:string}[]>`
    SELECT DISTINCT o."shipmentId", d.attempted
    FROM "MeliOrder" o
    LEFT JOIN "MeliDispatch" d ON d."shipmentId"=o."shipmentId" AND d."sellerId"=${sellerId}
    WHERE o.status='paid' AND o."shipmentId" ~ '^[0-9]{1,24}$'
      AND o."rawPayload" #>> '{seller,id}'=${sellerId}
      AND o."rawPayload" ->> 'currency_id'='COP'
      AND o."rawPayload" ->> 'id'=o."meliOrderId"
      AND o."rawPayload" #>> '{shipping,id}'=o."shipmentId"
      AND NOT jsonb_path_exists(o."rawPayload",'$.payments[*] ? (@.status == "refunded" || @.transaction_amount_refunded > 0)')
      AND (d.attempted IS NULL OR (
        (d.status IS NULL OR d.status NOT IN ('delivered','cancelled','returned') OR d.attempted>d."checkedAt")
        AND d.attempted <= CASE WHEN d.status='shipped' OR d.logistic='fulfillment'
          OR (d.status='ready_to_ship' AND d.substatus IN (${Prisma.join(carrierSubstatuses)}))
          THEN ${long.toISOString()}::timestamp ELSE ${short.toISOString()}::timestamp END
      ))
    ORDER BY d.attempted ASC NULLS FIRST, o."shipmentId" DESC LIMIT ${dispatchBatch}`;
  const results=await Promise.all(due.map(row=>updateShipment(sellerId,row.shipmentId)));
  return {checked:results.length,failed:results.filter(r=>!r).length};
}

function sameItems(local:DispatchOrder,live:MeliOrderResponse) {
  const expected=local.lines.map(l=>JSON.stringify([l.itemId,l.variationId,l.quantity])).sort();
  const current=live.order_items?.map(l=>JSON.stringify([l.item?.id,
    l.item?.variation_id==null?null:String(l.item.variation_id),l.quantity])).sort();
  return expected.length===current?.length && expected.every((line,i)=>line===current[i]);
}

export async function labelPDF(sellerId:string,ids:string[]) {
  const {orders}=await localOrders(sellerId,ids);
  if (orderProblem(orders)) throw new DispatchError('Una de las ventas tiene algo por revisar. Mírala en Despachos antes de imprimir.');
  if (orders.length>30) throw new DispatchError('Marca menos paquetes: caben hasta 30 ventas a la vez.');
  const packs=new Set<string>();
  for (let i=0;i<orders.length;i+=dispatchBatch) {
    await Promise.all(orders.slice(i,i+dispatchBatch).map(async order=>{
      const live=await meliApi.getOrder(order.id);
      if (String(live.id)!==order.id || String(live.seller?.id)!==sellerId || live.currency_id!=='COP' ||
          String(live.shipping?.id)!==order.shipmentId || live.status!=='paid' || hasRefund(live) ||
          (live.pack_id==null?null:String(live.pack_id))!==order.packId || !sameItems(order,live))
        throw new DispatchError('Una de las ventas cambió. Toca «Traer las ventas nuevas» antes de imprimir.');
      if (live.pack_id!=null) packs.add(String(live.pack_id));
    }));
  }
  await Promise.all([...packs].map(async packId=>{
    const pack=await meliApi.getPack(packId);
    const members=orders.filter(o=>o.packId===packId);
    if (!pack.orders?.length || pack.orders.length!==members.length ||
        members.some(row=>!pack.orders.some(o=>row.id===String(o.id))))
      throw new DispatchError('Al paquete le falta una venta. Toca «Traer las ventas nuevas» antes de imprimir.');
  }));
  await Promise.all(ids.map(async id=>{
    const live=await meliApi.getShipment(id);
    validateShipment(live,id,sellerId);
    if (!printableShipment(live)) throw new DispatchError('Una de las etiquetas ya no se puede imprimir. Consulta los envíos otra vez.');
  }));
  return meliApi.getShippingPDF(ids);
}
