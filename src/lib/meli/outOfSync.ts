import { formatCurrency } from '@/utils/formatCurrency';

/**
 * Detects when local catalog data diverges from what was last pushed to MeLi.
 */
export type OutOfSyncCheck = {
  productUpdatedAt: Date;
  lastSyncAt?: Date | null;
  basePrice: number;
  stock: number;
  meliItemId?: string;
  storedMeliPrice?: number;
  expectedMeliPrice?: number;
  syncedProductPrice?: number | null;
  syncedProductStock?: number | null;
  livePrice?: number | null;
  liveStock?: number | null;
};

export function detectResyncReasons(input: OutOfSyncCheck): string[] {
  if (!input.meliItemId || !input.lastSyncAt) return [];

  const reasons: string[] = [];

  // Only the price and the units travel by themselves: when both are known, another edit sends nothing.
  if ((input.syncedProductPrice == null || input.syncedProductStock == null) && input.productUpdatedAt.getTime() > input.lastSyncAt.getTime()) {
    reasons.push('Se editó en la tienda después de la última vez que se envió.');
  }

  if (
    input.syncedProductPrice != null &&
    Math.round(input.syncedProductPrice) !== Math.round(input.basePrice)
  ) {
    reasons.push('El precio de la tienda cambió.');
  }

  if (
    input.liveStock == null &&
    input.syncedProductStock != null &&
    input.syncedProductStock !== input.stock
  ) {
    reasons.push(`Las unidades cambiaron: allá hay ${input.syncedProductStock} y en la tienda ${input.stock}.`);
  }

  if (
    input.expectedMeliPrice != null &&
    input.storedMeliPrice != null &&
    Math.abs(input.expectedMeliPrice - input.storedMeliPrice) >= 100
  ) {
    reasons.push(`Con tus ajustes, allá debería costar cerca de ${formatCurrency(input.expectedMeliPrice)}.`);
  }

  if (
    input.liveStock != null &&
    input.liveStock !== input.stock
  ) {
    reasons.push(`Las unidades cambiaron: allá hay ${input.liveStock} y en la tienda ${input.stock}.`);
  }

  if (
    input.livePrice != null &&
    input.storedMeliPrice != null &&
    Math.abs(input.livePrice - input.storedMeliPrice) >= 100
  ) {
    reasons.push(`Allá cuesta ${formatCurrency(input.livePrice)} y aquí quedó registrado ${formatCurrency(input.storedMeliPrice)}.`);
  }

  return [...new Set(reasons)];
}

export function needsResync(reasons: string[]): boolean {
  return reasons.length > 0;
}
