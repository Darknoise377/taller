import { NextRequest, NextResponse } from 'next/server';
import { expireStalePendingWompiOrders } from '@/lib/orders/expirePendingOrders';
import { drainMeliJobs } from '@/lib/meli/jobs';

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return process.env.NODE_ENV !== 'production';
  }
  const auth = req.headers.get('authorization');
  return auth === `Bearer ${secret}`;
}

/**
 * GET /api/cron/expire-pending-orders (vercel.json, every 15 minutes)
 * Cancels the orders that nobody paid and puts their units back on sale, also in Mercado Libre.
 */
export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ message: 'No autorizado' }, { status: 401 });
  }

  try {
    const result = await expireStalePendingWompiOrders();
    // What fails here stays queued for meli-sync.
    await drainMeliJobs().catch((error) => console.warn('[cron/expire-pending-orders] Mercado Libre queda para después:', error));

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error('[cron/expire-pending-orders]', error);
    return NextResponse.json({ message: 'Error interno' }, { status: 500 });
  }
}
