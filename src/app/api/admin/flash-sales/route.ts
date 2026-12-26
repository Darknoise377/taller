import { NextResponse, type NextRequest } from 'next/server';
import { hasRole } from '@/config/adminMenu';
import { prisma } from '@/lib/prisma';
import { getRequestActorFromCookie } from '@/lib/security/auditDb';
import { refreshStorefront } from '@/lib/store/refreshStorefront';
import { createOffer } from './save';

const refused = async (req: NextRequest) => {
  const actor = await getRequestActorFromCookie(req);
  return actor && hasRole(actor.role, 'ADMIN') ? undefined : NextResponse.json({ error: actor ? 'Tu usuario no puede ver las ofertas.' : 'No autorizado' }, { status: actor ? 403 : 401 });
};

/** Every offer, also the finished ones. */
export async function GET(req: NextRequest) {
  const no = await refused(req);
  if (no) return no;
  try {
    return NextResponse.json(await prisma.flashSale.findMany({ orderBy: { createdAt: 'desc' }, include: { products: { select: { productId: true, targetPrice: true } } } }), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[ofertas] No se pudieron leer:', error);
    return NextResponse.json({ error: 'No se pudieron cargar las ofertas. Intenta otra vez.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const no = await refused(req);
  if (no) return no;
  try {
    const answer = await createOffer(await req.json());
    if (answer.ok) refreshStorefront();
    return answer;
  } catch (error) {
    console.error('[ofertas] No se pudo crear:', error);
    return NextResponse.json({ error: 'No se pudo crear la oferta. Intenta otra vez.' }, { status: 500 });
  }
}
