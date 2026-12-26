import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { verifyAdminToken } from '@/lib/auth';
import { COOKIE_NAME } from '@/config/admin';
import { prisma } from '@/lib/prisma';
import { meliApi } from '@/lib/meli/client';
import { priceBasis } from '@/lib/meli/priceModel';
import { officialPrice } from '@/lib/meli/officialPrice';
import { processMeliOrder } from '@/lib/meli/sync';
import { markCounted } from '@/lib/meli/inventory';
import { drainMeliJobs } from '@/lib/meli/jobs';

async function authorized() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return false;
  try { await verifyAdminToken(token); return true; } catch { return false; }
}

const forbidden = () => NextResponse.json({ error: 'No autorizado' }, { status: 401 });
export async function GET() {
  if (!await authorized()) return forbidden();
  const [failed, pending, guards] = await Promise.all([
    prisma.job.findMany({ where: { type: { startsWith: 'MELI_' }, status: 'FAILED' },
      orderBy: { id: 'desc' }, take: 30, select: { id: true, type: true, lastError: true, attempts: true } }),
    prisma.job.count({ where: { type: { startsWith: 'MELI_' }, status: { in: ['PROCESSING','PENDING'] } } }),
    prisma.meliPublicationGuard.findMany({ select: { key: true, remoteId: true, createdAt: true } }),
  ]);
  return NextResponse.json({ failed, pending, guards });
}

const amount = z.number().int().nonnegative().max(100000000000);
const action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('counted'), id: z.string().regex(/^\d+$/) }),
  z.object({ action: z.literal('recheck'), id: z.string().regex(/^\d+$/) }),
  z.object({ action: z.literal('retry'), id: z.number().int().positive() }),
  z.object({ action: z.literal('cost'), id: z.string().min(1), cost: amount.positive() }),
  z.object({ action: z.literal('historical'), id: z.string().regex(/^\d+$/), purchaseCost: amount.positive(), operatingCost: amount }),
  z.object({ action: z.literal('quote'), id: z.string().min(1), scenarioPrice: amount.positive().optional() }),
]);

export async function POST(req: Request) {
  if (!await authorized()) return forbidden();
  const parsed = action.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Revisa los valores. Van en pesos, sin centavos.' }, { status: 400 });
  const input = parsed.data;
  try {
    switch (input.action) {
      case 'cost':
        await prisma.product.update({ where: { id: input.id }, data: { cost: input.cost } });
        break;
      case 'historical':
        await prisma.meliOrder.update({ where: { meliOrderId: input.id },
          data: { purchaseCost: input.purchaseCost, operatingCost: input.operatingCost } });
        break;
      case 'counted':
        await markCounted(input.id);
        break;
      case 'recheck': {
        await prisma.meliOrder.findFirstOrThrow({ where: { meliOrderId: input.id, stockState: { in: ['shortage', 'unmapped'] } } });
        await processMeliOrder(input.id);
        await drainMeliJobs(6);
        break;
      }
      case 'retry': {
        const result = await prisma.job.updateMany({ where: { id: input.id, type: { startsWith: 'MELI_' }, status: 'FAILED' },
          data: { status: 'PENDING', attempts: 0, nextAttemptAt: new Date(), lastError: null } });
        if (result.count) await drainMeliJobs(4);
        break;
      }
      case 'quote': {
        const p = await prisma.product.findUniqueOrThrow({ where: { id: input.id }, include: { meliListing: true } });
        if (!p.meliListing) return NextResponse.json({ error: 'Elige un repuesto que esté publicado.' }, { status: 400 });
        const item = await meliApi.getItem(p.meliListing.meliItemId);
        const quote = await officialPrice(priceBasis(p.price, p.cost), p.meliListingType, item.category_id ?? p.meliListing.meliCategoryId ?? '', item, input.scenarioPrice);
        return NextResponse.json({ quote, current: item.price });
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const reason = error instanceof Error && !error.message.includes('Prisma') ? error.message.slice(0, 180) : 'No se pudo completar. Intenta otra vez.';
    return NextResponse.json({ error: reason }, { status: 422 });
  }
}
