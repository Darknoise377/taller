import { meliApi, type FeeQuote, type MeliItemDetail } from './client';
import { normalizeListingType, pricingKey, type PriceSettings } from './priceModel';
import { prisma } from '@/lib/prisma';
import { getMeliConfig } from './pricing';

export type MarginFloor = { cost:number; percent:number };
type Charge = { fee: number; shipping: number; fixed: number; rate: number; freightSource: string };
export async function solvePrice(base: number, type: string, settings: PriceSettings,
  charges: (price: number, free: boolean) => Promise<Charge>, forceFree = false, floor?: MarginFloor) {
  if (settings.fixedCostMode !== 'operating' && settings.fixedCostMode !== 'shipping') {
    throw new Error('Di en Ajustes qué cubre el costo fijo antes de calcular precios.');
  }
  if (!Number.isFinite(base) || base <= 0) throw new Error('El repuesto no tiene un precio válido en la tienda.');
  const operating = settings.fixedCostMode === 'operating' ? settings.fixedCostCOP : 0;
  const threshold = settings.freeShippingThresholdCOP ?? 60000;
  const margin = settings.extraMarginPercent / 100;
  if (![margin, operating, threshold].every(v => Number.isFinite(v) && v >= 0) || margin >= 1) {
    throw new Error('Revisa la ganancia y los costos en Ajustes.');
  }
  const goal = (floor?.percent ?? 0) / 100;
  if (floor && (!Number.isFinite(floor.cost) || floor.cost<=0 || !Number.isFinite(goal) || goal<0 || goal>=1)) {
    throw new Error('Revisa el costo de compra y la ganancia mínima.');
  }
  // Start below the first possible solution so a reference rate cannot force a higher shipping bracket.
  let price = Math.ceil(Math.max((base + operating) / (1 - margin),
    floor ? (floor.cost + operating) / (1-goal) : 0) / 100) * 100;
  const seen = new Set<number>();
  for (let i = 0; i < 9; i++) {
    const free = forceFree || price >= threshold;
    const actual = await charges(price, free);
    if (![actual.fee, actual.shipping, actual.fixed, actual.rate].every(v => Number.isFinite(v) && v >= 0)) {
      throw new Error('Mercado Libre devolvió costos incompletos');
    }
    const net = price - actual.fee - actual.shipping - operating;
    const denominator = 1 - margin - actual.rate / 100;
    const floorDenominator = 1 - goal - actual.rate / 100;
    if (denominator <= 0 || floorDenominator <= 0) throw new Error('La comisión y la ganancia que pides suman más que el precio.');
    // sale_fee_amount already includes fixed_fee. Only use the latter to estimate the next candidate.
    const other = operating + actual.shipping + actual.fixed;
    const estimated = Math.max((base + other) / denominator, floor ? (floor.cost + other) / floorDenominator : 0);
    let next = Math.ceil(estimated / 100) * 100;
    const target = Math.max(base + price*margin, floor ? floor.cost + price*goal : 0);
    const enough = net + 0.000001 >= target;
    if (enough && (next >= price || seen.has(next))) {
      return { meliPrice: price, listingType: type, hasFreeShipping: free, fee: actual.fee,
        shipping: actual.shipping, operating, net, freightSource: actual.freightSource, base,
        pricingKey: pricingKey(settings), quotedAt: new Date().toISOString() };
    }
    if (!enough && next <= price) next = price + Math.ceil((target - net) / Math.min(denominator,floorDenominator) / 100) * 100;
    seen.add(price);
    price = next;
  }
  throw new Error('Mercado Libre cambió sus tarifas mientras se calculaba. Calcula el precio otra vez.');
}

