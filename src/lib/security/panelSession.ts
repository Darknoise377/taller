import { NextResponse } from 'next/server';
import { getRequestActorFromCookie } from '@/lib/security/auditDb';

/**
 * The answer for a request that has no panel session, or null when it has one.
 * The middleware already asks for the session and the role: with this, a route left out of its list stays closed.
 */
export async function rejectWithoutPanelSession(req: Request): Promise<NextResponse | null> {
  return (await getRequestActorFromCookie(req)) ? null : NextResponse.json({ error: 'No autorizado' }, { status: 401 });
}
