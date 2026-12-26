import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { enqueueStock } from './inventory';
import { deliveryDate } from './inbound';

const text = (max:number)=>z.string().trim().min(1).max(max).transform(s=>s.replace(/\s+/g,' '));
const date = z.string().regex(/^20\d\d-\d\d-\d\d$/).refine(value=>
  Number.isFinite(Date.parse(value)) && deliveryDate(Date.parse(value))===value);
const productId = z.string().min(1).max(100);
const quantity = z.number().int().min(1).max(100000);
const unique = (lines:{productId:string}[])=>new Set(lines.map(l=>l.productId)).size===lines.length;
const base={confirm:z.literal(true),sellerId:z.string().min(1).max(80)};
const existing={...base,id:z.string().uuid(),version:z.number().int().positive()};
const request = z.discriminatedUnion('action',[
  z.object({...base,action:z.literal('create'),supplier:text(120),reference:text(80),expected:date,
    lines:z.array(z.object({productId,quantity,unitCost:z.number().int().positive().max(1000000000).nullable()}).strict())
      .min(1).max(80).refine(unique)}).strict(),
  z.object({...existing,action:z.literal('receive'),
    lines:z.array(z.object({productId,quantity}).strict()).min(1).max(80).refine(unique)}).strict(),
  z.object({...existing,action:z.literal('reschedule'),expected:date}).strict(),
  z.object({...existing,action:z.literal('cancel'),reason:text(240)}).strict(),
]);

export class InboundConflict extends Error {}
const changed='Este pedido cambió o se cerró mientras lo mirabas. Actualiza la página y revisa lo que ha llegado.';
const projection={
  id:true,supplier:true,reference:true,expected:true,version:true,status:true,
  items:{select:{productId:true,name:true,sku:true,ordered:true,received:true,unitCost:true},orderBy:{name:'asc'}},
  events:{select:{action:true,createdAt:true,details:true},orderBy:{version:'desc'}},
} satisfies Prisma.MeliInboundOrderSelect;

export async function purchases(tx:Prisma.TransactionClient,sellerId:string) {
  const open=await tx.meliInboundOrder.findMany({where:{sellerId,status:'open'},select:projection,orderBy:{expected:'asc'}});
  const closed=await tx.meliInboundOrder.findMany({where:{sellerId,status:{not:'open'}},select:projection,
    orderBy:{updatedAt:'desc'},take:30});
  return [...open,...closed].map(o=>({...o,expected:o.expected.toISOString().slice(0,10)}));
}

export async function saveInbound(payload:unknown,actorId:string) {
  const input=request.parse(payload);
  const {sellerId,action}=input;
  return prisma.$transaction(async tx=>{
    const seller=await tx.meliToken.findUnique({where:{id:1},select:{siteId:true,meliUserId:true}});
    if (seller?.siteId!=='MCO' || seller.meliUserId!==sellerId)
      throw new InboundConflict('Cambió la cuenta conectada. Actualiza la página.');
    if (input.action==='create') {
      const {supplier,reference,expected,lines}=input;
      const products=await tx.product.findMany({where:{
        id:{in:lines.map(l=>l.productId)},currency:'COP',
        OR:[{meliExport:true},{meliListing:{isNot:null}},{comboItems:{some:{combo:{meliListing:{isNot:null}}}}}],
      },select:{id:true,name:true,sku:true}});
      if (products.length!==lines.length) throw new InboundConflict('Uno de los repuestos ya no está en la tienda. Actualiza y arma el pedido otra vez.');
      const byId=new Map(products.map(p=>[p.id,p]));
      const dedupKey=JSON.stringify([supplier,reference].map(s=>s.normalize('NFKC').toUpperCase()));
      return tx.meliInboundOrder.create({data:{sellerId,supplier,reference,dedupKey,expected:new Date(expected),
        items:{create:lines.map(l=>({productId:l.productId,name:byId.get(l.productId)!.name,sku:byId.get(l.productId)!.sku,
          ordered:l.quantity,unitCost:l.unitCost}))},
        events:{create:{version:1,action,actorId,details:{expected}}},
      },select:{id:true,version:true,status:true}});
    }

    const {id,version}=input;
    // Conditional update locks the order before inspecting its balance. A replay cannot receive twice.
    const lock=await tx.meliInboundOrder.updateMany({where:{id,sellerId,version,status:'open'},data:{version:{increment:1}}});
    if (!lock.count) throw new InboundConflict(changed);
    const order=await tx.meliInboundOrder.findUniqueOrThrow({where:{id},include:{items:true}});
    let status='open';
    let expected=order.expected;
    let details:Prisma.InputJsonObject;
    if (input.action==='cancel') {
      status='cancelled';
      details={reason:input.reason};
    } else if (input.action==='reschedule') {
      expected=new Date(input.expected);
      if (+order.expected===+expected) throw new InboundConflict('Elige otra fecha.');
      details={expected:input.expected};
    } else {
      const items=new Map(order.items.map(i=>[i.productId,i]));
      const lines=input.lines.sort((a,b)=>a.productId.localeCompare(b.productId));
      for (const {productId,quantity} of lines) {
        const item=items.get(productId);
        if (!item || quantity>item.ordered-item.received)
          throw new InboundConflict('No puede llegar más de lo que falta. Actualiza y revisa las cantidades.');
        item.received+=quantity;
      }
      // Lock shared products in a stable order and apply the whole delivery in two writes.
      const payload=JSON.stringify(lines);
      const stockCount=await tx.$executeRaw`
        WITH checked AS (
          SELECT p.id,l.quantity FROM "Product" p
          JOIN jsonb_to_recordset(${payload}::jsonb) l("productId" text,quantity int) ON l."productId"=p.id
          WHERE p.currency='COP' AND p.stock<=2147483647-l.quantity
          ORDER BY p.id FOR UPDATE OF p
        )
        UPDATE "Product" p SET stock=p.stock+c.quantity,"updatedAt"=CURRENT_TIMESTAMP
        FROM checked c WHERE p.id=c.id`;
      if (stockCount!==lines.length)
        throw new InboundConflict('Uno de los repuestos ya no está en la tienda, y sus unidades no se pueden sumar.');
      const lineCount=await tx.$executeRaw`
        UPDATE "MeliInboundItem" i SET received=i.received+l.quantity
        FROM jsonb_to_recordset(${payload}::jsonb) l("productId" text,quantity int)
        WHERE i."orderId"=${id} AND i."productId"=l."productId" AND i.received+l.quantity<=i.ordered`;
      if (lineCount!==lines.length) throw new InboundConflict(changed);
      await enqueueStock(tx,lines.map(l=>l.productId));
      if (order.items.every(i=>i.received===i.ordered)) status='received';
      details={lines};
    }
    return tx.meliInboundOrder.update({where:{id},data:{expected,status,
      events:{create:{version:version+1,action,actorId,details}}},
      select:{id:true,version:true,status:true}});
  },{timeout:20000});
}
