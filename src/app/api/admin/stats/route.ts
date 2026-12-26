import { NextResponse } from 'next/server';
import { homePanel } from '@/lib/panel/home';
import { prisma } from '@/lib/prisma';
import { getRequestActorFromCookie } from '@/lib/security/auditDb';

const headers = { 'Cache-Control': 'private, no-store' };
const failure = (error: string, status: number) => NextResponse.json({ error }, { status, headers });

/** The first page of the panel. With `?view=badges`, only the orders of the store that wait for somebody. */
export async function GET(request: Request) {
  const actor = await getRequestActorFromCookie(request);
  if (!actor) return failure('Tu sesión terminó. Vuelve a entrar al panel.', 401);
  try {
    if (new URL(request.url).searchParams.get('view') !== 'badges') return NextResponse.json(await homePanel(actor.role), { headers });
    const orders = await prisma.order.count({ where: { status: { in: ['PENDING', 'APPROVED'] }, paymentMethod: { not: 'MERCADO_LIBRE' } } });
    return NextResponse.json({ orders }, { headers });
  } catch (error) {
    console.error('Error al cargar el inicio del panel:', error);
    return failure('No se pudo cargar el inicio del panel.', 500);
  }
}
