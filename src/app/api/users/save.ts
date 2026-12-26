import { NextResponse } from 'next/server';
import { hasRole } from '@/config/adminMenu';
import { hashPassword } from '@/lib/auth/hash';
import { readUser, type PanelUser, type UserRole } from '@/lib/panel/users';
import { prisma } from '@/lib/prisma';
import { getRequestActorFromCookie, writeSecurityAuditLog } from '@/lib/security/auditDb';

const no = (error: string, status = 400) => NextResponse.json({ error }, { status });
const SHOWN = { id: true, email: true, name: true, role: true, createdAt: true, _count: { select: { orders: true } } } as const;
type Found = { id: string; email: string; name: string | null; role: UserRole; createdAt: Date; _count: { orders: number } };
const shown = ({ id, email, name, role, createdAt, _count }: Found): PanelUser => ({ id, email, name, role, createdAt: createdAt.toISOString(), orders: _count.orders });

type Actor = NonNullable<Awaited<ReturnType<typeof getRequestActorFromCookie>>>;
interface Work { actor: Actor; log: (reason: string, metadata: Record<string, unknown>) => Promise<void> }

/** Only the main administrator, also when a route is called without going through the middleware. */
export async function asOwner(req: Request, failure: string, work: (tools: Work) => Promise<NextResponse>) {
  const actor = await getRequestActorFromCookie(req);
  if (!actor || !hasRole(actor.role, 'SUPERADMIN')) return no('Solo el administrador principal maneja los usuarios.', actor ? 403 : 401);
  const log: Work['log'] = (reason, metadata) => writeSecurityAuditLog({
    action: 'SENSITIVE_ACTION', path: new URL(req.url).pathname, method: req.method, actorId: actor.id, actorEmail: actor.email, actorRole: actor.role, reason, metadata,
    ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim(), userAgent: req.headers.get('user-agent') ?? undefined,
  });
  try {
    return await work({ actor, log });
  } catch (error) {
    if ((error as { code?: string })?.code === 'P2002') return no('Ya hay una cuenta con ese correo.', 409);
    console.error(`[usuarios] ${failure}`, error);
    return no(failure, 500);
  }
}

export const listUsers = async () => NextResponse.json((await prisma.user.findMany({ select: SHOWN, orderBy: { createdAt: 'desc' } })).map(shown), { headers: { 'Cache-Control': 'private, no-store' } });

export async function createUser(body: Record<string, unknown>, { log }: Work) {
  const read = readUser(body, true);
  if ('error' in read) return no(read.error);
  const { password = '', ...data } = read.data, user = shown(await prisma.user.create({ data: { ...data, password: await hashPassword(password) }, select: SHOWN }));
  await log('Created user', { targetUserId: user.id, targetName: user.name, targetRole: user.role });
  return NextResponse.json(user, { status: 201 });
}

/** `body` may bring only what changes. */
export async function changeUser(id: string, body: Record<string, unknown>, { actor, log }: Work) {
  const saved = await prisma.user.findUnique({ where: { id }, select: { email: true, name: true, role: true } });
  if (!saved) return no('Ese usuario ya no existe.', 404);
  // Some accounts have no name yet: changing something else must not ask for it.
  const read = readUser({ email: saved.email, name: saved.name || saved.email, role: saved.role, ...body }, false);
  if ('error' in read) return no(read.error);
  if (id === actor.id && read.data.role !== saved.role) return no('No puedes cambiar tu propio permiso. Pídeselo a otro administrador principal.', 409);
  const { password, ...data } = read.data, user = shown(await prisma.user.update({ where: { id }, data: { ...data, ...(password && { password: await hashPassword(password) }) }, select: SHOWN }));
  await log('Updated user', { targetUserId: id, targetName: user.name, ...(user.role !== saved.role && { targetRole: user.role }) });
  return NextResponse.json(user);
}

export async function removeUser(id: string, { actor, log }: Work) {
  if (id === actor.id) return no('No puedes eliminar tu propia cuenta.', 409);
  const saved = await prisma.user.findUnique({ where: { id }, select: { email: true, name: true } });
  if (saved) {
    await prisma.user.delete({ where: { id } });
    await log('Deleted user', { targetUserId: id, targetName: saved.name, targetEmail: saved.email });
  }
  return NextResponse.json({ success: true });
}
