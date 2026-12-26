import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { meliApi, MeliApiError } from './client';
import { computeCompoundStock } from './sync';
import { approve, askedAbout, draft, listCatalog, ownItem, push, qualityScores, sheetDetails } from './listingSheet';
import { DESCRIPTION_LIMIT } from './listingText';
import { ChannelError, validateAnswer, type FitReport } from './editorial';
import { correctionBoard, linkListing, moveListing, publishMissing, replaceListing, sectionNeeds } from './corrections';

const id = z.string().min(1).max(100);
const itemId = z.string().regex(/^MCO\d+$/);
const key = z.string().regex(/^(product|combo):[\w-]{1,100}$/);
// What a person confirmed before a listing changes section or is published.
const choice = { key, categoryId:itemId, fields:z.record(z.string().regex(/^[A-Z0-9_]+$/),z.string().trim().max(2000)), confirm:z.literal(true) };
const offset = z.number().int().nonnegative().max(100000).default(0);
export const channelAction = z.discriminatedUnion('action', [
  z.object({ action:z.literal('catalog') }),
  z.object({ action:z.literal('sheet'), key }),
  z.object({ action:z.literal('draft'), key }),
  z.object({ action:z.literal('save'), key, version:z.number().int().min(0), categoryId:itemId,
    title:z.string().trim().min(1).max(200), description:z.string().trim().min(1).max(DESCRIPTION_LIMIT),
    attributes:z.record(z.string().regex(/^[A-Z0-9_]+$/),z.string().trim().max(2000)) }),
  z.object({ action:z.literal('push'), key, version:z.number().int().positive(), itemId, stamp:z.string().regex(/^[a-f0-9]{64}$/),
    changes:z.array(z.string().regex(/^[A-Za-z0-9_]+$/).max(100)).max(200), photos:z.array(z.string().url().max(2000)).max(30), confirm:z.literal(true) }),
  z.object({ action:z.literal('quality'), itemIds:z.array(itemId).min(1).max(10) }),
  z.object({ action:z.literal('asked'), itemId }),
  z.object({ action:z.literal('fit'), itemId }),
  z.object({ action:z.literal('accept'), itemId, catalogId:itemId.nullable(), confirm:z.literal(true) }),
  z.object({ action:z.literal('corrections') }),
  z.object({ action:z.literal('needs'), key, categoryId:itemId }),
  z.object({ action:z.literal('move'), ...choice }),
  z.object({ action:z.literal('publish'), ...choice }),
  z.object({ action:z.literal('replace'), itemId, ...choice }),
  z.object({ action:z.literal('link'), itemId, key, linkedTo:key.nullable(), current:itemId.nullable(), confirm:z.literal(true) }),
  z.object({ action:z.literal('questions'), status:z.enum(['UNANSWERED','ANSWERED']), offset }),
  z.object({ action:z.literal('answer'), questionId:id.regex(/^\d+$/), itemId, text:z.string().trim().min(1).max(2000), confirm:z.literal(true) }),
  z.object({ action:z.literal('reputation') }),
  z.object({ action:z.literal('ads'), advertiser:z.number().int().nonnegative().optional(), days:z.union([z.literal(7),z.literal(30)]),offset }),
  z.object({ action:z.literal('promotions'),offset }),
]);
type Input = z.infer<typeof channelAction>;

async function answer(input: Extract<Input,{action:'answer'}>, seller: string) {
  const {questionId,itemId,text} = input;
  const q = await meliApi.question(questionId);
  validateAnswer(q,seller,questionId,itemId,text);
  // Never replay an uncertain send while MeLi may still be processing the first request.
  await prisma.meliReplyGuard.deleteMany({where:{questionId,sent:false,createdAt:{lt:new Date(Date.now()-180000)}}});
  const guard = await prisma.meliReplyGuard.createMany({data:[{questionId}],skipDuplicates:true});
  if (!guard.count) throw new ChannelError('Esa pregunta ya tiene una respuesta. Actualiza la lista.');
  try {
    await meliApi.answer(q.id,text);
    await prisma.meliReplyGuard.update({where:{questionId},data:{sent:true}});
  } catch (e) {
    if (e instanceof MeliApiError && [400,401,403,404,422,429].includes(e.status)) {
      await prisma.meliReplyGuard.deleteMany({where:{questionId,sent:false}});
      throw e;
    }
    throw new ChannelError('No sabemos si la respuesta salió. Actualiza la lista y, si no está, inténtalo en tres minutos.');
  }
  return {ok:true};
}

