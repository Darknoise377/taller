import { OrderStatus, type Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enqueueStock } from '@/lib/meli/inventory';

/** Statuses that should return reserved inventory to the catalog. */
export const STOCK_RELEASE_STATUSES: OrderStatus[] = [
  OrderStatus.DECLINED,
  OrderStatus.CANCELLED,
];

export function shouldReleaseStockForStatus(status: OrderStatus): boolean {
  return STOCK_RELEASE_STATUSES.includes(status);
}

type Tx = Prisma.TransactionClient;

/** Something changed after it was read: nothing was saved and the operation can start again. */
export class OrderChangedError extends Error {}

/**
 * Returns product + combo stock for an order. Idempotent via stockRestoredAt.
 * @returns true if stock was released in this call
 */
export async function releaseOrderStock(
  orderId: number,
  tx?: Tx,
): Promise<boolean> {
  const run = async (client: Tx) => {
    const order = await client.order.findUnique({
      where: { id: orderId },
      select: {
        stockRestoredAt: true,
        products: { select: { productId: true, quantity: true } },
        orderCombos: { select: { comboId: true, quantity: true } },
      },
    });

    if (!order || order.stockRestoredAt) {
      return false;
    }

    for (const line of order.products) {
      await client.product.update({
        where: { id: line.productId },
        data: { stock: { increment: line.quantity } },
      });
    }

    for (const line of order.orderCombos) {
      await client.combo.update({
        where: { id: line.comboId },
        data: {
          stock: { increment: line.quantity },
          soldCount: { decrement: line.quantity },
        },
      });
    }

    await enqueueStock(
      client,
      order.products.map((line) => line.productId),
      order.orderCombos.map((line) => line.comboId),
    );
    await client.order.update({
      where: { id: orderId },
      data: { stockRestoredAt: new Date() },
    });

    return true;
  };

  if (tx) {
    return run(tx);
  }

  return prisma.$transaction(run);
}

/**
 * Takes the units of an order whose stock is on sale, when its payment arrives late. All or nothing: the order
 * either holds everything or nothing, so cancelling it later returns exactly what it took.
 * @returns false if some unit is no longer available; then nothing is taken
 */
export async function holdOrderStock(orderId: number, tx: Tx): Promise<boolean> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: {
      stockRestoredAt: true,
      products: { select: { productId: true, quantity: true, product: { select: { stock: true } } } },
      orderCombos: { select: { comboId: true, quantity: true, combo: { select: { stock: true } } } },
    },
  });
  if (!order?.stockRestoredAt) return true;

  const available =
    order.products.every((line) => line.product.stock >= line.quantity) &&
    order.orderCombos.every((line) => line.combo.stock >= line.quantity);
  if (!available) return false;

  for (const line of order.products) {
    const { count } = await tx.product.updateMany({
      where: { id: line.productId, stock: { gte: line.quantity } },
      data: { stock: { decrement: line.quantity } },
    });
    if (!count) throw new OrderChangedError();
  }
  for (const line of order.orderCombos) {
    const { count } = await tx.combo.updateMany({
      where: { id: line.comboId, stock: { gte: line.quantity } },
      data: { stock: { decrement: line.quantity }, soldCount: { increment: line.quantity } },
    });
    if (!count) throw new OrderChangedError();
  }

  await enqueueStock(
    tx,
    order.products.map((line) => line.productId),
    order.orderCombos.map((line) => line.comboId),
  );
  await tx.order.update({ where: { id: orderId }, data: { stockRestoredAt: null } });
  return true;
}
