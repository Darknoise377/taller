import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { MeliOrderResponse } from './client';
import { reportedCommission } from './orderAmounts';
import { refreshStorefront } from '@/lib/store/refreshStorefront';

type Tx = Prisma.TransactionClient;
type Movement = { id: string; quantity: number; parts?: {id:string;quantity:number}[] };
type Snapshot = { products: Movement[]; combos: Movement[] };

/** Registro de auditoría de una publicación reemplazada: `path` es la anterior y `reason.key`, su producto o kit. */
export const LISTING_REPLACED = 'MELI_LISTING_REPLACED';

/** Publicación vinculada. Una orden puede llegar después de que otra publicación tomó el lugar de la suya. */
async function listingOf(tx: Tx, meliItemId: string) {
  const include = { combo: { include: { items: true } } };
  const listing = await tx.meliListing.findUnique({ where: { meliItemId }, include });
  if (listing) return listing;
  const log = await tx.auditLog.findFirst({ where: { action: LISTING_REPLACED, path: meliItemId }, orderBy: { id: 'desc' }, select: { reason: true } });
  if (!log?.reason) return null;
  const [kind, id] = String(JSON.parse(log.reason).key).split(':');
  return tx.meliListing.findUnique({ where: kind === 'product' ? { productId: id } : { comboId: id }, include });
}

function add(units: Map<string, number>, id: string, quantity: number) {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('La venta trae una cantidad que no se entiende');
  units.set(id, (units.get(id) ?? 0) + quantity);
}

function movements(units: Map<string, number>) {
  return Array.from(units, ([id, quantity]) => ({ id, quantity })).sort((a, b) => a.id.localeCompare(b.id));
}

async function prepare(tx: Tx, order: MeliOrderResponse) {
  const products = new Map<string, number>();
  const combos = new Map<string, number>();
  const recipes = new Map<string,{id:string;quantity:number}[]>();
  if (!order.order_items.length) throw new Error('La venta no dice qué se vendió');
  for (const line of order.order_items) {
    const listing = await listingOf(tx, line.item.id);
    if (listing?.productId) {
      add(products, listing.productId, line.quantity);
    } else if (listing?.combo?.items.length) {
      add(combos, listing.combo.id, line.quantity);
      const recipe=new Map<string,number>();
      for (const item of listing.combo.items) add(recipe,item.productId,item.quantity);
      recipes.set(listing.combo.id,movements(recipe));
      for (const item of listing.combo.items) add(products, item.productId, item.quantity * line.quantity);
    } else {
      return { issue: 'unmapped' } as const;
    }
  }
  const snapshot = { products: movements(products), combos: movements(combos).map(c=>({...c,parts:recipes.get(c.id)!})) };
  let cost: number | null = 0;
  for (const line of snapshot.products) {
    const p = await tx.product.findUniqueOrThrow({ where: { id: line.id }, select: { stock: true, cost: true } });
    if (p.stock < line.quantity) return { issue: 'shortage' } as const;
    if (cost != null && p.cost != null && p.cost > 0) cost += p.cost * line.quantity;
    else cost = null;
  }
  for (const line of snapshot.combos) {
    const combo = await tx.combo.findUniqueOrThrow({ where: { id: line.id }, select: { stock: true } });
    if (combo.stock < line.quantity) return { issue: 'shortage' } as const;
  }
  return { snapshot, cost };
}

async function apply(tx: Tx, snapshot: Snapshot, reverse: boolean) {
  const sign = reverse ? 1 : -1;
  for (const { id, quantity } of snapshot.products) {
    const result = await tx.product.updateMany({
      where: { id, ...(reverse ? {} : { stock: { gte: quantity } }) },
      data: { stock: { increment: sign * quantity } },
    });
    if (!result.count) throw new Error('Las unidades cambiaron mientras se guardaba la venta');
  }
  for (const { id, quantity } of snapshot.combos) {
    const result = await tx.combo.updateMany({
      where: { id, ...(reverse ? {soldCount:{gte:quantity}} : { stock: { gte: quantity } }) },
      data: { stock: { increment: sign * quantity }, soldCount: { decrement: sign * quantity } },
    });
    if (!result.count) throw new Error('Las unidades del combo cambiaron mientras se guardaba la venta');
  }
  await enqueueStock(tx, snapshot.products.map(line => line.id), snapshot.combos.map(line => line.id));
}

