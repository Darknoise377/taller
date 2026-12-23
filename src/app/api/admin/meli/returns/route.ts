import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { verifyAdminToken } from '@/lib/auth';
import { COOKIE_NAME } from '@/config/admin';
import { receiveReturn, returnBoard } from '@/lib/meli/returnService';
import { ReturnConflict } from '@/lib/meli/returns';

export async function POST(request:Request) {
  const headers={'Cache-Control':'private, no-store'};
  const error=(error:string,status:number)=>NextResponse.json({error},{status,headers});
  const token=(await cookies()).get(COOKIE_NAME)?.value;
  const actor=token && await verifyAdminToken(token).catch(()=>null);
  if (!actor || !actor.uid) return error('No autorizado',401);
  if (request.headers.get('content-type')?.split(';')[0].trim()!=='application/json') return error('Formato incorrecto',415);
  const input=await request.json().catch(()=>null);
  try {
    const result=input?.action==='board'?await returnBoard():await receiveReturn(input,actor.uid);
    return NextResponse.json(result,{headers});
  } catch(e) {
    if (e instanceof ZodError) return error('Verifica las cantidades, el motivo y la confirmación.',400);
    if (e instanceof ReturnConflict) return error(e.message,409);
    return error('Resultado sin confirmar. Actualiza el historial antes de intentar otra recepción.',500);
  }
}
