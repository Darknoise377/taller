import { orderAmounts } from '@/lib/meli/orderAmounts';
import type { MeliOrderRow } from '@/app/admin/meli/types';
import type { Slice } from './period';

export type Channel = 'web' | 'meli';
export const CHANNELS: Record<Channel, string> = { web: 'Página', meli: 'Mercado Libre' };

export interface SaleLine { kind: 'product' | 'combo' | 'other'; id: string; name: string; units: number; value: number }

/** One sale, whatever the channel: every screen of the panel counts from here. */
export interface PanelSale {
  channel: Channel;
  id: string;
  time: number;
  /** What was charged for the merchandise, without shipping. */
  value: number;
  /** Commission and shipping of Mercado Libre. Null while it has not said them, and on the page, where Wompi charges apart. */
  charges: number | null;
  /** What the merchandise cost, when it is known for all of it. */
  cost: number | null;
  lines: SaleLine[];
}

export interface WebOrder {
  id: number;
  referenceCode: string;
  status: string;
  paymentMethod: string;
  total: number;
  shippingCost: number;
  createdAt: Date;
  products: { productId: string; quantity: number; unitPrice: number; product?: { name: string; cost: number | null } | null }[];
  orderCombos: { comboId: string; quantity: number; unitPrice: number; combo?: { name: string } | null }[];
}
export type ChannelOrder = Pick<MeliOrderRow, 'meliOrderId' | 'status' | 'rawPayload' | 'realCommission' | 'realShippingCost' | 'shipmentId' | 'purchaseCost' | 'operatingCost'>;
/** What a publication of Mercado Libre sells in the store. */
export interface Linked { kind: 'product' | 'combo'; id: string; name: string; cost: number | null }

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
/** Null as soon as one is missing: half a cost would look like a profit. */
const whole = (values: (number | null)[]) => values.some((value) => value === null) ? null : sum(values as number[]);
const known = (cost: number | null | undefined) => cost && cost > 0 ? cost : null;

/** Whole pesos in proportion to `weights`, without losing or adding one. */
function share(amount: number, weights: number[]): number[] {
  const all = sum(weights);
  let taken = 0, given = 0;
  return weights.map((weight, index) => {
    taken += weight;
    const until = index === weights.length - 1 ? amount : all ? Math.round(amount * taken / all) : 0;
    const part = until - given;
    given = until;
    return part;
  });
}

/** The orders of the page that were paid or sent. The ones of Mercado Libre come from their own table. */
export function webSales(orders: WebOrder[]): PanelSale[] {
  return orders.filter(({ status, paymentMethod }) => ['APPROVED', 'SHIPPED'].includes(status) && paymentMethod !== 'MERCADO_LIBRE').map((order) => {
    const value = order.total - order.shippingCost;
    const bought = [
      ...order.products.map((line) => ({ kind: 'product' as const, id: line.productId, name: line.product?.name ?? 'Repuesto eliminado', cost: known(line.product?.cost), ...line })),
      ...order.orderCombos.map((line) => ({ kind: 'combo' as const, id: line.comboId, name: line.combo?.name ?? 'Combo eliminado', cost: null, ...line })),
    ];
    // A coupon lowers the total, not the price written in each line.
    const values = share(value, bought.map(({ quantity, unitPrice }) => quantity * unitPrice));
    return {
      channel: 'web', id: String(order.id), time: order.createdAt.getTime(), value, charges: null,
      cost: bought.length ? whole(bought.map(({ cost, quantity }) => cost && cost * quantity)) : null,
      lines: bought.map(({ kind, id, name, quantity }, index) => ({ kind, id, name, units: quantity, value: values[index] })),
    };
  });
}

