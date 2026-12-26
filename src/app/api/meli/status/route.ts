/**
 * GET  /api/meli/status   – returns MeLi connection info
 * DELETE /api/meli/status – disconnects (deletes stored tokens)
 */
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getMeliConnectionStatus, disconnectMeli } from '@/lib/meli/auth';
import { verifyAdminToken } from '@/lib/auth';
import { COOKIE_NAME } from '@/config/admin';

async function requireAdmin() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  const denied = new Response('No autorizado', { status: 401 });
  if (!token) throw denied;
  await verifyAdminToken(token).catch(() => { throw denied; });
}

export async function GET() {
  try {
    await requireAdmin();
    const status = await getMeliConnectionStatus();
    return NextResponse.json(status);
  } catch (err) {
    if (err instanceof Response) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    return NextResponse.json({ error: 'No se pudo consultar la conexión. Intenta otra vez.' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    await requireAdmin();
    await disconnectMeli();
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof Response) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    return NextResponse.json({ error: 'No se pudo desconectar. Intenta otra vez.' }, { status: 500 });
  }
}
