import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { reconcileOrders } from '@/lib/meli/reconcile';
import { drainMeliJobs } from '@/lib/meli/jobs';
import { prisma } from '@/lib/prisma';
import { updateDispatchQueue } from '@/lib/meli/dispatchService';
import { captureStock } from '@/lib/meli/stockCapture';
import { bulkSyncAutoSchedule } from '@/lib/meli/sync';
import { verifyAdminToken } from '@/lib/auth';
import { COOKIE_NAME } from '@/config/admin';

async function isAuthorized(req: NextRequest): Promise<boolean> {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization');
  if (secret && auth === `Bearer ${secret}`) {
    return true;
  }

  // Also allow execution from admin dashboard session
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (token) {
      await verifyAdminToken(token);
      return true;
    }
  } catch {
    // not valid admin cookie
  }

  return false;
}

export const maxDuration = 120;

/**
 * GET or POST /api/cron/meli-sync
 * Reconciles orders, drains durable jobs and updates linked inventory only.
 */
export async function GET(req: NextRequest) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ message: 'No autorizado' }, { status: 401 });
  }

  try {
    const started=Date.now();
    const token = await prisma.meliToken.findUnique({where:{id:1},select:{meliUserId:true,siteId:true}});
    if (!token) return NextResponse.json({ message: 'Conecta Mercado Libre' }, { status: 409 });
    const issues: string[] = [];
    let inventory;
    if (token.siteId==='MCO') {
      try { inventory=await captureStock(token.meliUserId); }
      catch { issues.push('La lectura de inventario quedó pendiente para el siguiente intento.'); }
    }
    let queued = 0;
    try { queued = await reconcileOrders(); }
    catch { issues.push('Revisa la conexión. La conciliación quedó pendiente.'); }
    const jobs = await drainMeliJobs(30);
    if (jobs.errors) issues.push(jobs.errors + ' tareas con errores');
    const result = await bulkSyncAutoSchedule();
    issues.push(...result.errors);
    let dispatch;
    if (token.siteId==='MCO' && Date.now()-started<80000) {
      try {
        dispatch=await updateDispatchQueue(token.meliUserId);
        if (dispatch.failed) issues.push(dispatch.failed+' envíos sin verificar');
      } catch { issues.push('Seguimiento de envíos pendiente.'); }
    }
    const lastRun = { ...(dispatch && {dispatch}), timestamp: new Date().toISOString(), queued, ...(inventory && {inventory}), ...jobs,
      syncedProducts: result.syncedProducts, syncedCombos: result.syncedCombos, errorsCount: issues.length };
    await prisma.meliConfig.update({ where: { id: 1 }, data: { lastRun } });
    return NextResponse.json({ ...lastRun, ok: !issues.length, errors: issues });
  } catch (error) {
    console.error('[cron/meli-sync]', error);
    return NextResponse.json(
      { message: 'Error interno en sincronización MeLi', error: String(error) },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}
