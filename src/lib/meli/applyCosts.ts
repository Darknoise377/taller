import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { orderAmounts } from './orderAmounts';
import { batchLimit, keyFor, orderLine, type CostChange } from './costImport';
import type { MeliOrderRow } from '@/app/admin/meli/types';

const amount = z.number().int().min(0).max(100000000000);
const change = z.object({
  kind:z.enum(['product','order']), id:z.string().min(1).max(100), ref:z.string().max(300), name:z.string().max(1000),
  cost:z.number().finite().nullable(), preparation:z.number().finite().nullable(),
  next:amount.positive(),nextPreparation:amount.nullable(),
}).strict().refine(c=>(c.kind==='product' ? c.preparation===null && c.nextPreparation===null :
  /^\d+$/.test(c.id) && c.nextPreparation!==null) && (c.next!==c.cost || c.nextPreparation!==c.preparation));

export const costBatch = z.object({
  confirm:z.literal(true), changes:z.array(change).min(1).max(batchLimit)
    .refine(rows=>new Set(rows.map(keyFor)).size===rows.length),
}).strict();

export class CostConflict extends Error {}
function conflict():never {
  throw new CostConflict('Hay datos modificados, ventas no válidas o referencias fuera del canal. Actualiza el plan y descarga otra plantilla.');
}

export async function applyCosts(input:unknown, actorId:string) {
  const {changes} = costBatch.parse(input);
  const products = changes.filter(c=>c.kind==='product');
  const orders = changes.filter(c=>c.kind==='order');
  const expected = new Map(changes.map(c=>[keyFor(c),c]));
  const check = (row:Omit<CostChange,'next'|'nextPreparation'>)=>{
    const c = expected.get(keyFor(row));
    if (!c || row.name!==c.name || row.ref!==c.ref || row.cost!==c.cost || row.preparation!==c.preparation) conflict();
  };
  return prisma.$transaction(async tx=>{
    const seller = await tx.meliToken.findUnique({where:{id:1},select:{meliUserId:true,siteId:true}});
    if (seller?.siteId!=='MCO') conflict();
    if (products.length) {
      const rows = await tx.product.findMany({
        where:{id:{in:products.map(c=>c.id)},currency:'COP',OR:[
          {meliExport:true},{meliListing:{isNot:null}},{comboItems:{some:{combo:{meliListing:{isNot:null}}}}},
        ]},select:{id:true,name:true,sku:true,cost:true},
      });
      if (rows.length!==products.length) conflict();
      for (const row of rows) check({...row,kind:'product',ref:row.sku??'',preparation:null});
    }
    if (orders.length) {
      const rows = await tx.meliOrder.findMany({where:{meliOrderId:{in:orders.map(c=>c.id)},status:'paid'},
        select:{meliOrderId:true,rawPayload:true,purchaseCost:true,operatingCost:true,createdAt:true,status:true}});
      if (rows.length!==orders.length) conflict();
      for (const row of rows) {
        const raw = row.rawPayload as {seller?:{id?:number}; currency_id?:string};
        if (String(raw?.seller?.id)!==seller.meliUserId || raw.currency_id!=='COP') conflict();
        const order = {...row,basePrice:null,rawPayload:row.rawPayload as MeliOrderRow['rawPayload']};
        if (!orderAmounts(order,null).paid) conflict();
        check(orderLine(order));
      }
    }
    // One parameterized write per table. A concurrent change aborts the serializable transaction.
    if (products.length) {
      const count = await tx.$executeRaw`UPDATE "Product" p SET cost=v."next", "updatedAt"=CURRENT_TIMESTAMP
        FROM jsonb_to_recordset(${JSON.stringify(products)}::jsonb) v(id text,cost float8,"next" float8)
        WHERE p.id=v.id AND p.cost IS NOT DISTINCT FROM v.cost`;
      if (count!==products.length) conflict();
    }
    if (orders.length) {
      const count = await tx.$executeRaw`UPDATE "MeliOrder" o SET "purchaseCost"=v."next",
        "operatingCost"=v."nextPreparation", "updatedAt"=CURRENT_TIMESTAMP
        FROM jsonb_to_recordset(${JSON.stringify(orders)}::jsonb)
          v(id text,cost float8,preparation float8,"next" float8,"nextPreparation" float8)
        WHERE o."meliOrderId"=v.id AND o.status='paid' AND o."purchaseCost" IS NOT DISTINCT FROM v.cost
          AND o."operatingCost" IS NOT DISTINCT FROM v.preparation`;
      if (count!==orders.length) conflict();
    }
    const audit = await tx.auditLog.create({data:{actorId,action:'MELI_COST_IMPORT',method:'POST',
      path:'/api/admin/meli/costs',reason:JSON.stringify({seller:seller.meliUserId,
        changes:changes.map(({kind,id,cost,preparation,next,nextPreparation})=>({kind,id,cost,preparation,next,nextPreparation}))})},
      select:{id:true}});
    return {batch:audit.id,products:products.length,orders:orders.length};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:15000});
}
