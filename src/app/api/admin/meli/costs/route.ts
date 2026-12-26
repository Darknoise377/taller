import { Prisma } from '@prisma/client';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { verifyAdminToken } from '@/lib/auth';
import { COOKIE_NAME } from '@/config/admin';
import { applyCosts, CostConflict } from '@/lib/meli/applyCosts';

export async function POST(request:Request) {
  const error = (error:string,status:number)=>NextResponse.json({error},{status});
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  const actor = token && await verifyAdminToken(token).catch(()=>null);
  if (!actor) return error('No autorizado',401);
  if (request.headers.get('content-type')?.split(';')[0].trim()!=='application/json') return error('No se entendió lo que se envió. Actualiza la página.',415);
  try {
    const result = await applyCosts(await request.json().catch(()=>null),actor.uid);
    return NextResponse.json(result,{headers:{'Cache-Control':'private, no-store'}});
  } catch (e) {
    if (e instanceof ZodError) return error('Revisa los costos. Van en pesos, sin centavos.',400);
    if (e instanceof CostConflict) return error(e.message,409);
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code==='P2034')
      return error('Otra persona cambió esos costos. Actualiza y descarga el Excel de nuevo.',409);
    return error('No sabemos si los costos quedaron guardados. Actualiza y míralos antes de repetir.',500);
  }
}
