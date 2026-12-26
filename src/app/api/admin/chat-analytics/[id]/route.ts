import { NextResponse, type NextRequest } from 'next/server';
import { hasRole } from '@/config/adminMenu';
import { asRow, cityOf, references, type Talk } from '@/lib/panel/conversations';
import { prisma } from '@/lib/prisma';
import { getRequestActorFromCookie } from '@/lib/security/auditDb';

/** What is read of a conversation that has gone on for years. */
const LAST = 400;

/** One conversation, until its last message. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getRequestActorFromCookie(req);
  if (!actor || !hasRole(actor.role, 'ADMIN')) return NextResponse.json({ error: actor ? 'Tu usuario no puede leer las conversaciones.' : 'No autorizado' }, { status: actor ? 403 : 401 });
  try {
    const session = await prisma.chatSession.findUnique({
      where: { id: Number((await params).id) || 0 }, select: { id: true, phone: true, messages: { orderBy: { id: 'desc' }, take: LAST, select: { id: true, role: true, content: true, metadata: true, createdAt: true } } },
    });
    if (!session?.messages.length) return NextResponse.json({ error: 'Esa conversación ya no existe.' }, { status: 404 });
    const messages = session.messages.reverse(), found = await prisma.order.findMany({ where: { referenceCode: { in: references(messages) } }, select: { id: true, referenceCode: true } });
    const talk: Talk = {
      ...asRow({ ...session, messages }, new Map(found.map(({ id, referenceCode }) => [referenceCode, id])), Date.now()), city: cityOf(messages),
      messages: messages.flatMap(({ id, role, content, createdAt }) => role === 'user' || role === 'assistant' ? [{ id, mine: role === 'assistant', text: content, time: createdAt.toISOString() }] : []),
    };
    return NextResponse.json(talk, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[conversaciones] No se pudo leer una:', error);
    return NextResponse.json({ error: 'No pudimos leer esa conversación. Intenta otra vez.' }, { status: 500 });
  }
}
