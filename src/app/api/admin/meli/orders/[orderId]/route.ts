import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyAdminToken } from '@/lib/auth';
import { COOKIE_NAME } from '@/config/admin';
import { prisma } from '@/lib/prisma';
import { meliApi, type MeliShipmentResponse } from '@/lib/meli/client';
import { printableShipment } from '@/lib/meli/dispatch';
import { validateShipment } from '@/lib/meli/dispatchService';
import { allocateShipping } from '@/lib/meli/shippingAllocation';
import { packOrders } from '@/lib/meli/packOrders';
import type { MeliOrderRow, MeliOrderItem } from '@/app/admin/meli/types';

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

interface RouteParams {
  params: Promise<{ orderId: string }>;
}

export async function GET(_req: Request, { params }: RouteParams) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }

  const { orderId } = await params;
  if (!orderId) {
    return NextResponse.json({ error: 'Falta el número de la venta.' }, { status: 400 });
  }

  try {
    const order = await prisma.meliOrder.findUnique({
      where: { meliOrderId: orderId },
      include: {
        order: {
          select: {
            id: true,
            status: true,
            total: true,
            customerName: true,
            customerEmail: true,
            phone: true,
            address: true,
            city: true,
            department: true,
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json({ error: 'No encontramos esa venta.' }, { status: 404 });
    }

    const payload = (order.rawPayload || {}) as Record<string, unknown>;
    const account=await prisma.meliToken.findUnique({where:{id:1},select:{meliUserId:true,siteId:true}});
    const seller=(payload.seller as {id?:number|string}|undefined)?.id;
    const own=account?.siteId==='MCO' && String(seller)===account.meliUserId && payload.currency_id==='COP';
    if (account && seller!=null && String(seller)!==account.meliUserId)
      return NextResponse.json({error:'Esa venta es de otra cuenta de Mercado Libre.'},{status:403});
    const shippingObj = payload?.shipping as { id?: number | string; receiver_address?: unknown } | undefined;
    const shipmentId = order.shipmentId || shippingObj?.id;

    let shipmentDetails: MeliShipmentResponse | null = null;
    if (own && shipmentId && /^\d+$/.test(String(shipmentId)) && String(shippingObj?.id)===String(shipmentId)) {
      try {
        const live=await meliApi.getShipment(String(shipmentId));
        validateShipment(live,String(shipmentId),account.meliUserId);
        shipmentDetails=live;
      } catch {
        // Keep the local order available if MeLi cannot confirm its shipment.
      }
    }

    // Enrich order items with local product info (images, stock, base cost)
    const rawItems = (payload?.order_items || []) as Array<MeliOrderItem & {
      localProduct?: unknown;
      localCombo?: unknown;
    }>;
    const enrichedItems: typeof rawItems = [];

    for (const item of rawItems) {
      const meliItemId = item?.item?.id;
      let localProduct: unknown = null;
      let localCombo: unknown = null;

      if (meliItemId) {
        const listing = await prisma.meliListing.findFirst({
          where: { meliItemId: String(meliItemId) },
          include: {
            product: {
              select: {
                id: true,
                name: true,
                images: true,
                price: true,
                cost: true,
                stock: true,
                sku: true,
              },
            },
            combo: {
              select: {
                id: true,
                name: true,
                imageUrl: true,
                price: true,
                stock: true,
              },
            },
          },
        });

        if (listing?.product) localProduct = listing.product;
        if (listing?.combo) localCombo = listing.combo;
      }

      enrichedItems.push({
        ...item,
        localProduct,
        localCombo,
      });
    }

    const group = order.shipmentId ? await prisma.meliOrder.findMany({
      where: { shipmentId: order.shipmentId },
      select: { meliOrderId: true, status: true, stockState: true, shipmentId: true, realShippingCost: true, rawPayload: true, createdAt: true },
    }) : [order];
    const printableGroup=group.every(row=>{
      const info=row.rawPayload as MeliOrderRow['rawPayload'];
      return row.status==='paid' && !info?.payments?.some(p=>p.status==='refunded' || (p.transaction_amount_refunded??0)>0)
        && ['debited','counted','historical'].includes(row.stockState);
    });
    const rows = group.map(row => ({ ...row, basePrice: null, rawPayload: row.rawPayload as MeliOrderRow['rawPayload'] }));
    const allocated = allocateShipping(rows, await packOrders(rows));
    return NextResponse.json({
      order: {
        allocatedShipping: allocated.get(order.meliOrderId),
        id: order.id,
        meliOrderId: order.meliOrderId,
        status: order.status,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
        realCommission: order.realCommission,
        realShippingCost: order.realShippingCost,
        purchaseCost: order.purchaseCost,
        operatingCost: order.operatingCost,
        rawPayload: {
          ...payload,
          order_items: enrichedItems,
        },
        shipment: shipmentDetails,
        labelShipmentId:shipmentDetails && printableShipment(shipmentDetails) && printableGroup && order.shipmentId
          ? String(shipmentId):null,
        linkedStoreOrder: order.order,
      },
    });
  } catch (err) {
    console.error(`[meli/orders/${orderId}] Error al cargar detalle:`, err);
    return NextResponse.json(
      { error: 'No se pudo abrir la venta. Intenta otra vez.' },
      { status: 500 },
    );
  }
}
