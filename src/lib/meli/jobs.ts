import { prisma } from '@/lib/prisma';
import { refreshShipments } from './dispatchService';
import { meliApi } from './client';
import { MeliApiError, explainError } from './errors';
import { mapApiStatusToDb } from './listingStatus';
import type { Notice } from './notices';
import { processMeliOrder, updateComboStockAndPrice, updateStockAndPrice } from './sync';
import type { Job } from '@prisma/client';

const ATTEMPTS = 6;
const MAX_WAITING = 300;

/** Guarda el aviso o adelanta el que ya espera por el mismo recurso. Devuelve false si la cola está llena. */
export async function queueNotice({ type, payload, same }: Notice) {
  const waiting = await prisma.job.updateMany({
    where: { type, status: 'PENDING', payload: same }, data: { nextAttemptAt: new Date() },
  });
  if (waiting.count) return true;
  // Anyone can post here, so the queue has a limit. Reconciliation still finds every order.
  if (await prisma.job.count({ where: { type: { startsWith: 'MELI_' }, status: 'PENDING' } }) >= MAX_WAITING) return false;
  await prisma.job.create({ data: { type, payload } });
  return true;
}

/** Ejecuta un trabajo. Si no había nada que hacer, devuelve el motivo. */
async function run(job: Job): Promise<string | void> {
  const data = job.payload as { orderId?: string; productId?: string; comboId?: string; resource?: string };
  const id = data.resource?.split('?')[0].split('/').filter(Boolean).pop();
  switch (job.type) {
    case 'MELI_ORDER_RETRY':
    case 'MELI_ORDERS_V2': {
      const orderId = data.orderId || id;
      if (!orderId || !/^\d+$/.test(orderId)) throw new Error('El aviso no dice de qué venta es');
      await processMeliOrder(orderId);
      return;
    }
    case 'MELI_SHIPMENTS': {
      if (!id || !/^\d+$/.test(id)) throw new Error('El aviso no dice de qué envío es');
      const orders = await prisma.meliOrder.findMany({ where: { shipmentId: id }, select: { meliOrderId: true } });
      if (!orders.length) {
        // The shipment often arrives before its order. If the order never comes, it is not a store sale.
        if (job.attempts + 1 >= ATTEMPTS) return 'El envío no es de una venta de esta cuenta';
        throw new Error('El envío llegó antes que su venta');
      }
      for (const o of orders) await processMeliOrder(o.meliOrderId);
      const account=await prisma.meliToken.findUnique({where:{id:1},select:{meliUserId:true,siteId:true}});
      if (account?.siteId==='MCO') {
        const result=await refreshShipments(account.meliUserId,[id]);
        if (result.failed) throw new Error('No se pudo consultar cómo va el envío');
      }
      return;
    }
    case 'MELI_ITEMS': {
      if (!id || !/^MCO\d+$/.test(id)) throw new Error('El aviso no dice de qué publicación es');
      if (!await prisma.meliListing.count({ where: { meliItemId: id } })) return 'La publicación no está unida a un repuesto de la tienda';
      const item = await meliApi.getItem(id);
      await prisma.meliListing.updateMany({ where: { meliItemId: id }, data: {
        status: mapApiStatusToDb(item.status),
        ...(item.status === 'active' && { pausedByStock: false }),
      } });
      return;
    }
    case 'MELI_STOCK':
      if (data.productId) await updateStockAndPrice(data.productId, false);
      else if (data.comboId) await updateComboStockAndPrice(data.comboId, false);
      else throw new Error('No se sabe a qué repuesto le cambiaron las unidades');
      return;
    default: throw new Error('Es un aviso que la tienda no usa');
  }
}

export async function drainMeliJobs(limit = 12) {
  const start = Date.now();
  let completed = 0;
  let errors = 0;
  for (let n = 0; n < limit && Date.now() - start < 30000; n++) {
    const now = new Date();
    const job = await prisma.job.findFirst({
      where: { type: { startsWith: 'MELI_' }, status: { in: ['PENDING', 'PROCESSING'] }, nextAttemptAt: { lte: now } },
      orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }],
    });
    if (!job) break;
    const owned = { id: job.id, attempts: job.attempts + 1, status: 'PROCESSING' as const };
    const claim = await prisma.job.updateMany({
      where: { id: job.id, attempts: job.attempts, status: job.status, nextAttemptAt: { lte: now } },
      data: { attempts: { increment: 1 }, status: 'PROCESSING', nextAttemptAt: new Date(Date.now() + 180000) },
    });
    if (!claim.count) continue;
    try {
      const note = await run(job);
      await prisma.job.updateMany({ where: owned, data: { status: 'COMPLETED', processedAt: new Date(), lastError: note ?? null } });
      completed++;
    } catch (error) {
      errors++;
      console.warn('[meli/jobs] ' + job.type + ' ' + job.id + ' failed:', error);
      // A resource MeLi does not find will not appear later: do not keep asking for an hour.
      const limit = error instanceof MeliApiError && error.status === 404 ? 3 : ATTEMPTS;
      await prisma.job.updateMany({ where: owned, data: {
        status: owned.attempts >= limit ? 'FAILED' : 'PENDING',
        lastError: explainError(error),
        nextAttemptAt: new Date(Date.now() + 60000 * 2 ** Math.min(job.attempts, 6)),
      } });
    }
  }
  return { completed, errors };
}
