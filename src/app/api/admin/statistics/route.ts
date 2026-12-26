import { NextResponse } from 'next/server';
import { hasRole } from '@/config/adminMenu';
import { readDays } from '@/lib/panel/period';
import { statistics } from '@/lib/panel/statistics';
import { getRequestActorFromCookie } from '@/lib/security/auditDb';

const headers = { 'Cache-Control': 'private, no-store' };
const failure = (error: string, status: number) => NextResponse.json({ error }, { status, headers });

/** Sales, demand, stock and conversations of a period: `?dias=7|30|90|365`. */
export async function GET(request: Request) {
  const actor = await getRequestActorFromCookie(request);
  if (!actor) return failure('Tu sesión terminó. Vuelve a entrar al panel.', 401);
  if (!hasRole(actor.role, 'ADMIN')) return failure('Las estadísticas son para administradores.', 403);
  try {
    return NextResponse.json(await statistics(readDays(new URL(request.url).searchParams.get('dias'))), { headers });
  } catch (error) {
    console.error('Error al calcular las estadísticas:', error);
    return failure('No se pudieron calcular las estadísticas.', 500);
  }
}
