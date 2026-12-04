import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { fetchInsightsForPosts } from '@/lib/meta/graphApi';

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('postId');
  if (!id) return NextResponse.json({ error: 'postId requerido' }, { status: 400 });
  const post = await prisma.socialPost.findUnique({ where: { id } });
  if (!post?.metaPostId) return NextResponse.json({ error: 'Publicación no encontrada' }, { status: 404 });
  const token = await prisma.metaToken.findUnique({ where: { storeId: post.storeId } });
  if (!token?.isValid) return NextResponse.json({ error: 'Reconecta tu cuenta de Meta' }, { status: 401 });
  const metrics = (await fetchInsightsForPosts(token.pageAccessToken, [post])).get(post.metaPostId);
  if (!metrics) return NextResponse.json({ error: 'Métricas no disponibles' }, { status: 502 });
  return NextResponse.json({ postId: post.metaPostId, likes: metrics.like, comments: metrics.comments, shares: metrics.shares });
}
