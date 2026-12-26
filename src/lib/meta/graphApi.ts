const GRAPH = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? 'v22.0'}`;
const MOST_PHOTOS = 10;
const SECOND = 1000;

/** What Facebook or Instagram answered when they did not do something. */
export class MetaError extends Error {
  constructor(message: string, readonly code: number) { super(message); }
}

/** Why it did not work, and what to do about it. */
export function metaWords(error: unknown): string {
  if (!(error instanceof MetaError)) return 'No pudimos comunicarnos con Facebook. Intenta otra vez.';
  const { code, message } = error;
  if (code === 190) return 'La conexión con Facebook venció. Vuelve a conectarla.';
  if (code === 10 || (code >= 200 && code < 300)) return 'A la conexión le falta permiso para publicar. Vuelve a conectarla y acepta todos los permisos.';
  if ([4, 17, 32, 613].includes(code)) return 'Facebook pide esperar, porque se publicó mucho en poco tiempo. Intenta en una hora.';
  if (code === 368) return 'Facebook bloqueó por un tiempo las publicaciones de tu página. Revisa los avisos que te dejó allá.';
  if (code === 506) return 'Facebook no acepta dos publicaciones iguales seguidas. Cambia el texto.';
  return `Facebook respondió: «${message}»`;
}

/** The connection is not good any more, so the page has to be connected again. */
export const isTokenInvalidError = (code: number): boolean => code === 190;

type Params = Record<string, string>;
const FAILED = 'No pudo hacerlo y no dijo por qué';

async function read<T>(response: Response): Promise<T> {
  const answer = await response.json().catch(() => null) as { error?: { message?: string; code?: number } } | null;
  if (answer?.error) throw new MetaError(answer.error.message ?? FAILED, answer.error.code ?? 0);
  if (!response.ok || !answer) throw new MetaError(FAILED, 0);
  return answer as T;
}
const ask = async <T>(path: string, params: Params) => read<T>(await fetch(`${GRAPH}/${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(15 * SECOND) }));
const send = async <T = { id: string }>(path: string, body: URLSearchParams | FormData | object) => read<T>(await fetch(`${GRAPH}/${path}`, {
  method: 'POST', ...(body instanceof URLSearchParams || body instanceof FormData ? { body } : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
}));
const form = (access_token: string, params: Params) => new URLSearchParams({ access_token, ...params });

export async function exchangeForLongLivedToken(shortLivedToken: string): Promise<{ accessToken: string; expiresAt: Date } | null> {
  try {
    const answer = await ask<{ access_token: string; expires_in?: number }>('oauth/access_token', { grant_type: 'fb_exchange_token', client_id: process.env.META_APP_ID!, client_secret: process.env.META_APP_SECRET!, fb_exchange_token: shortLivedToken });
    return { accessToken: answer.access_token, expiresAt: new Date(Date.now() + (answer.expires_in || 5184000) * SECOND) };
  } catch (error) {
    console.error('[meta] No se pudo alargar la conexión:', error);
    return null;
  }
}

export async function fetchPageTokens(access_token: string): Promise<{ pageId: string; pageAccessToken: string; pageName: string }[] | null> {
  try {
    const { data } = await ask<{ data: { access_token: string; id: string; name: string }[] }>('me/accounts', { access_token });
    return data.map((page) => ({ pageId: page.id, pageAccessToken: page.access_token, pageName: page.name }));
  } catch (error) {
    console.error('[meta] No se pudieron leer las páginas:', error);
    return null;
  }
}

/** The Instagram account of a page, when it has one and the connection may see it. */
export async function fetchInstagramAccountId(access_token: string, pageId: string): Promise<string | null> {
  try {
    return (await ask<{ instagram_business_account?: { id: string } }>(pageId, { fields: 'instagram_business_account', access_token })).instagram_business_account?.id ?? null;
  } catch (error) {
    console.error('[meta] No se pudo leer la cuenta de Instagram:', error);
    return null;
  }
}

export const pageName = async (access_token: string, pageId: string) => (await ask<{ name?: string }>(pageId, { fields: 'name', access_token })).name;

/** One photo of the page. The file travels from here: Facebook often cannot fetch it by its address. */
async function photo(token: string, pageId: string, url: string, published: boolean, message?: string) {
  const file = await fetch(url).then((response) => response.ok ? response.arrayBuffer().then((bytes) => new Blob([bytes], { type: response.headers.get('content-type') || 'image/jpeg' })) : null).catch(() => null);
  const body = new FormData();
  body.append('access_token', token);
  body.append('published', String(published));
  if (file) body.append('source', file, 'photo.jpg');
  else body.append('url', url);
  if (message) body.append('message', message);
  return send<{ id: string; post_id?: string }>(`${pageId}/photos`, body);
}

/** Publishes on the page and answers with the post. */
export async function publishToFacebook(token: string, pageId: string, media: string | string[], caption: string, isVideo?: boolean): Promise<string> {
  const urls = [media].flat().slice(0, MOST_PHOTOS);
  if (isVideo) return (await send(`${pageId}/videos`, form(token, { description: caption, file_url: urls[0] }))).id;
  if (urls.length === 1) {
    const { id, post_id } = await photo(token, pageId, urls[0], true, caption);
    return post_id ?? id;
  }
  const sent = await Promise.allSettled(urls.map((url) => photo(token, pageId, url, false)));
  const ids = sent.flatMap((result) => result.status === 'fulfilled' ? [result.value.id] : []);
  if (!ids.length) throw (sent[0] as PromiseRejectedResult).reason;
  return (await send(`${pageId}/feed`, { access_token: token, message: caption, attached_media: ids.map((id) => ({ media_fbid: id })) })).id;
}

/** Instagram only takes JPG, and nothing too tall or too wide: the whole photo goes in a square. */
const square = (url: string) => url.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)/, '$1b_auto,c_pad,h_1080,w_1080/f_jpg,q_auto/');

