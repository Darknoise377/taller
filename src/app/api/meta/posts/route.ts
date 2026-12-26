import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { rejectWithoutPanelSession } from '@/lib/security/panelSession';

/** What has been published, the last thing first. */
export async function GET(req: NextRequest) {
  const rejected = await rejectWithoutPanelSession(req);
  if (rejected) return rejected;
  try {
    const posts = await prisma.socialPost.findMany({
      where: { storeId: 'default' }, orderBy: { createdAt: 'desc' }, take: 100,
      select: { id: true, platform: true, status: true, metaPostId: true, mediaUrl: true, caption: true, errorMessage: true, createdAt: true },
    });
    return NextResponse.json(posts, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[meta/posts]', error);
    return NextResponse.json({ error: 'No pudimos leer las publicaciones. Intenta otra vez.' }, { status: 500 });
  }
}