/** The paid orders of Mercado Libre, by the day of the sale. Several orders in one box pay its shipping once. */
export function channelSales(orders: ChannelOrder[], links: Map<string, Linked>): PanelSale[] {
  const paid = orders.map((order) => ({ order, ...orderAmounts(order, null) })).filter((sale) => sale.paid && sale.gross !== null);
  const boxes = new Map<string, typeof paid>();
  for (const sale of paid) {
    const box = sale.order.shipmentId ?? sale.order.meliOrderId;
    boxes.set(box, [...(boxes.get(box) ?? []), sale]);
  }
  const shipping = new Map<string, number | null>();
  for (const box of boxes.values()) {
    const cost = box[0].order.realShippingCost ?? null;
    const parts = share(cost ?? 0, box.map(({ gross }) => gross!));
    box.forEach(({ order }, index) => shipping.set(order.meliOrderId, cost === null ? null : parts[index]));
  }

  return paid.map(({ order, gross, commission }) => {
    const items = order.rawPayload?.order_items ?? [];
    const lines = items.map((item) => {
      const link = links.get(String(item.item?.id));
      const units = item.quantity ?? 0;
      return { kind: link?.kind ?? 'other' as const, id: link?.id ?? String(item.item?.id), name: link?.name ?? item.item?.title ?? 'Publicación sin nombre', units, value: (item.unit_price ?? 0) * units, cost: link ? known(link.cost) : null };
    });
    return {
      channel: 'meli', id: order.meliOrderId, time: Date.parse(order.rawPayload?.date_created ?? order.rawPayload?.date_closed ?? ''), value: gross!,
      charges: whole([commission, shipping.get(order.meliOrderId) ?? null]),
      cost: known(order.purchaseCost) ?? (lines.length ? whole(lines.map(({ cost, units }) => cost && cost * units)) : null),
      lines: lines.map(({ kind, id, name, units, value }) => ({ kind, id, name, units, value })),
    };
  });
}

export const between = (sales: PanelSale[], start: number, end: number) => sales.filter(({ time }) => time >= start && time <= end);

export function totals(sales: PanelSale[]) {
  const charged = sales.filter(({ charges }) => charges !== null), costed = sales.filter(({ cost }) => cost !== null);
  const profited = costed.filter(({ channel, charges }) => channel === 'web' || charges !== null);
  return {
    count: sales.length,
    units: sum(sales.flatMap(({ lines }) => lines.map(({ units }) => units))),
    value: sum(sales.map(({ value }) => value)),
    charges: sum(charged.map(({ charges }) => charges!)), charged: charged.length, chargedValue: sum(charged.map(({ value }) => value)),
    cost: sum(costed.map(({ cost }) => cost!)), costed: costed.length,
    profit: sum(profited.map(({ value, charges, cost }) => value - (charges ?? 0) - cost!)), profited: profited.length,
  };
}
export type Totals = ReturnType<typeof totals>;

export function bySlice(sales: PanelSale[], slices: Slice[]) {
  return slices.map((slice) => {
    const inside = between(sales, slice.start, slice.end);
    const of = (channel: Channel) => { const own = inside.filter((sale) => sale.channel === channel); return { value: sum(own.map(({ value }) => value)), count: own.length }; };
    return { ...slice, web: of('web'), meli: of('meli') };
  });
}
export type SalesSlice = ReturnType<typeof bySlice>[number];

/** What sells the most, adding both channels. `web` and `meli` are units. */
export function bestSellers(sales: PanelSale[]) {
  const found = new Map<string, SaleLine & Record<Channel, number>>();
  for (const { channel, lines } of sales) for (const line of lines) {
    const key = `${line.kind}:${line.id}`, item = found.get(key) ?? { ...line, units: 0, value: 0, web: 0, meli: 0 };
    item.units += line.units;
    item.value += line.value;
    item[channel] += line.units;
    found.set(key, item);
  }
  return [...found.values()].sort((a, b) => b.units - a.units || b.value - a.value);
}

export type ComboContents = Map<string, { productId: string; quantity: number }[]>;

/** Units that left the shelf for each part, also inside a combo, and when the last one did. */
export function partsSold(sales: PanelSale[], combos: ComboContents) {
  const units = new Map<string, number>(), last = new Map<string, number>();
  for (const { time, lines } of sales) for (const line of lines) {
    const parts = line.kind === 'product' ? [{ productId: line.id, quantity: 1 }] : line.kind === 'combo' ? combos.get(line.id) ?? [] : [];
    for (const { productId, quantity } of parts) {
      units.set(productId, (units.get(productId) ?? 0) + quantity * line.units);
      last.set(productId, Math.max(last.get(productId) ?? 0, time));
    }
  }
  return { units, last };
}
