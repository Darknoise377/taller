import { NextResponse, type NextRequest } from 'next/server';
import { hasRole } from '@/config/adminMenu';
import { getAIStatus } from '@/lib/ai-provider';
import { asRow, references } from '@/lib/panel/conversations';
import { periodOf, readDays } from '@/lib/panel/period';
import { prisma } from '@/lib/prisma';
import { getRequestActorFromCookie } from '@/lib/security/auditDb';

const MOST = 200;
const set = (value?: string) => !!value && !value.startsWith('replace_');

/** The conversations with something said in the period: `?dias=7|30|90|365&buscar=`. */
export async function GET(req: NextRequest) {
  const actor = await getRequestActorFromCookie(req);
  if (!actor || !hasRole(actor.role, 'ADMIN')) return NextResponse.json({ error: actor ? 'Tu usuario no puede leer las conversaciones.' : 'No autorizado' }, { status: actor ? 403 : 401 });
  try {
    const now = Date.now(), search = req.nextUrl.searchParams.get('buscar')?.trim().slice(0, 80);
    // By their messages: in WhatsApp a person has one conversation, which starts once and goes on for years.
    const createdAt = { gte: new Date(periodOf(readDays(req.nextUrl.searchParams.get('dias') ?? 30), now).start) }, spoken = { role: { in: ['user', 'assistant'] }, createdAt };
    const sessions = await prisma.chatSession.findMany({
      where: {
        messages: { some: spoken },
        ...(search && { OR: [{ phone: { contains: search.replace(/\s/g, '') } }, { messages: { some: { ...spoken, content: { contains: search, mode: 'insensitive' as const } } } }] }),
      },
      select: { id: true, phone: true, messages: { where: { OR: [{ role: 'profile' }, { createdAt }] }, orderBy: { id: 'asc' }, select: { id: true, role: true, content: true, metadata: true, createdAt: true } } },
      orderBy: { id: 'desc' }, take: MOST,
    });
    const found = await prisma.order.findMany({ where: { referenceCode: { in: sessions.flatMap(({ messages }) => references(messages)) } }, select: { id: true, referenceCode: true } });
    const orders = new Map(found.map(({ id, referenceCode }) => [referenceCode, id]));
    return NextResponse.json({
      rows: sessions.map((session) => asRow(session, orders, now)).sort((a, b) => b.time.localeCompare(a.time)),
      connected: { assistant: getAIStatus().configured, whatsapp: set(process.env.WHATSAPP_API_TOKEN) && !!process.env.WHATSAPP_PHONE_ID },
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[conversaciones] No se pudieron leer:', error);
    return NextResponse.json({ error: 'No pudimos leer las conversaciones. Intenta otra vez.' }, { status: 500 });
  }
}
