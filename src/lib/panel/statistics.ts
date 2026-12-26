import { shortName } from '@/lib/catalog/partName';
import { prisma } from '@/lib/prisma';
import { SEARCHED_FIELDS } from '@/lib/search/productSearch';
import { channelOf, saysNothing, type TalkChannel } from './conversations';
import { partViews, searchDemand, searchesMade, type Asked } from './demand';
import { loadSales, loadViews, PART } from './load';
import { periodOf, quarterStart, type PeriodDays } from './period';
import { bestSellers, between, bySlice, partsSold, totals, type Channel } from './sales';
import { stillParts, stockValue, toBuy } from './stock';

/** Rows of each list: what goes after is not going to be done today. */
const ROWS = 12;
const named = <T extends { name: string }>(row: T): T => ({ ...row, name: shortName(row.name, 70) });
const asked = (rows: Asked[]) => ({ count: rows.length, times: rows.reduce((all, { times }) => all + times, 0), rows: rows.slice(0, ROWS).map((row) => row.name ? named({ ...row, name: row.name }) : row) });
const add = (rows: { path: string; count: number }[], wanted: (path: string) => boolean) => rows.reduce((all, { path, count }) => wanted(path) ? all + count : all, 0);
const isItem = (path: string) => /^\/(products|combos)\//.test(path);

/** What each visit does, counted once per visit since the store knows how to. */
const STEPS = { visits: '/visita', parts: '/repuesto', carts: '/carrito', checkouts: '/checkout', contacts: '/whatsapp' } as const;

/** Everything that the statistics of a period show, with the same rules as the first page of the panel. */
export async function statistics(days: PeriodDays, now = Date.now()) {
  const period = periodOf(days, now), { start, end, previousStart, previousEnd } = period;
  const quarter = quarterStart(now), from = (time: number) => ({ gte: new Date(time) });
  const [parts, { sales, contents }, pending, views, viewsBefore, viewsQuarter, searches, messages, profiles, first] = await Promise.all([
    prisma.product.findMany({ select: { ...PART, ...SEARCHED_FIELDS } }),
    loadSales(Math.min(previousStart, quarter)),
    prisma.order.findMany({ where: { status: 'PENDING', paymentMethod: { not: 'MERCADO_LIBRE' }, createdAt: from(start) }, select: { total: true, shippingCost: true } }),
    loadViews(start),
    loadViews(previousStart, previousEnd),
    loadViews(quarter),
    prisma.searchLog.findMany({ where: { createdAt: from(previousStart) }, select: { query: true, createdAt: true } }),
    prisma.chatMessage.findMany({ where: { role: 'user', createdAt: from(previousStart) }, select: { content: true, createdAt: true, session: { select: { id: true, phone: true } } }, orderBy: { createdAt: 'asc' } }),
    prisma.chatMessage.findMany({ where: { role: 'profile', createdAt: from(start) }, select: { sessionId: true, metadata: true } }),
    prisma.pageView.findFirst({ where: { path: STEPS.visits }, select: { createdAt: true }, orderBy: { createdAt: 'asc' } }),
  ]);

  const byId = new Map(parts.map((part) => [part.id, part]));
  const current = between(sales, start, end), previous = between(sales, previousStart, previousEnd);
  const of = (channel: Channel) => totals(current.filter((sale) => sale.channel === channel));
  const best = bestSellers(current).map((line) => ({ ...line, stock: line.kind === 'product' ? byId.get(line.id)?.stock : undefined }));

  const sold = partsSold(current, contents).units, seen = partViews(views);
  const made = searchesMade(searches), inPeriod = made.filter(({ time }) => time >= start);
  const demand = searchDemand(inPeriod, parts);
  const counted = first && Math.max(start, first.createdAt.getTime());

  // The shelf does not depend on the period: it is the same count that the first page gives.
  const quarterSales = partsSold(between(sales, quarter, now), contents), quarterViews = partViews(viewsQuarter);
  const buy = toBuy(parts, quarterSales.units, quarterViews), still = stillParts(parts, quarterSales.last, quarterViews, quarter);

  const talks = new Map<number, { id: number; channel: TalkChannel; time: number; text: string }>();
  const before = new Set<number>();
  for (const { content, createdAt, session } of messages) {
    const time = createdAt.getTime();
    if (time < start) { if (time <= previousEnd) before.add(session.id); continue; }
    const talk = talks.get(session.id);
    if (!talk || saysNothing(talk.text)) talks.set(session.id, { id: session.id, channel: channelOf(session.phone), time, text: content.trim().slice(0, 160) });
    else talk.time = time;
  }
  const heard = [...talks.values()].sort((a, b) => b.time - a.time);

  return {
    period,
    sales: {
      now: totals(current), before: totals(previous), web: of('web'), meli: of('meli'),
      slices: bySlice(current, period.slices),
      pending: { count: pending.length, value: pending.reduce((all, { total, shippingCost }) => all + total - shippingCost, 0) },
      best: best.slice(0, ROWS).map(named),
      withoutCost: best.filter(({ kind, id }) => kind === 'product' && byId.has(id) && !byId.get(id)!.cost).slice(0, ROWS).map(named),
    },
    demand: {
      opened: { now: add(views, isItem), before: add(viewsBefore, isItem) },
      searches: { now: inPeriod.length, before: made.filter(({ time }) => time < start && time <= previousEnd).length },
      missing: asked(demand.missing), soldOut: asked(demand.soldOut), found: asked(demand.found),
      viewed: [...seen].flatMap(([id, count]) => { const part = byId.get(id); return part ? [named({ id, name: part.name, views: count, sold: sold.get(id) ?? 0, stock: part.stock })] : []; })
        .sort((a, b) => b.views - a.views).slice(0, ROWS),
      steps: counted ? {
        since: counted,
        ...Object.fromEntries(Object.entries(STEPS).map(([step, path]) => [step, add(views, (opened) => opened === path)])) as Record<keyof typeof STEPS, number>,
        paid: current.filter(({ channel, time }) => channel === 'web' && time >= counted).length,
      } : null,
    },
    stock: {
      value: stockValue(parts),
      buy: { count: buy.length, rows: buy.slice(0, ROWS).map(({ id, name, stock, sold, views }) => named({ id, name, stock, sold, views })) },
      still: { count: still.length, money: still.reduce((all, { money }) => all + money, 0), rows: still.slice(0, ROWS).map(({ id, name, stock, money, views }) => named({ id, name, stock, money, views })) },
    },
    assistant: {
      now: talks.size, before: before.size,
      channels: heard.reduce((all, { channel }) => ({ ...all, [channel]: all[channel] + 1 }), { whatsapp: 0, messenger: 0, web: 0 }),
      orders: new Set(profiles.flatMap(({ sessionId, metadata }) => (metadata as { orderReference?: string } | null)?.orderReference ? [sessionId] : [])).size,
      latest: heard.slice(0, 8),
    },
  };
}
export type Statistics = Awaited<ReturnType<typeof statistics>>;
