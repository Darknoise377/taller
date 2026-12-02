import { prisma } from '@/lib/prisma';
import { calculateMeliPriceSync, type MeliPriceResult } from './priceModel';

export { calculateMeliPriceSync, MELI_COMMISSION_RATES, previewPrices, type MeliPriceResult } from './priceModel';

/** Load current MeliConfig. Falls back to sensible defaults. */
export async function getMeliConfig() {
  const config = await prisma.meliConfig.findUnique({ where: { id: 1 } });
  return {
    extraMarginPercent: config?.extraMarginPercent ?? 0,
    fixedCostCOP: config?.fixedCostCOP ?? 3500,
    defaultListingType: config?.defaultListingType ?? 'gold_special',
    freeInstallments: config?.freeInstallments ?? 3,
    meliShippingCostCOP: config?.meliShippingCostCOP ?? 10000,
    freeShippingThresholdCOP: config?.freeShippingThresholdCOP ?? 60000,
    categoryMap: (config?.categoryMap ?? {}) as Record<string, string>,
  };
}

/**
 * Calculate MeLi price for a given product price using current config.
 * Optionally pass the listing type to use; falls back to defaultListingType.
 */
export async function calculateMeliPrice(
  productPrice: number,
  listingType?: string,
  forceShipping?: boolean,
): Promise<MeliPriceResult> {
  const config = await getMeliConfig();
  const lt = listingType ?? config.defaultListingType;
  return calculateMeliPriceSync(
    productPrice,
    lt,
    config.extraMarginPercent,
    config.fixedCostCOP,
    config.meliShippingCostCOP,
    config.freeShippingThresholdCOP,
    forceShipping,
  );
}
