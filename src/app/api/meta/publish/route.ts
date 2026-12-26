import { NextResponse } from 'next/server';
import { editFacebookPost, metaWords, publishPost, type Platform } from '@/lib/meta/graphApi';
import { prisma } from '@/lib/prisma';
import { rejectWithoutPanelSession } from '@/lib/security/panelSession';

/** Instagram takes a while to prepare a video. */
export const maxDuration = 120;

const PLATFORMS: Platform[] = ['FACEBOOK', 'INSTAGRAM', 'BOTH'];
/** What fits in Instagram. */
const LONGEST = 2200;
const say = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Publishes now, and keeps how it went. */
export async function POST(req: Request) {
  const rejected = await rejectWithoutPanelSession(req);
  if (rejected) return rejected;

  const body = await req.json().catch(() => null) as { mediaUrls?: unknown; caption?: unknown; platform?: unknown; isVideo?: unknown } | null;
  const caption = typeof body?.caption === 'string' ? body.caption.trim() : '', platform = PLATFORMS.find((name) => name === body?.platform), isVideo = body?.isVideo === true;
  const urls = [body?.mediaUrls].flat().filter((url): url is string => typeof url === 'string' && /^https:\/\//.test(url));
  if (!platform) return say('Elige dónde publicar.', 400);
  if (!urls.length) return say('Agrega al menos una foto.', 400);
  if (!caption) return say('Escribe el texto de la publicación.', 400);
  if (platform !== 'FACEBOOK' && caption.length > LONGEST) return say(`En Instagram caben ${LONGEST.toLocaleString('es-CO')} letras y el texto tiene ${caption.length.toLocaleString('es-CO')}.`, 400);

  try {
    const connection = await prisma.metaToken.findUnique({ where: { storeId: 'default' } });
    if (!connection?.isValid) return say('Tu página de Facebook no está conectada.', 409);
    if (platform !== 'FACEBOOK' && !connection.instagramAccountId) return say('Tu cuenta de Instagram no está conectada. Publica solo en Facebook o conéctala primero.', 409);

    const post = await prisma.socialPost.create({ data: { storeId: 'default', platform, status: 'PROCESSING', mediaUrl: urls[0], caption } });
    const keep = (data: { status: string; metaPostId?: string; errorMessage: string | null }) => prisma.socialPost.update({ where: { id: post.id }, data });
    let sent;
    try {
      sent = await publishPost({ token: connection.pageAccessToken, pageId: connection.pageId, instagram: connection.instagramAccountId, urls, caption, platform, isVideo });
    } catch (failure) {
      console.error('[meta/publish] No salió:', failure);
      const reason = metaWords(failure);
      await keep({ status: 'FAILED', errorMessage: reason });
      return say(reason, 502);
    }
    await keep({ status: 'PUBLISHED', metaPostId: sent.id, errorMessage: sent.problem ?? null });
    return NextResponse.json({ id: post.id, problem: sent.problem });
  } catch (error) {
    console.error('[meta/publish]', error);
    return say('No pudimos terminar la publicación. Mira en tu página si salió antes de repetirla.', 500);
  }
}

/** Changes the text of a post that is on Facebook. Instagram does not let anyone do it. */
export async function PUT(req: Request) {
  const rejected = await rejectWithoutPanelSession(req);
  if (rejected) return rejected;

  const body = await req.json().catch(() => null) as { postId?: unknown; caption?: unknown } | null, caption = typeof body?.caption === 'string' ? body.caption.trim() : '';
  if (typeof body?.postId !== 'string' || !caption) return say('Escribe el texto de la publicación.', 400);
  try {
    const [post, connection] = await Promise.all([prisma.socialPost.findUnique({ where: { id: body.postId } }), prisma.metaToken.findUnique({ where: { storeId: 'default' } })]);
    if (!post?.metaPostId || post.platform === 'INSTAGRAM') return say('Esa publicación no está en Facebook.', 404);
    if (!connection?.isValid) return say('Tu página de Facebook no está conectada.', 409);
    await editFacebookPost(connection.pageAccessToken, post.metaPostId.split(',')[0], caption);
    return NextResponse.json(await prisma.socialPost.update({ where: { id: post.id }, data: { caption } }));
  } catch (error) {
    console.error('[meta/publish] No se cambió el texto:', error);
    return say(metaWords(error), 502);
  }
}
