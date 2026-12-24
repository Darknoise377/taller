import { OrderStatus, type PaymentMethod, type Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { orderForEmail, sendOrderCreatedEmail, sendOrderStatusChangedEmail, sendPaymentNotice } from '@/lib/email/orderEmails';
import { mapWompiStatusToOrderStatus, type WompiTransaction } from '@/lib/payments/wompi';
import { holdOrderStock, OrderChangedError, releaseOrderStock } from '@/lib/orders/restoreStock';

const { APPROVED, CANCELLED, DECLINED, PENDING, SHIPPED } = OrderStatus;

/** What the buyer is told about a payment, or why it could not be applied. */
export type WompiPaymentResult = 'APPROVED' | 'DECLINED' | 'PENDING' | 'UNKNOWN_ORDER' | 'MISMATCH';

/** A paid order only moves forward: the notice of another attempt never takes it back. */
export function isPaidOrder(status: OrderStatus): boolean {
  return status === APPROVED || status === SHIPPED;
}

/** Whether the buyer is offered to pay. Not twice: with a known payment, a pending order waits for it and a cancelled one may be a refund. */
export function canStillBePaid(order: { status: OrderStatus; paymentMethod: PaymentMethod; transactionId: string | null }): boolean {
  if (order.paymentMethod !== 'WOMPI') return false;
  return order.status === DECLINED || (!order.transactionId && (order.status === PENDING || order.status === CANCELLED));
}

/** The payment is already saved when an email goes out: a failure here must not undo or repeat it. */
const deliver = (email: Promise<void>) => email.catch((error) => console.error('[Wompi] Un correo no salió:', error));

/**
 * Applies what Wompi says about a payment to the order it names. Everything that learns about a payment ends here:
 * Wompi's notice, the buyer coming back to the store and the job that expires orders.
 *
 * Wompi keeps the reference when the buyer tries again, so a rejected or expired order can still be paid.
 * @param received what is kept with the order as proof
 */
export async function applyWompiPayment(payment: WompiTransaction, received: object): Promise<WompiPaymentResult> {
  const incoming = mapWompiStatusToOrderStatus(payment.status);

  // Another notice can change the order between reading and writing it: then it is read again.
  for (let attempt = 1; ; attempt += 1) {
    const order = await prisma.order.findUnique({
      where: { referenceCode: payment.reference },
      include: { products: { include: { product: { select: { name: true } } } }, orderCombos: { include: { combo: { select: { name: true } } } } },
    });
    if (!order) return 'UNKNOWN_ORDER';

    const expectedCents = Math.round(Number(order.total) * 100);
    if (payment.currency !== order.currency || payment.amount_in_cents !== expectedCents) {
      if (incoming === APPROVED) {
        await deliver(sendPaymentNotice(order.referenceCode, 'Pago que no coincide',
          `Wompi confirmó el pago ${payment.id} por ${(payment.amount_in_cents ?? 0) / 100} ${payment.currency}, pero el pedido vale ${order.total} ${order.currency}. El pedido no se marcó como pagado: revisa el pago en Wompi.`));
      }
      return 'MISMATCH';
    }

    if (isPaidOrder(order.status)) {
      if (incoming === APPROVED && order.transactionId !== payment.id) {
        await deliver(sendPaymentNotice(order.referenceCode, 'Posible pago doble',
          `Este pedido ya estaba marcado como pagado${order.transactionId ? ` (pago ${order.transactionId})` : ''} y Wompi confirmó también el pago ${payment.id}. Revisa en Wompi si el comprador pagó dos veces.`));
      }
      return 'APPROVED';
    }

    // A new attempt still in progress decides nothing: a rejected order keeps saying which payment was rejected.
    if (incoming === PENDING && order.status !== PENDING) return 'PENDING';

    // Only an order that still waits for its payment is rejected; an expired one stays expired.
    const rejected = incoming === DECLINED && order.status === PENDING;
    const status = incoming === APPROVED ? APPROVED : rejected ? DECLINED : order.status;
    const saved = order.rawResponse && typeof order.rawResponse === 'object' && !Array.isArray(order.rawResponse) ? order.rawResponse : {};
    let hasUnits = true;
    try {
      await prisma.$transaction(async (tx) => {
        const { count } = await tx.order.updateMany({
          where: { id: order.id, status: order.status },
          data: {
            status,
            transactionId: payment.id,
            paymentNetwork: 'WOMPI',
            // The tracking number and the queued emails live here too.
            rawResponse: { ...saved, ...received } as Prisma.InputJsonObject,
          },
        });
        if (!count) throw new OrderChangedError();
        if (status === APPROVED) hasUnits = await holdOrderStock(order.id, tx);
        if (rejected) await releaseOrderStock(order.id, tx);
      });
    } catch (error) {
      if (error instanceof OrderChangedError && attempt < 3) continue;
      throw error;
    }

    const email = orderForEmail({ ...order, status });
    if (status === APPROVED) await deliver(sendOrderCreatedEmail(email));
    if (rejected) await deliver(sendOrderStatusChangedEmail({ order: email, previousStatus: order.status, newStatus: status }));
    if (!hasUnits) {
      const units = order.products.map((line) => `${line.quantity} × ${line.product.name}`).join(', ');
      await deliver(sendPaymentNotice(order.referenceCode, 'Pago sin unidades apartadas',
        `El pago quedó confirmado, pero ya no hay unidades suficientes para este pedido: ${units}. Revisa las existencias antes de prometer la entrega.`));
    }

    if (incoming === APPROVED) return 'APPROVED';
    return incoming === DECLINED ? 'DECLINED' : 'PENDING';
  }
}
