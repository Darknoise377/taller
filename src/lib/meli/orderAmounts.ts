import type { MeliOrderItem, MeliOrderRow } from '../../app/admin/meli/types';
import { MELI_COMMISSION_RATES, normalizeListingType, type PriceSettings } from './priceModel';

type Payload = NonNullable<MeliOrderRow['rawPayload']>;
type OrderAmountsInput = Pick<MeliOrderRow, 'status' | 'rawPayload' | 'realCommission' |  'realShippingCost' | 'singleOrderPack' | 'allocatedShipping' | 'purchaseCost' | 'operatingCost'>;

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function quantity(item: MeliOrderItem) {
  return Number.isInteger(item.quantity) && item.quantity! > 0 ? item.quantity! : null;
}

export function orderCatalogBase(items: MeliOrderItem[] | undefined, prices: Map<string, number>) {
  if (!items?.length) return null;
  let base = 0;
  for (const item of items) {
    const price = prices.get(String(item?.item?.id));
    const count = quantity(item);
    if (!isAmount(price) || count == null) return null;
    base += price * count;
  }
  return base;
}

export function reportedCommission(payload: Pick<Payload, 'payments' | 'order_items'>) {
  const payments = payload.payments?.filter(p => p.status === 'approved');
  if (payments?.length && payments.every(p => isAmount(p.marketplace_fee))) {
    return payments.reduce((sum, p) => sum + p.marketplace_fee!, 0);
  }
  const items = payload.order_items;
  if (items?.length && items.every(i => isAmount(i.sale_fee) && quantity(i) != null)) {
    return items.reduce((sum, i) => sum + i.sale_fee! * i.quantity!, 0);
  }
  return null;
}

export function orderAmounts(order: OrderAmountsInput, config: PriceSettings | null, fallbackType?: string) {
  const payload = order.rawPayload;
  const items = payload?.order_items ?? [];
  const completeLines = items.length > 0 && items.every(i => quantity(i) != null && isAmount(i.unit_price));
  const lineGross = completeLines ? items.reduce((sum, i) => sum + i.unit_price! * i.quantity!, 0) : null;
  const gross = isAmount(payload?.total_amount) ? payload.total_amount : lineGross;
  const reported = isAmount(order.realCommission) ? order.realCommission : reportedCommission(payload ?? {});
  let commission = reported ?? null;
  if (commission == null && config && gross != null) {
    const rate = (type?: string) => MELI_COMMISSION_RATES[normalizeListingType(type || fallbackType || config.defaultListingType)] ?? 16.5;
    commission = completeLines && lineGross === gross
      ? Math.round(items.reduce((sum, i) => sum + (isAmount(i.sale_fee) ? i.sale_fee : i.unit_price! * rate(i.listing_type_id) / 100) * i.quantity!, 0))
      : Math.round(gross * rate(items.length === 1 ? items[0].listing_type_id : undefined) / 100);
  }

  // A pack can cover several orders. Shipment-level charges cannot be attributed to one of them.
  const allocation = order.allocatedShipping;
  const pack = allocation === null || (allocation === undefined && payload?.pack_id != null
    && !order.singleOrderPack && order.realShippingCost !== 0);
  const threshold = config?.freeShippingThresholdCOP ?? 60000;
  const provision = config?.fixedCostMode === 'shipping' ? config.fixedCostCOP : 0;
  const confirmedShipping = isAmount(allocation) ? allocation : isAmount(order.realShippingCost) ? order.realShippingCost : null;
  const shipping = pack ? null : confirmedShipping ?? (config && gross != null
    ? (gross >= threshold ? Math.max(provision, config.meliShippingCostCOP ?? 10000) : provision)
    : null);
  const refunded = payload?.payments?.some(p => (p.transaction_amount_refunded ?? 0) > 0 || p.status === 'refunded');
  const paid = order.status.toLowerCase() === 'paid' && !refunded;
  const net = paid && gross != null && commission != null && shipping != null ? gross - commission - shipping : null;
  const contribution = net != null && reported != null && confirmedShipping != null
    && isAmount(order.purchaseCost) && order.purchaseCost > 0 && isAmount(order.operatingCost)
    ? net - order.purchaseCost - order.operatingCost : null;
  return { gross, commission, shipping, net, paid, contribution, estimatedCommission: reported == null,
    estimatedShipping: confirmedShipping == null, pack };
}

export function summarizeOrders(amounts: ReturnType<typeof orderAmounts>[]) {
  const paidRows = amounts.filter(row => row.paid);
  function total(key: 'gross' | 'commission' | 'shipping' | 'net') {
    const values = paidRows.flatMap(row => row[key] == null ? [] : [row[key]]);
    return { sum: values.reduce((a, b) => a + b, 0), count: values.length };
  }
  const gross = total('gross'), commission = total('commission'), shipping = total('shipping'), net = total('net');
  return { gross: gross.sum, commission: commission.sum, shipping: shipping.sum, net: net.sum,
    grossCount: gross.count, commissionCount: commission.count, shippingCount: shipping.count, included: net.count,
    paid: paidRows.length, unsettled: paidRows.length - net.count,
    estimated: paidRows.filter(r => (r.commission != null && r.estimatedCommission) || (r.shipping != null && r.estimatedShipping)).length };
}
