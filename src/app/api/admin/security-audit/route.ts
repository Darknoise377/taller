import { NextResponse, type NextRequest } from 'next/server';
import { hasRole } from '@/config/adminMenu';
import type { AuditPage } from '@/lib/panel/audit';
import { prisma } from '@/lib/prisma';
import { getRequestActorFromCookie } from '@/lib/security/auditDb';

const LIMIT = 25;

/** What was done in the panel, newest first. `q` looks for a person, an address or an order. */
export async function GET(req: NextRequest) {
  const actor = await getRequestActorFromCookie(req);
  if (!actor || !hasRole(actor.role, 'SUPERADMIN')) return NextResponse.json({ error: 'Solo el administrador principal ve este registro.' }, { status: actor ? 403 : 401 });
  const { searchParams } = req.nextUrl, page = Math.max(1, Math.trunc(Number(searchParams.get('page'))) || 1), text = searchParams.get('q')?.trim().slice(0, 80);
  const contains = { contains: text, mode: 'insensitive' as const };
  const where = text ? { OR: [{ actorEmail: contains }, { ip: contains }, { path: contains }, ...['targetName', 'targetEmail', 'referenceCode'].map((name) => ({ metadata: { path: [name], string_contains: text } }))] } : {};
  try {
    const [rows, total] = await Promise.all([
      prisma.securityAuditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * LIMIT, take: LIMIT, select: { id: true, action: true, path: true, method: true, reason: true, actorEmail: true, ip: true, metadata: true, createdAt: true } }),
      prisma.securityAuditLog.count({ where }),
    ]);
    return NextResponse.json({ items: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })), total, page, limit: LIMIT } satisfies AuditPage, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[registro] No se pudo leer:', error);
    return NextResponse.json({ error: 'No se pudo cargar el registro. Intenta otra vez.' }, { status: 500 });
  }
}
