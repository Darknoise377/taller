import { OrderStatus, PaymentMethod } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { fetchWompiTransaction, findWompiAttempts, mapWompiStatusToOrderStatus } from '@/lib/payments/wompi';
import { releaseOrderStock } from '@/lib/orders/restoreStock';
import { applyWompiPayment } from '@/lib/orders/wompiPayment';

const { APPROVED, CANCELLED, DECLINED, PENDING } = OrderStatus;

/** An order takes its units from the shelf when it is created. If nobody starts to pay it, they go back on sale after this. The purchase page and the order email say it too. */
const HOLD_HOURS = 1;

const DEFAULT_EXPIRE_HOURS = 48;

/** How long an order waits when it holds no units (the panel's payment links), its payment is on its way, like cash at a bank agent, or Wompi does not say. */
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

/** Cancels the Wompi orders that nobody paid in time and puts their units back on sale. They can still be paid later, while there are units. */
export async function expireStalePendingWompiOrders(
  now: Date = new Date(),
): Promise<ExpirePendingOrdersResult> {
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 60 * 60 * 1000);
  const limit = hoursAgo(getPendingWompiExpireHours());

  const stale = await prisma.order.findMany({
    where: {
      status: PENDING,
      paymentMethod: PaymentMethod.WOMPI,
      OR: [{ createdAt: { lt: limit } }, { createdAt: { lt: hoursAgo(HOLD_HOURS) }, stockRestoredAt: null }],
    },
    select: { id: true, referenceCode: true, transactionId: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
    take: 200,
  });

  const referenceCodes: string[] = [];

  for (const order of stale) {
    // Wompi has the last word: the notice of a payment may be lost, and one that is still open sends none.
    const attempts = await findWompiAttempts(order.referenceCode);
    const [decisive] = [APPROVED, PENDING, DECLINED].flatMap((status) => (attempts ?? []).filter((attempt) => mapWompiStatusToOrderStatus(attempt.status) === status));
    const id = decisive?.id ?? order.transactionId;
    const payment = id ? await fetchWompiTransaction(id) : null;
    const result = payment?.reference === order.referenceCode ? await applyWompiPayment(payment, payment) : null;
    if (result === 'APPROVED' || result === 'DECLINED') continue;

    const undecided = !attempts || result === 'PENDING' || (id && !payment);
    if (undecided && order.createdAt >= limit) continue;

    const expired = await prisma.$transaction(async (tx) => {
      // It may have been paid since the list was read.
      const { count } = await tx.order.updateMany({
        where: { id: order.id, status: PENDING },
        data: { status: CANCELLED },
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
