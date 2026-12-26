import { NextResponse } from 'next/server';
import { hasRole } from '@/config/adminMenu';
import type { PanelCodes, Used } from '@/lib/panel/codes';
import { prisma } from '@/lib/prisma';
import { getRequestActorFromCookie } from '@/lib/security/auditDb';

type Sum = { _count: number; _sum: { total: number | null; shippingCost: number | null } };

/** Every code and seller, with the paid orders that each one brought. */
export async function GET(req: Request) {
  const actor = await getRequestActorFromCookie(req);
  if (!actor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  const money = hasRole(actor.role, 'ADMIN');
  const used = (row?: Sum): Used => ({ orders: row?._count ?? 0, ...(money && { total: (row?._sum.total ?? 0) - (row?._sum.shippingCost ?? 0) }) });
  try {
    const paid = { status: { in: ['APPROVED' as const, 'SHIPPED' as const] } }, count = { _count: true, _sum: { total: true, shippingCost: true } } as const;
    const [promotions, sellers, byCode, bySeller] = await Promise.all([
      prisma.promotion.findMany({ orderBy: { code: 'asc' } }),
      prisma.seller.findMany({ select: { id: true, name: true, code: true }, orderBy: { name: 'asc' } }),
      prisma.order.groupBy({ by: ['promoCodeApplied'], where: { ...paid, promoCodeApplied: { not: null } }, ...count }),
      prisma.order.groupBy({ by: ['sellerId'], where: { ...paid, sellerId: { not: null } }, ...count }),
    ]);
    const codes = new Map(byCode.map((row) => [row.promoCodeApplied, row])), brought = new Map(bySeller.map((row) => [row.sellerId, row]));
    return NextResponse.json({
      promotions: promotions.map(({ id, code, description, discount, isActive, expiresAt, appliesTo, targetCategories, targetProductIds }) => ({
        id, code, description, discount, isActive, expiresAt: expiresAt && new Date(expiresAt).toISOString(), appliesTo: appliesTo as PanelCodes['promotions'][number]['appliesTo'], targetCategories, targetProductIds, ...used(codes.get(code)),
      })),
      sellers: sellers.map((seller) => ({ ...seller, ...used(brought.get(seller.id)) })),
    } satisfies PanelCodes, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[códigos] No se pudieron leer:', error);
    return NextResponse.json({ error: 'No se pudieron cargar los códigos. Intenta otra vez.' }, { status: 500 });
  }
}