/** Prepares what is going to be published on Instagram and waits until it is ready. */
export async function createInstagramMediaContainer(token: string, account: string, media: string | string[], caption: string, isVideo?: boolean): Promise<string> {
  const urls = [media].flat().slice(0, MOST_PHOTOS), make = async (params: Params) => (await send(`${account}/media`, form(token, params))).id;
  let id: string;
  if (isVideo) id = await make({ media_type: 'REELS', video_url: urls[0], caption });
  else if (urls.length === 1) id = await make({ image_url: square(urls[0]), caption });
  else {
    const children: string[] = [];
    for (const url of urls) children.push(await make({ image_url: square(url), is_carousel_item: 'true' }));
    id = await make({ media_type: 'CAROUSEL', caption, children: children.join(',') });
  }
  const pause = isVideo ? 5 * SECOND : SECOND, until = Date.now() + (isVideo ? 90 : 45) * SECOND;
  for (;;) {
    const { status_code } = await ask<{ status_code?: string }>(id, { fields: 'status_code', access_token: token });
    if (status_code === 'FINISHED') return id;
    if (status_code === 'ERROR' || status_code === 'EXPIRED') throw new MetaError('Instagram no pudo preparar los archivos', 0);
    if (Date.now() > until) throw new MetaError('Instagram se demoró demasiado preparando los archivos', 0);
    await new Promise((ready) => setTimeout(ready, pause));
  }
}

export const publishInstagramContainer = async (token: string, account: string, creation_id: string): Promise<string> => (await send(`${account}/media_publish`, form(token, { creation_id }))).id;

export type Platform = 'FACEBOOK' | 'INSTAGRAM' | 'BOTH';
interface Post { token: string; pageId: string; instagram?: string | null; urls: string[]; caption: string; platform: Platform; isVideo?: boolean }

/** Publishes where it was asked. What already came out on Facebook is not lost because Instagram fails. Out in both, `id` has the two of them: `<Facebook>,<Instagram>`. */
export async function publishPost({ token, pageId, instagram, urls, caption, platform, isVideo }: Post): Promise<{ id: string; problem?: string }> {
  const facebook = platform === 'INSTAGRAM' ? undefined : await publishToFacebook(token, pageId, urls, caption, isVideo);
  if (platform === 'FACEBOOK') return { id: facebook! };
  try {
    if (!instagram) throw new MetaError('Instagram no está conectado', 0);
    const id = await publishInstagramContainer(token, instagram, await createInstagramMediaContainer(token, instagram, urls, caption, isVideo));
    return { id: facebook ? `${facebook},${id}` : id };
  } catch (error) {
    if (!facebook) throw error;
    return { id: facebook, problem: `En Instagram no salió. ${metaWords(error)}` };
  }
}

export interface Reactions { likes?: number; comments?: number; shares?: number; link?: string }

/** How a post did, and where it is. */
export async function postReactions(access_token: string, id: string, onInstagram = false): Promise<Reactions> {
  try {
    if (onInstagram) {
      const { like_count, comments_count, permalink } = await ask<{ like_count?: number; comments_count?: number; permalink?: string }>(id, { fields: 'like_count,comments_count,permalink', access_token });
      return { likes: like_count, comments: comments_count, link: permalink };
    }
    const post = await ask<{ likes?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } }; shares?: { count?: number }; permalink_url?: string }>(id, { fields: 'likes.summary(true),comments.summary(true),shares,permalink_url', access_token });
    return { likes: post.likes?.summary?.total_count ?? 0, comments: post.comments?.summary?.total_count ?? 0, shares: post.shares?.count ?? 0, link: post.permalink_url };
  } catch {
    // Reading them needs a permission that publishing does not.
    return onInstagram ? {} : { link: `https://www.facebook.com/${id}` };
  }
}

export const editFacebookPost = (token: string, id: string, message: string) => send<unknown>(id, form(token, { message }));
