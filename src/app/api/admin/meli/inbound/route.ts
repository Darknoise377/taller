import { Prisma } from '@prisma/client';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { verifyAdminToken } from '@/lib/auth';
import { COOKIE_NAME } from '@/config/admin';
import { InboundConflict, saveInbound } from '@/lib/meli/inboundOrders';

export const maxDuration=30;

export async function POST(request:Request) {
  const error=(error:string,status:number)=>NextResponse.json({error},{status});
  const token=(await cookies()).get(COOKIE_NAME)?.value;
  const actor=token && await verifyAdminToken(token).catch(()=>null);
  if (!actor) return error('No autorizado',401);
  if (request.headers.get('content-type')?.split(';')[0].trim()!=='application/json') return error('Formato incorrecto',415);
  try {
    const result=await saveInbound(await request.json().catch(()=>null),actor.uid);
    return NextResponse.json(result,{headers:{'Cache-Control':'private, no-store'}});
  } catch(e) {
    if (e instanceof ZodError) return error('Verifica la fecha, las cantidades, los costos y la confirmación.',400);
    if (e instanceof InboundConflict) return error(e.message,409);
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code==='P2002')
      return error('Ya existe ese número de pedido para el proveedor. Revisa las compras registradas.',409);
    return error('Resultado sin confirmar. Actualiza el plan y revisa el historial del pedido antes de continuar.',500);
  }
}
