import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { restoreInspected } from './inventory';
import { matchingKits, receiptRequest, returnBalance, ReturnConflict, type ReturnBoard, type ReturnCase, type ReceiptLine } from './returns';

type Tx=Prisma.TransactionClient;
const projection={
  meliOrderId:true,shipmentId:true,rawPayload:true,status:true,stockState:true,stockSnapshot:true,
  returnEvents:{orderBy:{sequence:'asc'},select:{
    sequence:true,actorId:true,sellerId:true,createdAt:true,note:true,lines:true,kits:true,
  }},
} satisfies Prisma.MeliOrderSelect;
type Sale=Prisma.MeliOrderGetPayload<{select:typeof projection}>;

async function account(tx:Tx) {
  const [row]=await tx.$queryRaw<{meliUserId:string}[]>`
    SELECT "meliUserId" FROM "MeliToken" WHERE id=1 AND "siteId"='MCO' FOR SHARE`;
  if (!row) throw new ReturnConflict('Conecta tu cuenta de Mercado Libre Colombia en Ajustes.');
  return row.meliUserId;
}

function owned(row:Sale,seller:string) {
  const raw=row.rawPayload as {id?:number;seller?:{id:number};currency_id?:string;status?:string}|null;
  return String(raw?.id)===row.meliOrderId && raw?.currency_id==='COP' && String(raw.seller?.id)===seller &&
    row.returnEvents.every((e,i)=>e.sellerId===seller && e.sequence===i+1);
}

function eligible(row:Sale) {
  const payload=row.rawPayload as {status?:string};
  return row.stockState==='review_return' && ['cancelled','refunded'].includes(row.status) && payload?.status===row.status;
}

export async function returnBoard():Promise<ReturnBoard> {
  return prisma.$transaction(async tx=>{
    const sellerId=await account(tx);
    const rows=await tx.meliOrder.findMany({
      where:{OR:[{stockState:'review_return'},{returnEvents:{some:{sellerId}}}]},
      orderBy:{updatedAt:'desc'},select:projection,
    });
    const orders:ReturnCase[]=[];
    const ids=new Set<string>();
    for (const row of rows) {
      if (!owned(row,sellerId)) continue;
      const entry:ReturnCase={id:row.meliOrderId,status:row.status,shipmentId:row.shipmentId,
        parts:[],kitCount:0,unrestoredKits:0,history:[],blocked:null,open:row.stockState==='review_return'};
      try {
        const balance=returnBalance(row.stockSnapshot,row.returnEvents.map(e=>e.lines));
        entry.kitCount=balance.combos.reduce((n,c)=>n+c.quantity,0);
        entry.parts=balance.products.map(p=>{
          ids.add(p.id);
          return {...p,name:p.id,sku:null,available:false};
        });
        entry.history=row.returnEvents.map(e=>({sequence:e.sequence,createdAt:e.createdAt.toISOString(),
          actorId:e.actorId,note:e.note,lines:e.lines as ReceiptLine[],kits:e.kits as string[]}));
        if (!entry.open) {
          const restored=new Set(entry.history.flatMap(e=>e.kits));
          entry.unrestoredKits=balance.combos.reduce((n,c)=>restored.has(c.id)?n:n+c.quantity,0);
        }
        if (entry.open && (!eligible(row) || !balance.pending)) entry.blocked='Primero revisa cómo quedó la venta en Mercado Libre.';
      } catch(e) {
        if (!(e instanceof ReturnConflict)) throw e;
        entry.blocked=e.message;
      }
      orders.push(entry);
    }
    const products=await tx.product.findMany({where:{id:{in:[...ids]}},select:{id:true,name:true,sku:true}});
    const catalog=new Map(products.map(p=>[p.id,p]));
    for (const order of orders) for (const part of order.parts) {
      const p=catalog.get(part.id);
      if (p) Object.assign(part,p,{available:true});
    }
    return {sellerId,orders,omitted:rows.length-orders.length};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:12000});
}

export async function receiveReturn(payload:unknown,actorId:string) {
  const input=receiptRequest.parse(payload);
  const {orderId,sellerId,lines,note,version}=input;
  return prisma.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'meli-order-'+orderId}))`;
    if (await account(tx)!==sellerId) throw new ReturnConflict('Cambió la cuenta conectada. Actualiza la página.');
    const row=await tx.meliOrder.findUnique({where:{meliOrderId:orderId},select:projection});
    if (!row || !owned(row,sellerId) || !eligible(row) || row.returnEvents.length!==version)
      throw new ReturnConflict('Esta devolución cambió. Actualiza antes de seguir.');
    const balance=returnBalance(row.stockSnapshot,[...row.returnEvents.map(e=>e.lines),lines]);
    const products=lines.filter(l=>l.accepted>0).map(l=>({id:l.id,quantity:l.accepted})).sort((a,b)=>a.id.localeCompare(b.id));
    if (products.length!==await tx.product.count({where:{id:{in:products.map(p=>p.id)}}}))
      throw new ReturnConflict('Uno de los repuestos ya no está en la tienda, y sus unidades no se pueden sumar.');
    const combos=balance.complete && balance.combos.length ? await tx.combo.findMany({
      where:{id:{in:balance.combos.map(c=>c.id)}},
      select:{id:true,soldCount:true,items:{select:{productId:true,quantity:true}}},
    }):[];
    const kits=matchingKits(balance,combos);
    await restoreInspected(tx,products,kits);
    const state=balance.pending?'review_return':balance.complete?'restored':'return_closed';
    await tx.meliOrder.update({where:{meliOrderId:orderId},data:{stockState:state}});
    await tx.meliReturnEvent.create({data:{sellerId,meliOrderId:orderId,sequence:version+1,actorId,note,lines,kits:kits.map(k=>k.id)}});
    return {pending:balance.pending,restocked:products.reduce((n,p)=>n+p.quantity,0),reviewKits:!balance.pending && kits.length<balance.combos.length};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:12000}).catch(e=>{
    if (e instanceof Prisma.PrismaClientKnownRequestError && ['P2034','P2002'].includes(e.code))
      throw new ReturnConflict('Las unidades cambiaron mientras guardabas. Actualiza y revisa lo que falta por recibir.');
    throw e;
  });
}
