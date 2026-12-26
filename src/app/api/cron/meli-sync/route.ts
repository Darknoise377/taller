import { NextRequest, NextResponse } from 'next/server';
import { reconcileOrders } from '@/lib/meli/reconcile';
import { drainMeliJobs } from '@/lib/meli/jobs';
import { prisma } from '@/lib/prisma';
import { updateDispatchQueue } from '@/lib/meli/dispatchService';
import { captureStock } from '@/lib/meli/stockCapture';
import { bulkSyncAutoSchedule } from '@/lib/meli/sync';
import { verifyAdminToken } from '@/lib/auth/jwt';
import { COOKIE_NAME } from '@/config/admin';
import { hasRole } from '@/config/adminMenu';

/** The daily schedule brings the secret, and the button of the panel the session of an administrator. */
async function refusal(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') === `Bearer ${secret}`) return;
  const session = await verifyAdminToken(req.cookies.get(COOKIE_NAME)?.value ?? '').catch(() => null);
  if (!session) return NextResponse.json({ error: 'Tu sesión terminó. Vuelve a entrar al panel.' }, { status: 401 });
  if (!hasRole(session.role, 'ADMIN')) return NextResponse.json({ error: 'Tu usuario no puede hacer esto. Pídeselo a un administrador.' }, { status: 403 });
}

export const maxDuration = 120;

/**
 * GET or POST /api/cron/meli-sync
 * Reconciles orders, drains durable jobs and updates linked inventory only.
 */
export async function GET(req: NextRequest) {
  const refused = await refusal(req);
  if (refused) return refused;

  try {
    const started=Date.now();
    const token = await prisma.meliToken.findUnique({where:{id:1},select:{meliUserId:true,siteId:true}});
    if (!token) return NextResponse.json({ error: 'Conecta tu cuenta de Mercado Libre para sincronizar.' }, { status: 409 });
    const issues: string[] = [];
    let inventory;
    if (token.siteId==='MCO') {
      try { inventory=await captureStock(token.meliUserId); }
      catch { issues.push('No se pudo anotar cuántas unidades hay hoy'); }
    }
    let queued = 0;
    try { queued = await reconcileOrders(); }
    catch { issues.push('No se pudieron traer las ventas nuevas'); }
    const jobs = await drainMeliJobs(30);
    if (jobs.errors) issues.push(jobs.errors === 1 ? 'Una tarea falló. Si no sale en los próximos intentos, la verás en Control' : jobs.errors + ' tareas fallaron. Las que no salgan en los próximos intentos las verás en Control');
    const result = await bulkSyncAutoSchedule();
    issues.push(...result.errors);
    let dispatch;
    if (token.siteId==='MCO' && Date.now()-started<80000) {
      try {
        dispatch=await updateDispatchQueue(token.meliUserId);
        if (dispatch.failed) issues.push(dispatch.failed===1 ? 'No se pudo consultar un envío' : `No se pudieron consultar ${dispatch.failed} envíos`);
      } catch { issues.push('No se pudieron consultar los envíos'); }
    }
    const lastRun = { ...(dispatch && {dispatch}), timestamp: new Date().toISOString(), queued, ...(inventory && {inventory}), ...jobs,
      syncedProducts: result.syncedProducts, syncedCombos: result.syncedCombos, errorsCount: issues.length };
    await prisma.meliConfig.update({ where: { id: 1 }, data: { lastRun } });
    return NextResponse.json({ ...lastRun, ok: !issues.length, errors: issues });
  } catch (error) {
    console.error('[cron/meli-sync]', error);
    return NextResponse.json(
      { error: 'No se pudo terminar la sincronización. Intenta otra vez en unos minutos.' },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}
