import { prisma } from '@/lib/prisma';
import { DAY } from './analytics';
import { planWindow } from './planning';
import { localSlot, dailyStock, type StockHistory, type StockSeries } from './stockHistory';

// A single PostgreSQL statement reads all balances at the same instant. Only the first
// sample in a local hour wins, even if an admin and the scheduler run concurrently.
export async function captureStock(sellerId:string,at=new Date()) {
  const {date,hour}=localSlot(at.getTime());
  const slot=String(hour);
  const count=await prisma.$executeRaw`
    WITH pending AS (
      SELECT l."meliItemId",l."productId",l."comboId"
      FROM "MeliListing" l
      JOIN "MeliToken" t ON t.id=1 AND t."siteId"='MCO' AND t."meliUserId"=${sellerId}
      LEFT JOIN "MeliStockDay" d ON d."sellerId"=t."meliUserId" AND d.day=${date}::date AND d."itemId"=l."meliItemId"
      WHERE (d."itemId" IS NULL OR NOT (d.readings ? ${slot}))
        AND (l."productId" IS NULL) <> (l."comboId" IS NULL)
    ), components AS (
      SELECT i."comboId",i."productId",sum(i.quantity) AS needed,bool_and(i.quantity>0) AS valid
      FROM "ComboItem" i JOIN pending l ON l."comboId"=i."comboId"
      GROUP BY i."comboId",i."productId"
    ), kits AS (
      SELECT c."comboId",min(p.stock/nullif(c.needed,0)) AS capacity,
        jsonb_agg(jsonb_build_array(c."productId",c.needed) ORDER BY c."productId") AS recipe
      FROM components c JOIN "Product" p ON p.id=c."productId"
      GROUP BY c."comboId" HAVING bool_and(c.valid)
    ), balances AS (
      SELECT l."meliItemId" AS item,jsonb_build_array('product',p.id)::text AS source,p.stock AS units
      FROM pending l JOIN "Product" p ON p.id=l."productId" WHERE p.stock>=0
      UNION ALL
      SELECT l."meliItemId",jsonb_build_array('combo',b.id,k.recipe)::text,
        CASE WHEN b."isActive" AND (b."expiresAt" IS NULL OR b."expiresAt">${at})
          THEN least(b.stock,k.capacity) ELSE 0 END
      FROM pending l JOIN "Combo" b ON b.id=l."comboId" JOIN kits k ON k."comboId"=b.id
      WHERE b.stock>=0 AND k.capacity>=0
    )
    INSERT INTO "MeliStockDay" AS d ("sellerId",day,"itemId",source,readings,"observedAt")
    SELECT ${sellerId},${date}::date,item,source,jsonb_build_object(${slot}::text,units),${at}
    FROM balances ORDER BY item
    ON CONFLICT ("sellerId",day,"itemId") DO UPDATE SET
      readings=d.readings || EXCLUDED.readings, mixed=d.mixed OR d.source<>EXCLUDED.source,
      "observedAt"=greatest(d."observedAt",EXCLUDED."observedAt")
    WHERE NOT (d.readings ? ${slot})`;
  return {count,date,hour};
}

export async function stockHistory(sellerId:string,days:number,now=Date.now()):Promise<StockHistory> {
  const {start,end}=planWindow(now,days);
  const {hour}=localSlot(now);
  const rows=await prisma.meliStockDay.findMany({
    where:{sellerId,day:{gte:new Date(start-5*3600000),lt:new Date(end+DAY-5*3600000)}},
    select:{itemId:true,day:true,readings:true,source:true,mixed:true,observedAt:true},
    orderBy:[{itemId:'asc'},{day:'asc'}],
  });
  const byId=new Map<string,StockSeries>();
  const sources=new Map<string,string>();
  let latest:number|null=null, current=0;
  for (const row of rows) {
    const day=row.day.getTime()+5*3600000;
    latest=Math.max(latest??0,row.observedAt.getTime());
    if (day===end) {
      if (row.readings && typeof row.readings==='object' && Object.hasOwn(row.readings,String(hour))) current++;
      continue;
    }
    const point=dailyStock(day,row.readings);
    if (!point) continue;
    const item=byId.get(row.itemId)??{itemId:row.itemId,days:[],changed:false};
    if (row.mixed || (sources.has(row.itemId) && sources.get(row.itemId)!==row.source)) item.changed=true;
    sources.set(row.itemId,row.source);
    item.days.push(point);
    byId.set(row.itemId,item);
  }
  return {start,end,current,latest,series:Array.from(byId.values())};
}
