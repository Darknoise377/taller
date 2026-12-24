import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { rejectWithoutPanelSession } from '@/lib/security/panelSession';

export async function GET(req: NextRequest) {
  const rejected = await rejectWithoutPanelSession(req);
  if (rejected) return rejected;

  const storeId = req.nextUrl.searchParams.get('storeId') || 'default';

  try {
    const posts = await prisma.socialPost.findMany({
      where: { storeId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return NextResponse.json({ posts });
  } catch (err) {
    console.error('[meta/posts]', err);
    return NextResponse.json({ error: 'Error al cargar publicaciones' }, { status: 500 });
  }
}