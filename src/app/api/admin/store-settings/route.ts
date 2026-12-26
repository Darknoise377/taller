import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { hasRole } from '@/config/adminMenu';
import { readShipping } from '@/lib/panel/shipping';
import { prisma } from '@/lib/prisma';
import { getRequestActorFromCookie } from '@/lib/security/auditDb';

/** Saves what shipping costs and the campaign of the season. */
export async function PUT(req: Request) {
  const actor = await getRequestActorFromCookie(req);
  if (!actor || !hasRole(actor.role, 'ADMIN')) return NextResponse.json({ error: actor ? 'Tu usuario no puede cambiar los envíos.' : 'No autorizado' }, { status: actor ? 403 : 401 });
  try {
    const read = readShipping((await req.json())?.shipping_rules ?? {});
    if ('error' in read) return NextResponse.json({ error: read.error }, { status: 400 });
    const shippingRules = read.data as object;
    await prisma.storeSettings.upsert({ where: { id: 1 }, create: { id: 1, shippingRules }, update: { shippingRules } });
    // Every page of the store is saved with these amounts.
    revalidatePath('/', 'layout');
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[envíos] No se pudieron guardar:', error);
    return NextResponse.json({ error: 'No se pudo guardar. Intenta otra vez.' }, { status: 500 });
  }
}
