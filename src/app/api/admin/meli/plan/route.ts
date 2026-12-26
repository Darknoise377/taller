import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { COOKIE_NAME } from '@/config/admin';
import { verifyAdminToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { ChannelError } from '@/lib/meli/editorial';
import { MeliApiError } from '@/lib/meli/client';
import { captureStock, stockHistory } from '@/lib/meli/stockCapture';
import { applyReview, planCatalog, propose, resolveReview } from '@/lib/meli/priceReview';

export const maxDuration = 120;
const itemId = z.string().regex(/^MCO\d+$/);
const id = z.string().uuid();
const action = z.discriminatedUnion('action',[
  z.object({action:z.literal('catalog')}),
  z.object({action:z.literal('history'),days:z.union([z.literal(7),z.literal(30),z.literal(90)])}),
  z.object({action:z.literal('capture'),confirm:z.literal(true)}),
  z.object({action:z.literal('propose'),itemId,target:z.number().min(0).max(60),maxChange:z.number().min(1).max(30)}),
  z.object({action:z.literal('apply'),id,confirm:z.literal(true)}),
  z.object({action:z.literal('verify'),id,itemId}),
  z.object({action:z.literal('release'),id,itemId,confirm:z.literal(true)}),
]);
export async function POST(req:Request) {
  const error = (error:string,status:number)=>NextResponse.json({error},{status});
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return error('No autorizado',401);
  try {await verifyAdminToken(token);} catch {return error('No autorizado',401);}
  if (!req.headers.get('content-type')?.startsWith('application/json')) return error('No se entendió lo que se envió. Actualiza la página.',415);
  const parsed = action.safeParse(await req.json().catch(()=>null));
  if (!parsed.success) return error('Revisa los valores que escribiste.',400);
  const input = parsed.data;
  try {
    const account = await prisma.meliToken.findUnique({where:{id:1},select:{meliUserId:true,siteId:true}});
    if (account?.siteId!=='MCO') return error('Conecta tu cuenta de Mercado Libre Colombia en Ajustes.',409);
    const seller = account.meliUserId;
    const data = input.action==='catalog' ? await planCatalog(seller)
      : input.action==='history' ? await stockHistory(seller,input.days)
      : input.action==='capture' ? await captureStock(seller)
      : input.action==='propose' ? await propose(input.itemId,seller,input.target,input.maxChange)
      : input.action==='apply' ? await applyReview(input.id,seller)
      : await resolveReview(input.itemId,input.id,seller,input.action==='release');
    return NextResponse.json(data,{headers:{'Cache-Control':'private, no-store'}});
  } catch(e) {
    if (input.action==='capture' || input.action==='history')
      return error('No se pudieron leer ni anotar las unidades por hora. Intenta otra vez.',503);
    if (e instanceof ChannelError) return error(e.message,409);
    if (e instanceof MeliApiError) return error('Mercado Libre no dejó calcular el precio. Conecta la cuenta otra vez en Ajustes.',422);
    return error('No sabemos si quedó hecho. Actualiza y mira el precio antes de repetir.',502);
  }
}
