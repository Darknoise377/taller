// Reference rates for estimates. Orders with reported fees use those amounts.
export const MELI_COMMISSION_RATES: Record<string, number> = {
  gold_special: 16.5,  // Clásica
  gold_pro: 18.5,      // Premium
  free: 0,             // Gratuita
};

export interface MeliPriceResult {
  meliPrice: number;            // Final rounded price to publish on MeLi
  productPrice: number;         // Original product price (what seller wants to receive)
  listingType: string;          // MeLi listing type used
  meliCommissionRate: number;   // % that MeLi charges on the sale
  meliCommissionAmount: number; // COP amount MeLi keeps
  extraMarginRate: number;      // Additional % seller adds on top
  fixedCostCOP: number;         // Fixed cost per sale (packaging, etc.)
  shippingCost: number;         // Mercado Envíos shipping cost deducted by MeLi (when >= freeShippingThresholdCOP)
  hasFreeShipping: boolean;     // Whether MeLi forces free shipping for buyer
  netToSeller: number;          // COP the seller effectively receives after all deductions
}

/** Qué cubre el costo fijo por venta. Mientras no se indique, no se puede calcular el precio. */
export const FIXED_COST = { operating: 'Preparar el paquete (bolsa, caja)', shipping: 'El envío, hasta saber cuánto cuesta de verdad' };
/** Modalidades de Mercado Envíos en Colombia. */
export const LOGISTICS: Record<string, string> = { xd_drop_off: 'Entrega en punto de Mercado Libre (Places)', cross_docking: 'Colecta', drop_off: 'Entrega en la transportadora',
  self_service: 'Flex', fulfillment: 'Full' };

export function normalizeListingType(value: string) {
  return value === 'gold_premium' ? 'gold_pro' : value;
}

export interface PriceSettings {
  fixedCostMode?: string;
  logisticType?: string | null;
  extraMarginPercent: number;
  fixedCostCOP: number;
  defaultListingType: string;
  meliShippingCostCOP?: number;
  freeShippingThresholdCOP?: number;
}

export function priceBasis(base: number, cost?: number | null) {
  return Math.max(base, cost ?? 0);
}

export function comboBasis(base: number, lines: { quantity: number; product?: { cost?: number | null } }[]) {
  const known = lines.reduce((total, line) => total + Math.max(0, line.product?.cost ?? 0) * line.quantity, 0);
  return priceBasis(base, known);
}

export function pricingKey(settings: PriceSettings) {
  return JSON.stringify([settings.fixedCostMode, settings.fixedCostCOP, settings.extraMarginPercent,
    settings.meliShippingCostCOP, settings.freeShippingThresholdCOP, settings.logisticType, settings.defaultListingType]);
}

export function quoteListing(base: number, settings: PriceSettings, type?: string | null) {
  if (settings.fixedCostMode === 'shipping') {
    const low = calculateMeliPriceSync(base, type || settings.defaultListingType, settings.extraMarginPercent,
      0, settings.fixedCostCOP, settings.freeShippingThresholdCOP, true);
    if (low.meliPrice < (settings.freeShippingThresholdCOP ?? 60000)) return { ...low, hasFreeShipping: false };
    return calculateMeliPriceSync(base, type || settings.defaultListingType, settings.extraMarginPercent,
      0, Math.max(settings.fixedCostCOP, settings.meliShippingCostCOP ?? 10000), settings.freeShippingThresholdCOP, true);
  }
  return calculateMeliPriceSync(base, type || settings.defaultListingType, settings.extraMarginPercent,
    settings.fixedCostCOP, settings.meliShippingCostCOP, settings.freeShippingThresholdCOP);
}

/** Synchronous version when config values are already loaded. */
export function calculateMeliPriceSync(
  productPrice: number,
  listingType: string,
  extraMarginPercent: number,
  fixedCostCOP: number,
  meliShippingCostCOP = 10000,
  freeShippingThresholdCOP = 60000,
  forceShipping?: boolean,
): MeliPriceResult {
  if (![productPrice, extraMarginPercent, fixedCostCOP, meliShippingCostCOP, freeShippingThresholdCOP]
    .every(value => Number.isFinite(value) && value >= 0)) throw new Error('Alguno de los valores del precio no es válido.');
  listingType = normalizeListingType(listingType);
  const meliCommissionRate = MELI_COMMISSION_RATES[listingType] ?? 16.5;
  const totalRate = meliCommissionRate + extraMarginPercent;
  if (totalRate >= 100) throw new Error('totalRate must be < 100');

  // El umbral aplica al precio publicado, ya redondeado a cientos de COP.
  const rawBase = (productPrice + fixedCostCOP) / (1 - totalRate / 100);
  const needsFreeShipping =
    forceShipping !== undefined
      ? forceShipping
      : Math.ceil(rawBase / 100) * 100 >= freeShippingThresholdCOP;

  const shippingCost = needsFreeShipping ? meliShippingCostCOP : 0;

  // El margen es un objetivo sobre la venta. Solo comisión, flete y costo fijo se descuentan.
  const rawPrice = (productPrice + fixedCostCOP + shippingCost) / (1 - totalRate / 100);
  const meliPrice = Math.ceil(rawPrice / 100) * 100;

  const meliCommissionAmount = Math.round((meliPrice * meliCommissionRate) / 100);
  const netToSeller = meliPrice - meliCommissionAmount - fixedCostCOP - shippingCost;

  return {
    meliPrice,
    productPrice,
    listingType,
    meliCommissionRate,
    meliCommissionAmount,
    extraMarginRate: extraMarginPercent,
    fixedCostCOP,
    shippingCost,
    hasFreeShipping: needsFreeShipping,
    netToSeller,
  };
}

/** Preview prices for a list of products without writing to DB. */
export function previewPrices(
  items: { productPrice: number; listingType?: string }[],
  extraMarginPercent: number,
  fixedCostCOP: number,
  defaultListingType = 'gold_special',
  meliShippingCostCOP = 10000,
  freeShippingThresholdCOP = 60000,
): MeliPriceResult[] {
  return items.map(({ productPrice, listingType }) =>
    calculateMeliPriceSync(
      productPrice,
      listingType ?? defaultListingType,
      extraMarginPercent,
      fixedCostCOP,
      meliShippingCostCOP,
      freeShippingThresholdCOP,
    ),
  );
}
