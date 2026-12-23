import { prisma } from '@/lib/prisma';
import { calculateMeliPriceSync, quoteListing, type MeliPriceResult } from './priceModel';

export { calculateMeliPriceSync, MELI_COMMISSION_RATES, previewPrices, type MeliPriceResult } from './priceModel';

/** Load current MeliConfig. Falls back to sensible defaults. */
export async function getMeliConfig() {
  const config = await prisma.meliConfig.findUnique({ where: { id: 1 } });
  return {
    fixedCostMode: config?.fixedCostMode ?? 'unconfirmed',
    logisticType: config?.logisticType,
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
  if (forceShipping === undefined) return quoteListing(productPrice, config, listingType);
  const provision = config.fixedCostMode === 'shipping' ? config.fixedCostCOP : 0;
  const estimatedFreight = forceShipping ? Math.max(provision, config.meliShippingCostCOP) : provision;
  const result = calculateMeliPriceSync(
    productPrice, listingType ?? config.defaultListingType, config.extraMarginPercent,
    config.fixedCostMode === 'shipping' ? 0 : config.fixedCostCOP,
    estimatedFreight, config.freeShippingThresholdCOP, true,
  );
  return { ...result, hasFreeShipping: forceShipping };
}
