import { prisma } from '@/lib/prisma';
import { meliApi } from './client';

// Enqueue before advancing the watermark. Overlap protects against late updates.
export async function reconcileOrders() {
  const config = await prisma.meliConfig.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  const me = await meliApi.getMe();
  const to = new Date();
  const from = new Date((config.ordersThrough?.getTime() ?? to.getTime() - 48 * 3600000) - 60000);
  let offset = 0;
  const ids = new Set<string>();
  for (;;) {
    const page = await meliApi.searchOrders(me.id, 50, offset, from.toISOString(), to.toISOString());
    for (const order of page.results) ids.add(String(order.id));
    offset += page.results.length;
    if (offset >= page.paging.total) break;
    if (!page.results.length) throw new Error('Mercado Libre no entregó todas las ventas. Intenta otra vez');
  }
  const synced = await prisma.$transaction(async tx => {
    const changed = await tx.meliConfig.updateMany({
      where: { id: 1, ordersThrough: config.ordersThrough }, data: { ordersThrough: to },
    });
    if (!changed.count || !ids.size) return 0;
    const active = await tx.job.findMany({ where: { type: 'MELI_ORDERS_V2', status: 'PENDING' }, select: { payload: true } });
    for (const task of active) ids.delete(String((task.payload as { orderId?: string }).orderId));
    return (await tx.job.createMany({ data: Array.from(ids, orderId => ({ type: 'MELI_ORDERS_V2', payload: { orderId } })) })).count;
  });
  return synced;
}
