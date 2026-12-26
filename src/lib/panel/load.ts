import { prisma } from '@/lib/prisma';
import { channelSales, webSales, type ChannelOrder, type ComboContents, type Linked } from './sales';

/** What the screens read of each part. */
export const PART = { id: true, name: true, stock: true, price: true, cost: true, brand: true, createdAt: true } as const;

/** The sales of both channels since a moment, the newest first, and what is needed to count their parts. */
export async function loadSales(since: number) {
  // An order of Mercado Libre is written here after its sale, never before: its own date is checked at the end.
  const createdAt = { gte: new Date(since) };
  const [orders, channelOrders, listings, combos] = await Promise.all([
    prisma.order.findMany({
      where: { status: { in: ['APPROVED', 'SHIPPED'] }, paymentMethod: { not: 'MERCADO_LIBRE' }, createdAt },
      select: {
        id: true, referenceCode: true, status: true, paymentMethod: true, total: true, shippingCost: true, createdAt: true,
        products: { select: { productId: true, quantity: true, unitPrice: true, product: { select: { name: true, cost: true } } } },
        orderCombos: { select: { comboId: true, quantity: true, unitPrice: true, combo: { select: { name: true } } } },
      },
    }),
    prisma.meliOrder.findMany({
      where: { createdAt },
      select: { meliOrderId: true, status: true, rawPayload: true, realCommission: true, realShippingCost: true, shipmentId: true, purchaseCost: true, operatingCost: true },
    }),
    prisma.meliListing.findMany({ select: { meliItemId: true, status: true, product: { select: { id: true, name: true, cost: true } }, combo: { select: { id: true, name: true } } } }),
    prisma.combo.findMany({ select: { id: true, items: { select: { productId: true, quantity: true } } } }),
  ]);
  const links = new Map(listings.flatMap(({ meliItemId, product, combo }): [string, Linked][] =>
    product ? [[meliItemId, { kind: 'product', ...product }]] : combo ? [[meliItemId, { kind: 'combo', ...combo, cost: null }]] : []));
  const contents: ComboContents = new Map(combos.map(({ id, items }) => [id, items]));
  const sales = [...webSales(orders), ...channelSales(channelOrders as unknown as ChannelOrder[], links)].filter(({ time }) => time >= since).sort((a, b) => b.time - a.time);
  return { sales, contents, listings };
}

/** Times that each page of the store was opened between two moments. */
export async function loadViews(since: number, until?: number) {
  const rows = await prisma.pageView.groupBy({ by: ['path'], where: { createdAt: { gte: new Date(since), ...(until && { lt: new Date(until) }) } }, _count: { path: true } });
  return rows.map(({ path, _count }) => ({ path, count: _count?.path ?? 0 }));
}
