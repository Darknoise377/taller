import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { COOKIE_NAME } from '@/config/admin';
import { verifyAdminToken } from '@/lib/auth';
import { channelAction, runChannel } from '@/lib/meli/channel';
import { MeliApiError } from '@/lib/meli/client';
import { explainError } from '@/lib/meli/errors';
import { ChannelError } from '@/lib/meli/editorial';

// Sending a sheet can take several calls to MeLi in a row.
export const maxDuration = 120;

export async function POST(req: Request) {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  const error = (error: string, status: number) => NextResponse.json({error},{status});
  if (!token) return error('No autorizado',401);
  const admin = await verifyAdminToken(token).catch(()=>null);
  if (!admin) return error('No autorizado',401);
  if (!req.headers.get('content-type')?.startsWith('application/json')) return error('Formato inválido',415);
  const parsed = channelAction.safeParse(await req.json().catch(()=>null));
  if (!parsed.success) return error('Revisa los campos y el identificador de la operación.',400);
  try {
    return NextResponse.json(await runChannel(parsed.data,admin.uid),{headers:{'Cache-Control':'private, no-store'}});
  } catch (e) {
    if (e instanceof ChannelError) return error(e.message,422);
    if (e instanceof MeliApiError) {
      if (e.status===401 || e.status===403) return error('Verifica la conexión y los permisos de la aplicación para esta función.',403);
      if (e.status===429) return error('Se alcanzó el límite de consultas. Espera un momento.',429);
      if (e.status===404) return error('Recurso no disponible para esta cuenta o publicación.',404);
      if (e.status>=400 && e.status<500) return error(explainError(e),422);
    }
    if (e instanceof Error && 'code' in e && e.code==='P2002') return error('La ficha ya se guardó. Vuelve a cargarla.',409);
    return error('No se pudo confirmar la operación. Actualiza los datos antes de reintentar.',502);
  }
}
