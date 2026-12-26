import { signAdminToken, verifyAdminToken } from '@/lib/auth/jwt';
import { prisma } from '@/lib/prisma';
import type { AdminRole, AdminSessionUser } from '@/types/auth';

/**
 * Who a session belongs to today. It asks for the account each time that the panel opens: a session lasts days, and
 * without this somebody who was removed, or who can do less than before, went on as if nothing had happened.
 * `renewed` is the session to keep from now on, when it changed or half of its life has gone.
 */
export async function whoIs(token: string): Promise<{ user: AdminSessionUser; renewed?: string } | null> {
  const session = await verifyAdminToken(token).catch(() => null);
  const account = session && await prisma.user.findUnique({ where: { id: session.uid }, select: { id: true, email: true, name: true, role: true } });
  if (!session || !account || account.role === 'CUSTOMER') return null;
  const user: AdminSessionUser = { ...account, role: account.role as AdminRole };
  const start = session.iat ?? 0, end = session.exp ?? 0, old = Date.now() / 1000 > (start + end) / 2;
  if (!old && session.role === user.role && session.sub === user.email) return { user };
  return { user, renewed: await signAdminToken({ email: user.email, userId: user.id, role: user.role, name: user.name }) };
}
