import { purchases } from './inboundOrders';
import { prisma } from '@/lib/prisma';
import { meliApi, MeliApiError } from './client';
import { ChannelError } from './editorial';
import { computeCompoundStock } from './sync';
import { officialPrice } from './officialPrice';
import { priceBasis, pricingKey } from './priceModel';
import { getMeliConfig } from './pricing';
import type { Offer } from './planning';
import { Prisma } from '@prisma/client';

const listingInclude = {
  product:{select:{id:true,name:true,stock:true,cost:true,price:true,meliExport:true,meliListingType:true}},
  combo:{select:{name:true,stock:true,price:true,isActive:true,expiresAt:true,meliExport:true,meliListingType:true,
    items:{select:{quantity:true,productId:true,product:{select:{cost:true,stock:true}}}}}},
} satisfies Prisma.MeliListingInclude;

type Listing = Prisma.MeliListingGetPayload<{include:typeof listingInclude}>;
export function offerOf(row:Listing):Offer {
  const p = row.product, c = row.combo;
  const active = c?.isActive && (!c.expiresAt || c.expiresAt.getTime()>Date.now());
  const known = c?.items.length && c.items.every(i=>i.product.cost!=null && i.product.cost>0 && i.quantity>0);
  const cost = p?.cost ?? (c && known ? c.items.reduce((n,i)=>n+i.product.cost!*i.quantity,0) : null);
  return {itemId:row.meliItemId,name:p?.name ?? c?.name ?? row.meliItemId,combo:!!c,cost,
    price:row.meliPrice,guard:row.priceGuard,status:row.status,
    stock:p?.stock ?? (c && active ? computeCompoundStock(c.stock,c.items) : 0),
    components:p ? [{id:p.id,quantity:1}] : c?.items.map(i=>({id:i.productId,quantity:i.quantity})) ?? []};
}

