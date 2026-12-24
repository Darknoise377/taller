import { OrderStatus, PaymentMethod } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { fetchWompiTransaction } from '@/lib/payments/wompi';
import { releaseOrderStock } from '@/lib/orders/restoreStock';
import { applyWompiPayment } from '@/lib/orders/wompiPayment';

const DEFAULT_EXPIRE_HOURS = 48;

export function getPendingWompiExpireHours(): number {
  const raw = process.env.PENDING_WOMPI_ORDER_EXPIRE_HOURS;
  const parsed = raw ? Number(raw) : DEFAULT_EXPIRE_HOURS;
  if (!Number.isFinite(parsed) || parsed < 1) {
    return DEFAULT_EXPIRE_HOURS;
  }
  return Math.min(parsed, 24 * 14);
}

export type ExpirePendingOrdersResult = {
  scanned: number;
  expired: number;
  referenceCodes: string[];
};

/**
 * Cancels unpaid Wompi orders past TTL and returns their stock.
 * Does not touch APPROVED / SHIPPED / contraentrega.
 */
export async function expireStalePendingWompiOrders(
  now: Date = new Date(),
): Promise<ExpirePendingOrdersResult> {
  const hours = getPendingWompiExpireHours();
  const cutoff = new Date(now.getTime() - hours * 60 * 60 * 1000);

  const stale = await prisma.order.findMany({
    where: {
      status: OrderStatus.PENDING,
      paymentMethod: PaymentMethod.WOMPI,
      createdAt: { lt: cutoff },
    },
    select: { id: true, referenceCode: true, transactionId: true },
    orderBy: { createdAt: 'asc' },
    take: 200,
  });

  const referenceCodes: string[] = [];

  for (const order of stale) {
    // The buyer started a payment and its notice may have been lost: Wompi has the last word.
    if (order.transactionId) {
      const payment = await fetchWompiTransaction(order.transactionId);
      const result = payment?.reference === order.referenceCode ? await applyWompiPayment(payment, payment) : null;
      if (result === 'APPROVED' || result === 'DECLINED') continue;
    }

    const expired = await prisma.$transaction(async (tx) => {
      // It may have been paid since the list was read.
      const { count } = await tx.order.updateMany({
        where: { id: order.id, status: OrderStatus.PENDING },
        data: { status: OrderStatus.CANCELLED },
      });
      if (count) await releaseOrderStock(order.id, tx);
      return count > 0;
    });
    if (expired) referenceCodes.push(order.referenceCode);
  }

  return {
    scanned: stale.length,
    expired: referenceCodes.length,
    referenceCodes,
  };
}
