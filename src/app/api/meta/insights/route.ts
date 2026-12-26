import { NextResponse } from 'next/server';
import { postReactions } from '@/lib/meta/graphApi';
import { prisma } from '@/lib/prisma';
import { rejectWithoutPanelSession } from '@/lib/security/panelSession';

/** How a post did and where it is, asked to Facebook or Instagram: `?postId=`. */
export async function GET(req: Request) {
  const rejected = await rejectWithoutPanelSession(req);
  if (rejected) return rejected;
  try {
    const id = new URL(req.url).searchParams.get('postId') ?? '';
    const [post, connection] = await Promise.all([prisma.socialPost.findUnique({ where: { id } }), prisma.metaToken.findUnique({ where: { storeId: 'default' } })]);
    if (!post?.metaPostId || !connection) return NextResponse.json({ error: 'Esa publicación no está en las redes.' }, { status: 404 });
    return NextResponse.json(await postReactions(connection.pageAccessToken, post.metaPostId.split(',')[0], post.platform === 'INSTAGRAM'), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[meta/insights]', error);
    return NextResponse.json({ error: 'No pudimos ver cómo le fue. Intenta otra vez.' }, { status: 500 });
  }
}
