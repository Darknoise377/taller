import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { verifyAdminToken } from '@/lib/auth';
import { COOKIE_NAME } from '@/config/admin';
import { dispatchBatch } from '@/lib/meli/dispatch';
import { DispatchError, dispatchBoard, labelPDF, refreshShipments } from '@/lib/meli/dispatchService';

export const maxDuration=120;
const ids=z.array(z.string().regex(/^\d{1,24}$/)).min(1).max(dispatchBatch).refine(values=>new Set(values).size===values.length);
const request=z.discriminatedUnion('action',[
  z.object({action:z.literal('board')}).strict(),
  z.object({action:z.literal('refresh'),ids}).strict(),
  z.object({action:z.literal('labels'),ids}).strict(),
]);
export async function POST(req:Request) {
  const headers={'Cache-Control':'private, no-store'};
  const error=(error:string,status:number)=>NextResponse.json({error},{status,headers});
  const token=(await cookies()).get(COOKIE_NAME)?.value;
  if (!token || !await verifyAdminToken(token).catch(()=>null)) return error('No autorizado',401);
  if (req.headers.get('content-type')?.split(';')[0].trim()!=='application/json') return error('Formato incorrecto',415);
  const parsed=request.safeParse(await req.json().catch(()=>null));
  if (!parsed.success) return error('Revisa los envíos seleccionados.',400);
  try {
    const account=await prisma.meliToken.findUnique({where:{id:1},select:{siteId:true,meliUserId:true}});
    if (account?.siteId!=='MCO') return error('Conecta una cuenta de Colombia.',409);
    const seller=account.meliUserId;
    const input=parsed.data;
    if (input.action==='labels') {
      const pdf=await labelPDF(seller,input.ids);
      return new Response(pdf,{headers:{...headers,'Content-Type':'application/pdf',
        'Content-Disposition':'attachment; filename="etiquetas-meli.pdf"','X-Content-Type-Options':'nosniff'}});
    }
    const result=input.action==='board'?await dispatchBoard(seller):await refreshShipments(seller,input.ids);
    return NextResponse.json(result,{headers});
  } catch (e) {
    if (e instanceof DispatchError) return error(e.message,409);
    return error('No se pudo completar la consulta de despachos. Verifica la conexión y los permisos.',502);
  }
}
