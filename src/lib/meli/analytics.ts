import type { ListingRow, MeliConfig, MeliOrderRow } from '../../app/admin/meli/types';
import { orderAmounts, summarizeOrders } from './orderAmounts';

export const DAY = 86400000;
const bogotaOffset = 5 * 3600000;
/** When the day of a moment begins in Bogotá. */
export const localDay = (time: number) => Math.floor((time - bogotaOffset) / DAY) * DAY + bogotaOffset;
export const periods = [7, 30, 90, 0].map(value => ({ value, label: value ? value + ' días' : 'Historial' }));

// Use the actual timestamp of the sale. Import time can be much later.
export function saleTime(order: MeliOrderRow) {
  return Date.parse(order.rawPayload?.date_created ?? order.rawPayload?.date_closed ?? '');
}

export function saleWindow(days: number, now: number) {
  const start = localDay(now) - (days - 1) * DAY;
  return { start, end: now, previousStart: start - days * DAY, previousEnd: now - days * DAY };
}

export function inPeriod(order: MeliOrderRow, days: number, now: number) {
  if (!days) return true;
  const time = saleTime(order);
  return time >= saleWindow(days, now).start && time <= now;
}

export function paidSales(orders: MeliOrderRow[], config: MeliConfig | null) {
  return orders.map(order => ({ order, time: saleTime(order), ...orderAmounts(order, config) }))
    .filter(sale => sale.paid);
}
export type Sale = ReturnType<typeof paidSales>[number];

export function measures(rows: Sale[]) {
  const totals = summarizeOrders(rows);
  let covered = 0, grossCovered = 0, contribution = 0, losses = 0;
  for (const sale of rows) {
    if (sale.contribution == null || sale.gross == null) continue;
    covered++;
    contribution += sale.contribution;
    grossCovered += sale.gross;
    if (sale.contribution < 0) losses++;
  }
  return {
    ...totals, covered, losses, grossCovered,
    contribution: covered ? contribution : null,
    margin: grossCovered > 0 ? contribution * 100 / grossCovered : null,
    ticket: totals.grossCount === totals.paid && totals.paid ? totals.gross / totals.paid : null,
  };
}
export type Measures = ReturnType<typeof measures>;
export type Metric = 'gross' | 'net' | 'contribution' | 'margin';

export function metricValue(total: Measures, key: Metric) {
  if (key === 'gross' && total.paid && !total.grossCount) return null;
  if (key === 'net' && total.paid && !total.included) return null;
  return total[key];
}

export function comparable(total: Measures, key: Metric) {
  if (!total.paid || total.grossCount !== total.paid) return false;
  if (key === 'gross') return true;
  if (key === 'net') return !total.estimated && !total.unsettled;
  return total.covered === total.paid && total[key] != null;
}

export function comparison(current: Measures, previous: Measures, key: Metric) {
  if (!comparable(current, key) || !comparable(previous, key)) return null;
  const a = current[key]!, b = previous[key]!;
  if (key === 'margin') return { value: a - b, unit: 'pp' };
  // Negative or zero baselines have no useful percent growth.
  return b > 0 ? { value: (a - b) * 100 / b, unit: '%' } : { value: a - b, unit: 'COP' };
}

export function analyze(sales: Sale[], days: number, now: number) {
  const window = saleWindow(days, now);
  const current = days ? sales.filter(s => s.time >= window.start && s.time <= now) : sales;
  const previous = days ? sales.filter(s => s.time >= window.previousStart && s.time <= window.previousEnd) : [];
  const first = days ? window.start : sales.reduce((date,s) =>
    Number.isFinite(s.time) ? Math.min(date, localDay(s.time)) : date, localDay(now));
  const length = days || Math.floor((localDay(now) - first) / DAY) + 1;
  const step = length <= 10 ? 1 : Math.ceil(length / 10);
  const buckets = Array.from({ length: Math.ceil(length / step) }, (_, i) => {
    const start = first + i * step * DAY;
    const end = Math.min(now, start + step * DAY - 1);
    return { start, end,
      current: measures(current.filter(s => s.time >= start && s.time <= end)),
      prior: measures(previous.filter(s => s.time >= start - days * DAY && s.time <= end - days * DAY)) };
  });
  return { current, total: measures(current), prior: measures(previous), buckets, window,
    undated: sales.filter(s => !Number.isFinite(s.time)).length };
}
export type Analysis = ReturnType<typeof analyze>;