/** Every stock change ends here: the store shows it on the next visit and Mercado Libre receives it. */
export async function enqueueStock(tx: Tx, ids: string[], comboIds: string[] = []) {
  const changed = await tx.product.findMany({ where: { id: { in: ids } }, select: { slug: true } });
  refreshStorefront(changed.map(product => product.slug));
  const affected = new Set(comboIds);
  const linked = await tx.comboItem.findMany({ where: { productId: { in: ids } }, select: { comboId: true } });
  for (const item of linked) affected.add(item.comboId);
  const listings = await tx.meliListing.findMany({
    where: { OR: [{ productId: { in: ids } }, { comboId: { in: Array.from(affected) } }] },
    select: { productId: true, comboId: true },
  });
  if (listings.length) await tx.job.createMany({ data: listings.map(({productId, comboId}) => ({
    type: 'MELI_STOCK', payload: { productId, comboId },
  })) });
}

export async function markCounted(meliOrderId: string) {
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'meli-order-' + meliOrderId}))`;
    const result = await tx.meliOrder.updateMany({
      where: { meliOrderId, stockState: { in: ['historical', 'shortage', 'unmapped'] }, status: { in: ['paid', 'partially_refunded'] } },
      data: { stockState: 'counted' },
    });
    if (!result.count) throw new Error('La venta cambió. Actualiza las ventas.');
  });
}

export async function restoreInspected(tx:Tx,products:Movement[],combos:Movement[]) {
  if (products.length || combos.length) await apply(tx,{products,combos},true);
}

// The transaction owns the order, its original kit composition and the outgoing stock events.
export async function saveOrder(order: MeliOrderResponse, shipping: number | null, cancellationBeforeDispatch: boolean) {
  const meliOrderId = String(order.id);
  const timestamp = order.last_updated ?? order.date_last_updated;
  const remoteUpdatedAt = timestamp ? new Date(timestamp) : null;
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'meli-order-' + meliOrderId}))`;
    const old = await tx.meliOrder.findUnique({ where: { meliOrderId } });
    if (old?.remoteUpdatedAt && (!remoteUpdatedAt || remoteUpdatedAt < old.remoteUpdatedAt)) return false;
    let stockState = old?.stockState ?? 'pending';
    // The version before this control debited on import and stored no remote date. Never debit those sales again.
    if (old && stockState === 'pending' && !old.remoteUpdatedAt
      && ['paid', 'payment_required', 'partially_refunded'].includes(old.status)) stockState = 'legacy';
    let stockSnapshot = old?.stockSnapshot as Snapshot | undefined;
    // Leave manual accounting edits intact when only refreshing the remote status.
    let purchaseCost: number | null | undefined;
    let operatingCost: number | undefined;
    const sold = order.status === 'paid' || order.status === 'partially_refunded';
    if (sold && ['pending', 'unmapped', 'shortage'].includes(stockState)) {
      // Historical imports need explicit reconciliation with the physical count.
      if (!old && (!Number.isFinite(Date.parse(order.date_created)) || Date.parse(order.date_created) < Date.now() - 7 * 86400000)) {
        stockState = 'historical';
      } else {
        const plan = await prepare(tx, order);
        if (plan.issue) stockState = plan.issue;
        else {
          stockSnapshot = plan.snapshot;
          await apply(tx, stockSnapshot, false);
          stockState = 'debited';
          if (old?.purchaseCost == null) purchaseCost = plan.cost;
          const config = await tx.meliConfig.findUnique({ where: { id: 1 } });
          if (old?.operatingCost == null && config?.fixedCostMode === 'shipping') operatingCost = 0;
          if (old?.operatingCost == null && config?.fixedCostMode === 'operating') operatingCost = config.fixedCostCOP;
        }
      }
    }
    if (['cancelled', 'refunded'].includes(order.status) && ['historical', 'shortage', 'unmapped', 'pending'].includes(stockState)) {
      stockState = 'void';
    }
    if (order.status === 'cancelled' && stockState === 'debited' && stockSnapshot) {
      if (cancellationBeforeDispatch) {
        await apply(tx, stockSnapshot, true);
        stockState = 'restored';
      } else stockState = 'review_return';
    }
    if (order.status === 'refunded' && stockState === 'debited') stockState = 'review_return';
    const shipmentId = order.shipping?.id ? String(order.shipping.id) : null;
    const data = {
      rawPayload: order as unknown as Prisma.InputJsonValue, status: order.status, shipmentId,
      realCommission: reportedCommission(order) ?? old?.realCommission,
      realShippingCost: shipping ?? (old?.shipmentId === shipmentId ? old.realShippingCost : null),
      remoteUpdatedAt, stockState, stockSnapshot: stockSnapshot ?? undefined, purchaseCost, operatingCost,
    };
    await tx.meliOrder.upsert({ where: { meliOrderId }, create: { meliOrderId, ...data }, update: data });
    return !old;
  }, { timeout: 12000 });
}