export async function officialPrice(base: number, listingType: string, category: string, item?: MeliItemDetail, scenarioPrice?: number, floor?: MarginFloor) {
  const settings = await getMeliConfig();
  const type = normalizeListingType(item?.listing_type_id || listingType || settings.defaultListingType);
  const logistic = item?.shipping?.logistic_type || settings.logisticType;
  const mode = item?.shipping?.mode || 'me2';
  if (!category) throw new Error('Falta elegir la sección de Mercado Libre para calcular el precio.');
  if (!logistic) throw new Error('Elige en Ajustes cómo entregas los paquetes antes de calcular precios.');
  const token = await prisma.meliToken.findUniqueOrThrow({ where: { id: 1 }, select: { meliUserId: true } });
  const charges = async (price: number, free: boolean) => {
    const params = new URLSearchParams({ price: String(price), currency_id: 'COP', category_id: category,
      listing_type_id: type, shipping_mode: mode, logistic_type: logistic });
    const reply = await meliApi.fees(params);
    const fee: FeeQuote | undefined = (Array.isArray(reply) ? reply : [reply])
      .find(row => row.listing_type_id === type && (!row.currency_id || row.currency_id === 'COP'));
    if (!fee || !Number.isFinite(fee.sale_fee_amount)) throw new Error('Mercado Libre no dijo cuánto cobra por este tipo de publicación.');
    const fixed = fee.sale_fee_details?.fixed_fee ?? 0;
    const rate = fee.sale_fee_details?.percentage_fee ?? Math.max(0, (fee.sale_fee_amount - fixed) * 100 / price);
    let shipping = settings.fixedCostMode === 'shipping' ? settings.fixedCostCOP : 0;
    let freightSource = 'estimado';
    if (free) {
      shipping = Math.max(shipping, settings.meliShippingCostCOP);
      if (item && mode === 'me2') {
        const quote = await meliApi.shippingQuote(token.meliUserId, new URLSearchParams({
          item_id: item.id, item_price: String(price), listing_type_id: type, mode, logistic_type: logistic,
          condition: 'new', free_shipping: 'true', verbose: 'true',
        }));
        const coverage = quote.coverage?.all_country;
        if (coverage?.list_cost == null || (coverage.currency_id && coverage.currency_id !== 'COP')) {
          throw new Error('No se pudo consultar cuánto cuesta el envío.');
        }
        shipping = coverage.list_cost;
        freightSource = 'cotizado';
      }
    }
    return { fee: fee.sale_fee_amount, fixed, rate, shipping, freightSource };
  };
  const forceFree = item?.shipping?.free_shipping === true;
  if (scenarioPrice == null) return solvePrice(base, type, settings, charges, forceFree, floor);
  return quoteAtPrice(base, type, settings, scenarioPrice, charges, forceFree);
}

// Recalculate charges at the user's actual promotional price, without solving for a different price.
export async function quoteAtPrice(base: number, type: string, settings: PriceSettings, scenarioPrice: number,
  charges: (price: number, free: boolean) => Promise<Charge>, forceFree = false) {
  if (!Number.isSafeInteger(scenarioPrice) || scenarioPrice <= 0) throw new Error('Escribe un precio en pesos, sin centavos.');
  if (settings.fixedCostMode !== 'operating' && settings.fixedCostMode !== 'shipping') throw new Error('Di en Ajustes qué cubre el costo fijo.');
  const hasFreeShipping = forceFree || scenarioPrice >= (settings.freeShippingThresholdCOP ?? 60000);
  const actual = await charges(scenarioPrice, hasFreeShipping);
  const operating = settings.fixedCostMode === 'operating' ? settings.fixedCostCOP : 0;
  if (![actual.fee, actual.shipping, operating].every(v => Number.isFinite(v) && v >= 0)) {
    throw new Error('Mercado Libre devolvió costos incompletos');
  }
  return { meliPrice: scenarioPrice, listingType: type, hasFreeShipping, fee: actual.fee,
    shipping: actual.shipping, operating, net: scenarioPrice - actual.fee - actual.shipping - operating,
    freightSource: actual.freightSource, base, pricingKey: pricingKey(settings), quotedAt: new Date().toISOString() };
}
