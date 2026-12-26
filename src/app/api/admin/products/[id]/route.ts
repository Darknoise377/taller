import { NextResponse, type NextRequest } from 'next/server';
import { hasRole } from '@/config/adminMenu';
import { prisma } from '@/lib/prisma';
import { getRequestActorFromCookie } from '@/lib/security/auditDb';

/** Everything that the form of a part edits. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getRequestActorFromCookie(req);
  if (!actor || !hasRole(actor.role, 'ADMIN')) return NextResponse.json({ error: 'Tu usuario no puede editar repuestos.' }, { status: 403 });
  try {
    const found = await prisma.product.findUnique({ where: { id: (await params).id }, include: { meliListing: { select: { status: true, meliPermalink: true } } } });
    if (!found) return NextResponse.json({ error: 'Ese repuesto ya no existe.' }, { status: 404 });
    const { meliListing, ...product } = found;
    return NextResponse.json({ ...product, listing: meliListing && { status: meliListing.status, link: meliListing.meliPermalink } }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('No se pudo leer el repuesto:', error);
    return NextResponse.json({ error: 'No se pudo abrir el repuesto. Intenta otra vez.' }, { status: 500 });
  }
}
