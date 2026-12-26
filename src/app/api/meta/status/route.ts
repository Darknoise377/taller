import { NextResponse } from 'next/server';
import { isTokenInvalidError, MetaError, metaWords, pageName } from '@/lib/meta/graphApi';
import type { Connection } from '@/lib/panel/social';
import { prisma } from '@/lib/prisma';
import { rejectWithoutPanelSession } from '@/lib/security/panelSession';

/** Whether posts can go out, asking Facebook: what was kept when connecting does not say it. */
export async function GET(req: Request) {
  const rejected = await rejectWithoutPanelSession(req);
  if (rejected) return rejected;
  const say = (connection: Connection) => NextResponse.json(connection, { headers: { 'Cache-Control': 'private, no-store' } });
  try {
    const kept = await prisma.metaToken.findUnique({ where: { storeId: 'default' }, select: { isValid: true, pageAccessToken: true, pageId: true, instagramAccountId: true } });
    if (!kept?.isValid) return say({ connected: false });
    let page: string | undefined;
    try {
      page = await pageName(kept.pageAccessToken, kept.pageId);
    } catch (error) {
      if (error instanceof MetaError && isTokenInvalidError(error.code)) return say({ connected: false, problem: metaWords(error) });
    }
    return say({ connected: true, page, instagram: !!kept.instagramAccountId });
  } catch (error) {
    console.error('[meta/status]', error);
    return NextResponse.json({ error: 'No pudimos ver la conexión con Facebook. Intenta otra vez.' }, { status: 500 });
  }
}
