import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyAdminToken } from '@/lib/auth';
import { COOKIE_NAME } from '@/config/admin';
import { prisma } from '@/lib/prisma';
import type { MeliOrderRow } from '@/app/admin/meli/types';
import { allocateShipping } from '@/lib/meli/shippingAllocation';
import { packOrders } from '@/lib/meli/packOrders';
import { orderCatalogBase } from '@/lib/meli/orderAmounts';
import { reconcileOrders } from '@/lib/meli/reconcile';
import { drainMeliJobs } from '@/lib/meli/jobs';
import { refreshMeliOrderCosts } from '@/lib/meli/sync';

async function requireAdmin() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return false;
  try {
    await verifyAdminToken(token);
    return true;
  } catch {
    return false;
  }
}

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }

  try {
    const orders = await prisma.meliOrder.findMany({
      orderBy: { createdAt: 'desc' },

      select: {
        id: true,
        meliOrderId: true,
        status: true,
        rawPayload: true,
        createdAt: true,
        realCommission: true,
        shipmentId: true, stockState: true, stockSnapshot: true, operatingCost: true, purchaseCost: true,
        realShippingCost: true,
      },
    });

    // Map meliItemId -> product.basePrice for each order's items
    const meliItemIds = new Set<string>();
    for (const o of orders) {
      const payload = o.rawPayload as Record<string, unknown> | null;
      const items = payload?.order_items as Array<{ item?: { id?: string } }> | undefined;
      if (items) {
        for (const item of items) {
          if (item?.item?.id) meliItemIds.add(String(item.item.id));
        }
      }
    }

    const basePriceMap = new Map<string, number>();
    if (meliItemIds.size > 0) {
      const listings = await prisma.meliListing.findMany({
        where: { meliItemId: { in: [...meliItemIds] } },
        select: {
          meliItemId: true,
          product: { select: { price: true } },
          combo: { select: { price: true } },
        },
      });
      for (const l of listings) {
        const price = l.product?.price ?? l.combo?.price;
        if (price != null) basePriceMap.set(l.meliItemId, price);
      }
    }

    const typedOrders = orders.map(order => ({ ...order, rawPayload: order.rawPayload as MeliOrderRow['rawPayload'] }));

    const ordersWithBasePrice = typedOrders.map(order => ({
      ...order,
      basePrice: orderCatalogBase(order.rawPayload?.order_items, basePriceMap),
    }));

    // Backfill acotado: para órdenes ya guardadas antes de trackear costos reales,
    // reprocesarlas (idempotente) para calcular comisión/envío reales.
    // Se espera (no fire-and-forget) porque en serverless (Vercel) el proceso puede
    // terminar apenas se responde, matando cualquier promesa en segundo plano.
    const pending = ordersWithBasePrice.filter(
      (o) => o.status === 'paid' && (o.realCommission == null || (o.shipmentId && o.realShippingCost == null)),
    ).slice(0, 10);
    if (pending.length > 0) {
      await Promise.all(
        pending.map((o) =>
          refreshMeliOrderCosts(o.meliOrderId).catch((err) => {
            console.warn(`[meli/orders] Backfill de costos reales falló para ${o.meliOrderId}:`, err);
          }),
        ),
      );
      // Releer solo las filas backfilleadas para devolver los valores frescos
      const refreshed = await prisma.meliOrder.findMany({
        where: { meliOrderId: { in: pending.map((o) => o.meliOrderId) } },
        select: { meliOrderId: true, realCommission: true, realShippingCost: true },
      });
      const refreshedMap = new Map(refreshed.map((r) => [r.meliOrderId, r]));
      for (const o of ordersWithBasePrice) {
        const fresh = refreshedMap.get(o.meliOrderId);
        if (fresh) {
          o.realCommission = fresh.realCommission;
          o.realShippingCost = fresh.realShippingCost;
        }
      }
    }

    const allocated = allocateShipping(ordersWithBasePrice, await packOrders(ordersWithBasePrice));
    return NextResponse.json({ orders: ordersWithBasePrice.map(row => ({
      ...row, allocatedShipping: allocated.get(row.meliOrderId),
    })) });
  } catch (err) {
    console.error('[meli/orders]', err);
    return NextResponse.json({ error: 'No se pudieron leer las ventas. Intenta otra vez.' }, { status: 500 });
  }
}

/** POST /api/admin/meli/orders — fetch recent orders from MeLi API and save missing ones */
export async function POST() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }

  try {
    const synced = await reconcileOrders();
    const jobs = await drainMeliJobs(50);
    return NextResponse.json({ synced, completed: jobs.completed, errors: jobs.errors });
  } catch (err) {
    console.error('[meli/orders/sync]', err);
    return NextResponse.json({ error: 'No se pudieron traer las ventas de Mercado Libre. Intenta otra vez.' }, { status: 500 });
  }
}