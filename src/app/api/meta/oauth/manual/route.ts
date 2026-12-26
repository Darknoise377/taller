import { NextResponse } from 'next/server';
import { metaWords, pageName } from '@/lib/meta/graphApi';
import { prisma } from '@/lib/prisma';
import { rejectWithoutPanelSession } from '@/lib/security/panelSession';

const words = (value: unknown) => typeof value === 'string' ? value.trim() : '';

/** Connects a page with a key made in the tools of Facebook. */
export async function POST(req: Request) {
  const rejected = await rejectWithoutPanelSession(req);
  if (rejected) return rejected;

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const pageAccessToken = words(body?.pageAccessToken), pageId = words(body?.pageId), instagram = words(body?.instagramAccountId);
  if (!pageAccessToken || !/^\d+$/.test(pageId) || (instagram && !/^\d+$/.test(instagram))) return NextResponse.json({ error: 'Escribe la clave y el número de la página.' }, { status: 400 });
  try {
    await pageName(pageAccessToken, pageId);
  } catch (error) {
    // The one that works is not lost.
    return NextResponse.json({ error: `Facebook no aceptó esa clave para esa página. ${metaWords(error)}` }, { status: 400 });
  }
  try {
    const data = { userAccessToken: pageAccessToken, pageAccessToken, pageId, instagramAccountId: instagram || null, expiresAt: null, isValid: true };
    await prisma.metaToken.upsert({ where: { storeId: 'default' }, create: { storeId: 'default', ...data }, update: data });
    return NextResponse.json({ connected: true });
  } catch (error) {
    console.error('[meta/oauth/manual]', error);
    return NextResponse.json({ error: 'No pudimos guardar la conexión. Intenta otra vez.' }, { status: 500 });
  }
}