export async function planCatalog(sellerId:string) {
  // Stock and outstanding purchases must come from the same snapshot during a receipt.
  const [listings,parts,inbound] = await prisma.$transaction(tx=>Promise.all([
    tx.meliListing.findMany({include:listingInclude,orderBy:{meliItemId:'asc'}}),
    tx.product.findMany({select:{id:true,name:true,sku:true,stock:true,cost:true,meliExport:true}}),
    purchases(tx,sellerId),
  ]),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  const reviews = await prisma.meliPriceReview.findMany({where:{sellerId,status:{not:'proposed'}},orderBy:{updatedAt:'desc'},take:30,
      select:{id:true,itemId:true,status:true,updatedAt:true,proposal:true}});
  const guardedIds = listings.flatMap(l=>l.priceGuard ? [l.priceGuard] : []);
  const guards = guardedIds.length ? await prisma.meliPriceReview.findMany({
    where:{sellerId,id:{in:guardedIds}},select:{id:true,status:true},
  }) : [];
  return {sellerId,inbound,offers:listings.map(offerOf),parts,reviews,guards};
}

export const expiry = 10*60000;
export type PriceProposal = {
  name:string; itemId:string; current:number; price:number; cost:number; base:number; fee:number; operating:number;
  shipping:number; source:string; contribution:number; margin:number; target:number; maxChange:number;
  category:string; type:string; settings:string; composition:string; logistics:string; change:number; currentContribution:number;
};
export function validateChange(proposal:PriceProposal) {
  const q = proposal;
  if (![q.current,q.price,q.cost,q.base].every(v=>Number.isFinite(v) && v>0) ||
    ![q.fee,q.operating,q.shipping,q.maxChange,q.target].every(v=>Number.isFinite(v) && v>=0) ||
    q.target>60 || q.maxChange>30) throw new ChannelError('Falta el precio o algún costo.');
  if (q.current===q.price) return 'Ya tiene el precio que conviene.';
  if (Math.abs(q.price-q.current)*100>q.current*q.maxChange+1e-6)
    return 'Cambiaría más de lo que permitiste. Sube el límite o revisa los costos.';
  const net = q.price-q.fee-q.shipping-q.operating;
  if (net+1e-6<q.base || (net-q.cost)*100+1e-6<q.target*q.price)
    return 'Con ese precio no alcanzas la ganancia que pediste.';
  return null;
}

async function ownLive(itemId:string,seller:string) {
  const live = await meliApi.getItem(itemId);
  if (live.id!==itemId || String(live.seller_id)!==seller || live.currency_id!=='COP')
    throw new ChannelError('No pudimos confirmar que la publicación sea de tu cuenta.');
  return live;
}

async function checkedLive(itemId:string,seller:string) {
  const live = await ownLive(itemId,seller);
  if (live.status!=='active' || !Number.isSafeInteger(live.available_quantity) || live.available_quantity<=0 || live.variations?.length || live.sub_status?.length)
    throw new ChannelError('Solo se cambia el precio de publicaciones activas, con unidades y sin variantes.');
  const sale = await meliApi.salePrice(itemId);
  if (live.deal_ids?.length || (live.original_price!=null && live.original_price!==live.price) ||
      (sale.regular_amount!=null && sale.regular_amount!==sale.amount) ||
      sale.metadata?.promotion_id || sale.metadata?.promotion_type)
    throw new ChannelError('La publicación tiene una promoción. Revísala en Mercado Libre.');
  if (sale.currency_id!=='COP' || sale.amount!==live.price)
    throw new ChannelError('Mercado Libre la vende hoy a otro precio que el de la publicación. Revísala allá.');
  return live;
}

function logistics(live:Awaited<ReturnType<typeof checkedLive>>) {
  return JSON.stringify([live.category_id,live.listing_type_id,live.shipping?.mode,
    live.shipping?.logistic_type,live.shipping?.free_shipping]);
}

function localInputs(row:Listing) {
  const offer = offerOf(row);
  const product = row.product ?? row.combo;
  if (!product?.meliExport || offer.stock<=0) throw new ChannelError('Marca el repuesto para Mercado Libre y revisa que le queden unidades.');
  if (offer.cost==null || offer.cost<=0) throw new ChannelError('Falta el costo de compra del repuesto o de algo que trae el combo.');
  const composition = JSON.stringify(offer.components.sort((a,b)=>a.id.localeCompare(b.id)));
  return {cost:offer.cost,base:priceBasis(product.price,offer.cost),type:product.meliListingType,composition,name:offer.name};
}

async function calculate(itemId:string,seller:string,target:number,maxChange:number) {
  const row = await prisma.meliListing.findUniqueOrThrow({where:{meliItemId:itemId},include:listingInclude});
  const {cost,base,type,composition,name} = localInputs(row);
  const live = await checkedLive(itemId,seller);
  const category = live.category_id || row.meliCategoryId || '';
  const current = await officialPrice(base,type,category,live,live.price);
  const quote = await officialPrice(base,type,category,live,undefined,{cost,percent:target});
  if (quote.pricingKey!==current.pricingKey) throw new ChannelError('Los ajustes cambiaron mientras se calculaba. Calcula el precio otra vez.');
  const contribution = quote.net-cost;
  const proposal:PriceProposal = {itemId,name,current:live.price,price:quote.meliPrice,cost,base,
    fee:quote.fee,shipping:quote.shipping,operating:quote.operating,source:quote.freightSource,
    contribution,margin:100*contribution/quote.meliPrice,target,maxChange,category,type:quote.listingType,
    settings:quote.pricingKey,composition,logistics:logistics(live),
    change:100*(quote.meliPrice-live.price)/live.price,currentContribution:current.net-cost };
  return {proposal,quote,row};
}

export async function propose(itemId:string,sellerId:string,target:number,maxChange:number) {
  const {proposal,row} = await calculate(itemId,sellerId,target,maxChange);
  const blocked = validateChange(proposal);
  if (blocked) return {proposal,blocked};
  if (row.priceGuard) {
    const previous = await prisma.meliPriceReview.findUnique({where:{id:row.priceGuard}});
    if (previous?.status!=='applied' || previous.sellerId!==sellerId) throw new ChannelError('Comprueba primero el cambio anterior.');
  }
  await prisma.meliPriceReview.deleteMany({where:{sellerId,status:'proposed',createdAt:{lt:new Date(Date.now()-86400000)}}});
  const review = await prisma.meliPriceReview.create({data:{sellerId,itemId,proposal,previousGuard:row.priceGuard}});
  return {id:review.id,proposal,expiresAt:review.createdAt.getTime()+expiry};
}

const changed = 'Cambió la publicación, el costo o lo que cobra Mercado Libre. Calcula el precio otra vez.';
function equalProposal(a:PriceProposal,b:PriceProposal) {
  // JSONB can round the last bit of derived percentages. Compare their source amounts exactly.
  return (Object.keys(b) as (keyof PriceProposal)[]).every(k=>k==='margin' || k==='change' || a[k]===b[k]);
}

async function settle(id:string, itemId:string, price:number, status:string, guard:string|null, quote?:Prisma.InputJsonValue) {
  await prisma.$transaction(async tx=>{
    const updated = await tx.meliListing.updateMany({where:{meliItemId:itemId,priceGuard:id},
      data:{priceGuard:guard,meliPrice:price,quote:quote ?? Prisma.DbNull}});
    if (!updated.count) throw new ChannelError(changed);
    await tx.meliPriceReview.update({where:{id},data:{status}});
  });
}

export async function applyReview(id:string,sellerId:string) {
  const review = await prisma.meliPriceReview.findFirstOrThrow({where:{id,sellerId}});
  if (review.status!=='proposed' || Date.now()-review.createdAt.getTime()>=expiry)
    throw new ChannelError('Ese cálculo ya venció. Calcula el precio otra vez.');
  const prior = review.proposal as PriceProposal;
  const {itemId} = review;
  const {proposal,quote,row} = await calculate(itemId,sellerId,prior.target,prior.maxChange);
  if (validateChange(proposal) || !equalProposal(prior,proposal) || row.priceGuard!==review.previousGuard)
    throw new ChannelError(changed);
  // Fee and shipping lookups can take several seconds. Check again just before reserving the write.
  const live = await checkedLive(itemId,sellerId);
  if (live.price!==prior.current || logistics(live)!==prior.logistics || pricingKey(await getMeliConfig())!==prior.settings)
    throw new ChannelError(changed);
  // Reserve a single write. A timeout leaves the listing locked for read-only reconciliation.
  await prisma.$transaction(async tx=>{
    const latest = localInputs(await tx.meliListing.findUniqueOrThrow({where:{id:row.id},include:listingInclude}));
    if (latest.cost!==prior.cost || latest.base!==prior.base || latest.composition!==prior.composition ||
        latest.type!==(row.product ?? row.combo)?.meliListingType) throw new ChannelError(changed);
    const claim = await tx.meliPriceReview.updateMany({where:{id,sellerId,status:'proposed',
      createdAt:{gt:new Date(Date.now()-expiry)}},data:{status:'checking'}});
    if (!claim.count) throw new ChannelError(changed);
    const lock = await tx.meliListing.updateMany({where:{id:row.id,meliItemId:itemId,priceGuard:review.previousGuard,
      OR:[{priceBusyUntil:null},{priceBusyUntil:{lt:new Date()}}]},data:{priceGuard:id}});
    if (!lock.count) throw new ChannelError('Se están enviando cambios de esta publicación. Intenta en un momento.');
  });
  try {
    const response = await meliApi.updateItem(itemId,{price:prior.price});
    if (response.id!==itemId || response.price!==prior.price) throw new Error('Precio sin confirmar');
    await settle(id,itemId,prior.price,'applied',id,quote);
    return {status:'applied'};
  } catch(e) {
    if (e instanceof MeliApiError && [400,401,403,404,409,422,429].includes(e.status)) {
      await settle(id,itemId,prior.current,'rejected',review.previousGuard);
      throw new ChannelError('Mercado Libre no aceptó el precio. Revisa la publicación.');
    }
    throw new ChannelError('No sabemos si el precio cambió. Toca «Comprobar el precio».');
  }
}

export async function resolveReview(itemId:string,id:string,sellerId:string,release:boolean) {
  const review = await prisma.meliPriceReview.findFirstOrThrow({where:{itemId,id,sellerId}});
  const {price,current} = review.proposal as PriceProposal;
  if (release) {
    if (review.status!=='applied') throw new ChannelError('Comprueba primero el cambio pendiente.');
    await prisma.$transaction(async tx=>{
      const r = await tx.meliListing.updateMany({where:{meliItemId:itemId,priceGuard:id},data:{priceGuard:null}});
      if (!r.count) throw new ChannelError(changed);
      await tx.meliPriceReview.update({where:{id},data:{status:'released'}});
    });
    return {status:'released'};
  }
  if (review.status!=='checking' || Date.now()-review.updatedAt.getTime()<60000)
    throw new ChannelError('Espera un minuto y vuelve a comprobarlo.');
  const live = await ownLive(itemId,sellerId);
  if (!Number.isFinite(live.price) || live.price<=0) throw new ChannelError('Mercado Libre no respondió con un precio. Intenta otra vez.');
  const status = live.price===price ? 'applied' : live.price===current ? 'unchanged' : 'external';
  await settle(id,itemId,live.price,status,status==='applied'?id:review.previousGuard);
  return {status};
}
