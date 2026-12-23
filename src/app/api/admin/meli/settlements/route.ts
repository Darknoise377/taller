import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { verifyAdminToken } from '@/lib/auth';
import { COOKIE_NAME } from '@/config/admin';
import { ReleaseError } from '@/lib/meli/releases';
import { saveExplanation,consultReleases,settlementBoard,saveSettlements,SettlementConflict } from '@/lib/meli/settlementService';

export const maxDuration=90;

export async function POST(request:Request) {
  const headers={'Cache-Control':'private, no-store'};
  const error=(error:string,status:number)=>NextResponse.json({error},{status,headers});
  const token=(await cookies()).get(COOKIE_NAME)?.value;
  const actor=token && await verifyAdminToken(token).catch(()=>null);
  if (!actor || !actor.uid) return error('No autorizado',401);
  if (request.headers.get('content-type')?.split(';')[0].trim()!=='application/json') return error('Formato incorrecto',415);
  const input=await request.json().catch(()=>null);
  try {
    const result=input?.action==='board'?await settlementBoard():
      input?.action==='releases'?await consultReleases(input):
      input?.action==='explain'?await saveExplanation(input,actor.uid):await saveSettlements(input,actor.uid);
    return NextResponse.json(result,{headers});
  } catch(e) {
    if (e instanceof ZodError) return error('Verifica los montos, las referencias y el motivo.',400);
    if (e instanceof ReleaseError) return error(e.message,422);
    if (e instanceof SettlementConflict) return error(e.message,409);
    return error('Resultado sin confirmar. Actualiza la conciliación y revisa el historial antes de repetir.',500);
  }
}