/** `actorId` queda en la auditoría de los cambios que se envían a una publicación. */
export async function runChannel(input: Input, actorId?: string) {
  const account = await prisma.meliToken.findUnique({where:{id:1},select:{meliUserId:true,siteId:true}});
  const seller = account?.meliUserId;
  if (account?.siteId!=='MCO' || !seller || !/^\d+$/.test(seller)) throw new ChannelError('Conecta tu cuenta de Mercado Libre Colombia en Ajustes.');
  switch (input.action) {
    case 'catalog': return listCatalog();
    case 'sheet': return sheetDetails(input.key,seller);
    case 'save': return approve(input,seller);
    case 'draft': return draft(input.key,seller);
    case 'push': return push(input,seller,actorId);
    case 'quality': return qualityScores(input.itemIds);
    case 'asked': return askedAbout(input.itemId,seller);
    case 'corrections': return correctionBoard(seller);
    case 'needs': return sectionNeeds(input.key,input.categoryId,seller);
    case 'move': return moveListing(input.key,input,seller,actorId);
    case 'publish': return publishMissing(input.key,input);
    case 'replace': return replaceListing(input.key,input.itemId,input,seller,actorId);
    case 'link': return linkListing(input,seller,actorId);
    case 'fit':
    case 'accept': {
      const item = await ownItem(input.itemId,seller);
      const pending = item.tags?.includes('pending_compatibilities') ?? false;
      const catalogId = item.catalog_product_id ?? null;
      if (input.action === 'accept') {
        if (!pending || catalogId !== input.catalogId) throw new ChannelError('Las motos que propone Mercado Libre cambiaron. Actualiza y míralas otra vez.');
        const result = await meliApi.acceptFit(item.id);
        return {created:result?.created_compatibilities_count,failed:result?.failed_compatibilities?.length ?? 0};
      }
      const data = await meliApi.fit(item.id).catch(e=>{
        if (e instanceof MeliApiError && [400,404,422].includes(e.status)) return null;
        throw e;
      });
      return { pending,catalogId, itemId:item.id, available:!!data, universal:!!data?.universal?.length,
        incomplete:item.tags?.some(t=>['incomplete_compabilities','incomplete_compatibilities'].includes(t)) ?? false,
        products:Array.isArray(data?.products) ? data.products : [] } satisfies FitReport;
    }
    case 'questions': {
      const data = await meliApi.questions(seller,input.status,input.offset);
      const questions = data.questions.filter(q=>String(q.seller_id)===seller && q.status===input.status);
      const items = await prisma.meliListing.findMany({where:{meliItemId:{in:questions.map(q=>q.item_id)}},
        select:{meliItemId:true,product:{select:{name:true,stock:true}},combo:{select:{name:true,stock:true,isActive:true,items:{select:{quantity:true,productId:true,product:{select:{stock:true}}}}}}}});
      return {total:data.total,questions:questions.map(q=>{
        const row = items.find(r=>r.meliItemId===q.item_id);
        return {id:String(q.id),itemId:q.item_id,text:q.text,date:q.date_created,answer:q.answer?.text,
          title:row?.product?.name ?? row?.combo?.name,stock:row?.combo ? (row.combo.isActive ? computeCompoundStock(row.combo.stock,row.combo.items) : 0) : row?.product?.stock};
      })};
    }
    case 'answer': return answer(input,seller);
    case 'reputation': {
      const user = await meliApi.reputation(seller);
      if (String(user.id)!==seller || !user.seller_reputation) throw new ChannelError('Mercado Libre no dio la reputación de esta cuenta.');
      return user.seller_reputation;
    }
    case 'promotions': return meliApi.promotions(seller,input.offset);
    case 'ads': {
      const advertisers = (await meliApi.advertisers()).advertisers.filter(a=>a.site_id==='MCO');
      const advertiser = input.advertiser == null ? advertisers[0] : advertisers.find(a=>a.advertiser_id===input.advertiser);
      if (!advertiser) throw new ChannelError('Esta cuenta todavía no usa los anuncios de Mercado Libre.');
      const end = Date.now()-5*3600000;
      const day = (offset:number)=>new Date(end-offset*86400000).toISOString().slice(0,10);
      const from = day(input.days-1), to = day(0);
      const data = await meliApi.campaigns(advertiser.advertiser_id,from,to,input.offset);
      return {advertisers,advertiser:advertiser.advertiser_id,from,to,results:data.results,total:data.paging?.total};
    }
  }
}
