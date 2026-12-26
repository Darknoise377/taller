import { NextResponse, type NextRequest } from 'next/server';
import { hasRole } from '@/config/adminMenu';
import { prisma } from '@/lib/prisma';
import { getRequestActorFromCookie } from '@/lib/security/auditDb';
import { refreshStorefront } from '@/lib/store/refreshStorefront';
import { changeOffer } from '../save';

type Context = { params: Promise<{ id: string }> };

async function answering(req: NextRequest, work: () => Promise<NextResponse>, failure: string) {
  const actor = await getRequestActorFromCookie(req);
  if (!actor || !hasRole(actor.role, 'ADMIN')) return NextResponse.json({ error: actor ? 'Tu usuario no puede cambiar las ofertas.' : 'No autorizado' }, { status: actor ? 403 : 401 });
  try {
    const answer = await work();
    if (answer.ok) refreshStorefront();
    return answer;
  } catch (error) {
    console.error(`[ofertas] ${failure}`, error);
    return NextResponse.json({ error: failure }, { status: 500 });
  }
}

export const PUT = async (req: NextRequest, { params }: Context) => answering(req, async () => changeOffer((await params).id, await req.json()), 'No se pudo guardar la oferta. Intenta otra vez.');

export const DELETE = async (req: NextRequest, { params }: Context) => answering(req, async () => {
  await prisma.flashSale.delete({ where: { id: (await params).id } });
  return NextResponse.json({ success: true });
}, 'No se pudo eliminar la oferta. Intenta otra vez.');
