import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  publishToFacebook,
  createInstagramMediaContainer,
  publishInstagramContainer,
  fetchInsightsForPosts,
  editFacebookPost,
} from '@/lib/meta/graphApi';
import cloudinary from '@/lib/cloudinary';

const validPlatforms = ['FACEBOOK', 'INSTAGRAM', 'BOTH'];

export async function POST(req: Request) {
  try {
    const contentType = req.headers.get('content-type') || '';

    let storeId: string, mediaUrls: string | string[] = [], caption: string, platform = 'BOTH', isVideo = false;

    let file: File | null = null;
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      storeId = form.get('storeId') as string;
      caption = form.get('caption') as string;
      platform = (form.get('platform') as string) || 'BOTH';
      isVideo = form.get('isVideo') === 'true';

      file = form.get('file') as File | null;
    } else {
      ({ storeId, mediaUrls, caption, platform, isVideo } = await req.json());
    }

    if (typeof storeId !== 'string' || typeof caption !== 'string' || !caption.trim()) {
      return NextResponse.json({ error: 'storeId y caption son requeridos' }, { status: 400 });
    }

    if (!validPlatforms.includes(platform)) {
      return NextResponse.json({ error: 'platform debe ser FACEBOOK, INSTAGRAM o BOTH' }, { status: 400 });
    }

    const token = await prisma.metaToken.findUnique({ where: { storeId } });

    if (!token || !token.isValid) {
      return NextResponse.json({ error: 'Token de Meta no configurado o inválido' }, { status: 401 });
    }

    if (platform !== 'FACEBOOK' && !token.instagramAccountId) {
      return NextResponse.json({ error: 'Conecta Instagram antes de seleccionar este destino.' }, { status: 400 });
    }

    if (file) {
      if (typeof file === 'string' || !file.size || !/^(image|video)\//.test(file.type)) {
        return NextResponse.json({ error: 'Selecciona una imagen o un video válido.' }, { status: 400 });
      }
      isVideo = file.type.startsWith('video/');
      const arrayBuffer = await file.arrayBuffer();
      const uploaded = await new Promise<{ secure_url: string }>((resolve, reject) => {
        cloudinary.uploader.upload_stream(
          { resource_type: isVideo ? 'video' : 'image', folder: 'meta-publish' },
          (err, result) => {
            if (err || !result?.secure_url) reject(err || new Error('Upload failed'));
            else resolve(result);
          }
        ).end(Buffer.from(arrayBuffer));
      });
      mediaUrls = [uploaded.secure_url];
    }

    const urls = [...new Set(Array.isArray(mediaUrls) ? mediaUrls : [mediaUrls])];
    if (!urls.length || urls.length > (isVideo ? 1 : 10) || urls.some(url => typeof url !== 'string' || !/^https?:\/\//i.test(url))) {
      return NextResponse.json({ error: 'Selecciona de 1 a 10 imágenes o un solo video con URL válida.' }, { status: 400 });
    }

    const destinations = platform === 'BOTH' ? ['FACEBOOK', 'INSTAGRAM'] : [platform];
    const results = [];
    for (const destination of destinations) {
      const post = await prisma.socialPost.create({
        data: { storeId, platform: destination, status: 'PROCESSING', mediaUrl: urls[0], caption: caption.trim() },
      });
      let metaPostId: string | null = null;
      let errorMessage: string | null = null;
      try {
        if (destination === 'FACEBOOK') {
          metaPostId = await publishToFacebook(token.pageAccessToken, token.pageId, urls, caption.trim(), isVideo);
        } else {
          const account = token.instagramAccountId!;
          const container = await createInstagramMediaContainer(token.pageAccessToken, account, urls, caption.trim(), isVideo);
          if (container) metaPostId = await publishInstagramContainer(token.pageAccessToken, account, container, isVideo);
        }
        if (!metaPostId) errorMessage = 'Meta no confirmó la publicación.';
      } catch {
        errorMessage = 'Se perdió la comunicación con Meta. Verifica la red antes de reintentar.';
      }
      await prisma.socialPost.update({ where: { id: post.id }, data: {
        status: metaPostId ? 'PUBLISHED' : 'FAILED', metaPostId, errorMessage,
      } });
      results.push({ platform: destination, postId: post.id, published: !!metaPostId });
    }
    const successes = results.filter(r => r.published);
    const message = results.map(r => r.platform + (r.published ? ' publicado' : ' sin confirmar')).join(' · ');
    return NextResponse.json({ results, postId: results[0].postId, message, error: successes.length ? undefined : message },
      { status: successes.length === results.length ? 200 : successes.length ? 207 : 502 });
  } catch (err) {
    console.error('Publish endpoint error:', err);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const { postId, caption } = await req.json();

    if (!postId || !caption) {
      return NextResponse.json({ error: 'postId y caption son requeridos' }, { status: 400 });
    }

    const post = await prisma.socialPost.findUnique({ where: { id: postId } });
    if (!post || !post.metaPostId) {
      return NextResponse.json({ error: 'Publicación no encontrada' }, { status: 404 });
    }

    if (post.platform !== 'FACEBOOK') {
      return NextResponse.json({ error: 'La edición está disponible para publicaciones individuales de Facebook.' }, { status: 400 });
    }
    const token = await prisma.metaToken.findUnique({ where: { storeId: post.storeId } });
    if (!token?.isValid) {
      return NextResponse.json({ error: 'Token no configurado' }, { status: 401 });
    }

    const success = await editFacebookPost(token.pageAccessToken, post.metaPostId, caption);
    if (!success) {
      return NextResponse.json({ error: 'Error editando en Meta' }, { status: 500 });
    }

    await prisma.socialPost.update({
      where: { id: postId },
      data: { caption, updatedAt: new Date() },
    });

    return NextResponse.json({ message: 'Actualizado exitosamente' });
  } catch {
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const postId = searchParams.get('postId');

    const storeId = searchParams.get('storeId') || 'default';
    const posts = postId
      ? await prisma.socialPost.findMany({ where: { id: postId } })
      : await prisma.socialPost.findMany({ where: { storeId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 100 });
    if (postId && !posts[0]?.metaPostId) {
      return NextResponse.json({ error: 'Publicación no encontrada' }, { status: 404 });
    }
    const token = await prisma.metaToken.findUnique({ where: { storeId: posts[0]?.storeId ?? storeId } });
    const counts = token?.isValid ? await fetchInsightsForPosts(token.pageAccessToken, posts) : new Map();
    const rows = posts.map(p => ({ ...p, insights: counts.get(p.metaPostId ?? '') ?? null }));
    return NextResponse.json(postId ? { insights: rows[0].insights } : { posts: rows });
  } catch {
    return NextResponse.json({ error: 'Error obteniendo datos' }, { status: 500 });
  }
}