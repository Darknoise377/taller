import { NextResponse, type NextRequest } from 'next/server';
import { hasRole } from '@/config/adminMenu';
import type { CatalogueItem } from '@/lib/panel/catalogue';
import { loadSales } from '@/lib/panel/load';
import { quarterStart } from '@/lib/panel/period';
import { partsSold } from '@/lib/panel/sales';
import { prisma } from '@/lib/prisma';
import { getRequestActorFromCookie } from '@/lib/security/auditDb';

/** What the list of the panel shows, without the texts and photos that only the form needs. */
async function listed(owner: boolean): Promise<CatalogueItem[]> {
  const [products, sales] = await Promise.all([
    prisma.product.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, slug: true, name: true, brand: true, sku: true, category: true, imageUrl: true, price: true, stock: true, tags: true, sizes: true, createdAt: true,
        cost: true, meliListing: { select: { status: true, meliPermalink: true } },
      },
    }),
    owner ? loadSales(quarterStart(Date.now())) : null,
  ]);
  const units = sales && partsSold(sales.sales, sales.contents).units;
  return products.map(({ cost, meliListing, createdAt, ...item }) => ({
    ...item, createdAt: createdAt.toISOString(),
    ...(units && { cost, sold: units.get(item.id) ?? 0, listing: meliListing && { status: meliListing.status, link: meliListing.meliPermalink } }),
  }));
}

export async function GET(req: NextRequest) {
  const actor = await getRequestActorFromCookie(req);
  if (!actor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  try {
    return NextResponse.json(await listed(hasRole(actor.role, 'ADMIN')), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Error al obtener productos (admin):', error);
    return NextResponse.json({ error: 'No se pudieron leer los repuestos.' }, { status: 500 });
  }
}
