/**
 * POST /api/webhooks/meli
 *
 * MeLi sends notifications here for:
 *   - orders_v2  (new / updated orders)
 *   - items      (listing status changes)
 *   - shipments  (shipping updates)
 *
 * MeLi does not sign these notifications: `x-signature` belongs to Mercado Pago. A notice is
 * therefore only a hint. It must name the connected seller and a known resource, and the job
 * reads that resource again with the seller's own token before anything changes.
 * Docs: https://developers.mercadolibre.com.ar/es_ar/productos-recibe-notificaciones
 *
 * Acknowledge only after durable storage, and always with 200 for notices that are ignored:
 * MeLi turns off a topic whose URL keeps failing.
 */
import { NextResponse, after } from 'next/server';
import { prisma } from '@/lib/prisma';
import { drainMeliJobs, queueNotice } from '@/lib/meli/jobs';
import { readNotice } from '@/lib/meli/notices';

export async function POST(req: Request) {
  const raw = await req.text().catch(() => '');
  // A real notice has a few hundred bytes.
  if (!raw || raw.length > 10000) return NextResponse.json({ ignored: true });
  try {
    const account = await prisma.meliToken.findUnique({ where: { id: 1 }, select: { meliUserId: true } });
    const notice = readNotice(raw, { seller: account?.meliUserId, appId: process.env.MELI_APP_ID?.trim() });
    if (!notice) return NextResponse.json({ ignored: true });
    if (!await queueNotice(notice)) console.warn('[meli/webhook] too many notices waiting: left to reconciliation');
  } catch {
    return NextResponse.json({ error: 'No se pudo guardar el aviso' }, { status: 503 });
  }
  after(async () => { await drainMeliJobs(6); });
  return NextResponse.json({ ok: true });
}
