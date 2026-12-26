import { shortName } from '@/lib/catalog/partName';
import { dispatchRows } from '@/lib/meli/dispatch';
import { dispatchBoard } from '@/lib/meli/dispatchService';
import { prisma } from '@/lib/prisma';
import type { AdminRole } from '@/types/auth';
import { attention, type Task } from './attention';
import { partViews } from './demand';
import { loadSales, loadViews, PART } from './load';
import { lastMonths, monthOf, quarterStart } from './period';
import { between, bySlice, partsSold, totals, type Channel, type PanelSale, type SalesSlice } from './sales';
import { stockValue, toBuy } from './stock';

interface Sold { count: number; value: number }

export interface HomePanel {
  tasks: Task[];
  /** What the catalogue still needs. `unpublished` are parts with units that are not for sale in Mercado Libre. */
  catalogue: { parts: number; withoutCost: number; withoutBrand: number; unpublished?: number };
  /** Only for who runs the shop. */
  sales?: {
    month: { name: string; previousName: string; now: Sold; before: Sold } & Record<Channel, Sold>;
    months: SalesSlice[];
    latest: { channel: Channel; id: string; time: number; value: number; name: string; more: number }[];
  };
}

const sold = (sales: PanelSale[]): Sold => { const { count, value } = totals(sales); return { count, value }; };

/** Mercado Libre as the shop last read it: opening the panel asks nothing outside. */
async function shipmentsNow(now: number) {
  const account = await prisma.meliToken.findUnique({ where: { id: 1 }, select: { siteId: true, meliUserId: true } });
  if (account?.siteId !== 'MCO') return [];
  const { orders, readings } = await dispatchBoard(account.meliUserId);
  return dispatchRows(orders, readings, now);
}

export async function homePanel(role: AdminRole, now = Date.now()): Promise<HomePanel> {
  const owner = role !== 'VENDEDOR';
  const quarter = quarterStart(now), months = lastMonths(6, now);
  const [orders, offers, parts, opened, { sales, contents, listings }, shipments] = await Promise.all([
    prisma.order.findMany({
      where: { status: { in: ['PENDING', 'APPROVED'] }, paymentMethod: { not: 'MERCADO_LIBRE' } },
      select: { id: true, status: true, paymentMethod: true, customerName: true, createdAt: true, stockRestoredAt: true },
    }),
    prisma.flashSale.findMany({ where: { isActive: true, endTime: { gt: new Date(now) } }, select: { name: true, isActive: true, startTime: true, endTime: true } }),
    prisma.product.findMany({ select: PART }),
    loadViews(quarter),
    loadSales(Math.min(quarter, months[0].start)),
    owner ? shipmentsNow(now) : [],
  ]);

  const open = listings.filter(({ status }) => status !== 'CLOSED'), published = new Set(open.map(({ product }) => product?.id));
  const { withoutCost, withoutBrand } = stockValue(parts);
  const panel: HomePanel = {
    tasks: attention({
      orders, shipments, offers, now,
      stopped: owner ? open.filter(({ status }) => status === 'UNDER_REVIEW' || status === 'ERROR').length : 0,
      buy: toBuy(parts, partsSold(between(sales, quarter, now), contents).units, partViews(opened)),
    }),
    catalogue: { parts: parts.length, withoutCost, withoutBrand, ...(owner && { unpublished: parts.filter(({ id, stock }) => stock > 0 && !published.has(id)).length }) },
  };
  if (!owner) return panel;

  const { start, end, previousStart, previousEnd, name, previousName } = monthOf(now);
  const current = between(sales, start, end), of = (channel: Channel) => sold(current.filter((sale) => sale.channel === channel));
  return {
    ...panel,
    sales: {
      month: { name, previousName, now: sold(current), before: sold(between(sales, previousStart, previousEnd)), web: of('web'), meli: of('meli') },
      months: bySlice(sales, months),
      latest: sales.slice(0, 6).map(({ channel, id, time, value, lines }) => ({ channel, id, time, value, name: shortName(lines[0]?.name ?? 'Venta sin detalle', 60), more: Math.max(0, lines.length - 1) })),
    },
  };
}