// A mixed basket has only one order-level purchase/operating snapshot.
// Never attribute the full order to every product in it.
export function byPublication(sales: Sale[], listings: ListingRow[]) {
  const linked = new Map(listings.filter(p => p.meliItemId).map(p => [p.meliItemId!, p]));
  const groups = new Map<string, { title: string; sales: Sale[]; units: number | null }>();
  for (const sale of sales) {
    const lines = sale.order.rawPayload?.order_items ?? [];
    const id = lines[0]?.item?.id;
    const single = !!id && lines.every(line => line.item?.id === id);
    const key = single ? id : 'mixed';
    const group = groups.get(key) ?? {
      title: single ? linked.get(key)?.productName || lines[0].item?.title || key : 'Varias publicaciones o sin identificar',
      sales: [] as Sale[], units: 0,
    };
    group.sales.push(sale);
    for (const line of lines) {
      if (!Number.isSafeInteger(line.quantity) || line.quantity! <= 0) group.units = null;
      else if (group.units != null) group.units += line.quantity!;
    }
    if (!lines.length) group.units = null;
    groups.set(key, group);
  }
  return Array.from(groups, ([id, group]) => ({
    id, title: group.title, units: group.units, product: linked.get(id),
    ...measures(group.sales), sales: group.sales,
  })).sort((a,b) => b.gross - a.gross);
}

export function visitsByListing(listings: ListingRow[], sales: Sale[], now: number) {
  const dates = new Map<string, number[]>();
  for (const sale of sales) {
    const ids = new Set(sale.order.rawPayload?.order_items?.map(line => line.item?.id));
    for (const id of ids) {
      if (!id) continue;
      const times = dates.get(id) ?? [];
      times.push(sale.time);
      dates.set(id, times);
    }
  }
  return listings.flatMap(product => {
    const visits = product.meliVisitsTotal;
    const checked = Date.parse(product.meliVisitsCheckedAt ?? '');
    if (!product.meliItemId || visits == null || !Number.isSafeInteger(visits) || visits < 0 || !Number.isFinite(checked)) return [];
    // Match the UTC date boundaries used by adminListings.visitsDateRange.
    const end = Math.floor(checked / DAY) * DAY;
    const start = end - 30 * DAY;
    const count = (dates.get(product.meliItemId) ?? []).filter(t => t >= start && t < end).length;
    return [{ product, visits, count, start, end, rate: visits ? count * 100 / visits : null,
      stale: now - checked > 2 * DAY }];
  }).sort((a,b) => Number(a.stale) - Number(b.stale) || a.count - b.count || b.visits - a.visits);
}

export function discountPrice(price: number, percent: number) {
  if (!Number.isFinite(price) || price < 1 || !Number.isFinite(percent) || percent < 0 || percent >= 100)
    throw new Error('Verifica el precio y el descuento.');
  return Math.max(1, Math.round(price * (100 - percent) / 100));
}

export interface SaleQuote {
  meliPrice: number; fee: number; shipping: number; operating: number; freightSource: string;
}

export function estimateDiscountShipping(price: number, final: number, provision: number, freight: number, threshold: number) {
  // Keep a reserve when a price cut may leave the original free shipping policy in place.
  return Math.max(price, final) >= threshold ? Math.max(provision,freight) : provision;
}

export function simulate(quote: SaleQuote, cost: number | null | undefined, target: number) {
  const charges = quote.fee + quote.shipping + quote.operating;
  const net = quote.meliPrice - charges;
  const contribution = cost != null && cost > 0 && Number.isFinite(cost) ? net - cost : null;
  const margin = contribution == null || quote.meliPrice <= 0 ? null : contribution * 100 / quote.meliPrice;
  const minimum = contribution == null || target < 0 || target >= 100 ? null :
    Math.ceil((charges + cost!) * 100 / (100 - target));
  return { net, contribution, margin, minimum };
}
