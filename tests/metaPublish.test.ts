import test, { beforeEach, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { COOKIE_NAME } from '../src/config/admin';
import { signAdminToken } from '../src/lib/auth/jwt';
import { fetchInstagramAccountId, MetaError, metaWords, postReactions, publishToFacebook } from '../src/lib/meta/graphApi';

/** What Facebook was asked, in order. */
let asked: { path: string; method: string; params: Record<string, string> }[] = [];
type Answer = (path: string, params: Record<string, string>) => unknown;
const PHOTO = 'https://res.cloudinary.com/tienda/image/upload/v1/fotos/a.webp';

function facebook(t: TestContext, answer: Answer) {
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (input: string | URL, options: { method?: string; body?: URLSearchParams | FormData | string } = {}) => {
    const url = new URL(input);
    if (url.host !== 'graph.facebook.com') return new Response('foto', { headers: { 'content-type': 'image/webp' } });
    const body = typeof options.body === 'string' ? Object.entries(JSON.parse(options.body)) : [...options.body ?? url.searchParams];
    const params = Object.fromEntries(body.map(([key, value]) => [key, typeof value === 'string' ? value : typeof value === 'object' && !(value instanceof Blob) ? JSON.stringify(value) : 'archivo']));
    const path = url.pathname.replace(/^\/v[\d.]+\//, '');
    asked.push({ path, method: options.method ?? 'GET', params });
    const result = answer(path, params);
    return Response.json(result, { status: (result as { error?: unknown }).error ? 400 : 200 });
  });
}
const refuses = (code: number, message = 'nope') => ({ error: { code, message, type: 'OAuthException', fbtrace_id: 'x' } });

const saved: Record<string, unknown>[] = [];
let token: Record<string, unknown>;
Object.assign(globalThis, { prisma: {
  metaToken: { findUnique: async () => token, findFirst: async () => token },
  socialPost: {
    create: async ({ data }: { data: object }) => { saved.push({ ...data }); return { id: 'p1', ...data }; },
    update: async ({ data }: { data: object }) => { saved.push({ ...data }); return { id: 'p1', ...data }; },
    findUnique: async () => ({ id: 'p1', platform: 'FACEBOOK', metaPostId: '77_1' }),
  },
} });
beforeEach(() => { asked = []; saved.length = 0; token = { storeId: 'default', pageAccessToken: 'clave', pageId: '77', instagramAccountId: '88', isValid: true }; });

async function publish(body: object) {
  const { POST } = await import('../src/app/api/meta/publish/route');
  const session = await signAdminToken({ email: 'qa@tienda.test', userId: 'qa', role: 'ADMIN' });
  const response = await POST(new NextRequest('https://tienda.test/api/meta/publish', { method: 'POST', body: JSON.stringify({ mediaUrls: [PHOTO], caption: 'Disco de clutch', platform: 'FACEBOOK', ...body }), headers: { cookie: `${COOKIE_NAME}=${session}` } }));
  return { status: response.status, answer: await response.json() as { error?: string; problem?: string } };
}

// Facebook answers with the account inside the field: it was looked for in a list that does not exist, so Instagram never got connected.
test('la cuenta de Instagram se lee de donde Facebook la pone', async (t) => {
  facebook(t, () => ({ instagram_business_account: { id: '88' }, id: '77' }));
  assert.equal(await fetchInstagramAccountId('clave', '77'), '88');
});

test('de una sola foto se guarda la publicación, no la foto', async (t) => {
  facebook(t, () => ({ id: 'foto-1', post_id: '77_1' }));
  assert.equal(await publishToFacebook('clave', '77', [PHOTO], 'Hola'), '77_1');
});

test('sin cuenta de Instagram no se da por publicado lo que no salió', async (t) => {
  facebook(t, () => ({ id: '1' }));
  token.instagramAccountId = null;
  for (const platform of ['INSTAGRAM', 'BOTH']) {
    const { status, answer } = await publish({ platform });
    assert.equal(status, 409);
    assert.match(answer.error!, /Instagram no está conectad/);
  }
  assert.deepEqual([asked.filter(({ method }) => method === 'POST'), saved], [[], []]);
});

// It was marked as failed, and trying again published it twice on Facebook.
test('si solo falla Instagram, lo que salió en Facebook queda guardado', async (t) => {
  facebook(t, (path) => path === '88/media' ? refuses(10, 'Application does not have permission') : { id: '77_1', post_id: '77_1' });
  const { status, answer } = await publish({ platform: 'BOTH' });
  assert.equal(status, 200);
  assert.match(answer.problem!, /^En Instagram no salió\. A la conexión le falta permiso/);
  assert.deepEqual(saved.at(-1), { status: 'PUBLISHED', metaPostId: '77_1', errorMessage: answer.problem });
});

test('de lo que sale en los dos se guardan los dos, y para corregirlo o ver cómo le fue se usa el de Facebook', async (t) => {
  facebook(t, (path) => path === '88/media_publish' ? { id: '99' } : path === '88/media' ? { id: 'foto' } : path === '88' || path === '77' ? { id: path } : { id: '77_1', post_id: '77_1', status_code: 'FINISHED' });
  await publish({ platform: 'BOTH' });
  assert.deepEqual(saved.at(-1), { status: 'PUBLISHED', metaPostId: '77_1,99', errorMessage: null });

  t.mock.method((globalThis as unknown as { prisma: { socialPost: { findUnique: () => Promise<object> } } }).prisma.socialPost, 'findUnique', async () => ({ id: 'p1', platform: 'BOTH', metaPostId: '77_1,99' }));
  const session = await signAdminToken({ email: 'qa@tienda.test', userId: 'qa', role: 'ADMIN' }), headers = { cookie: `${COOKIE_NAME}=${session}` };
  const [{ PUT }, { GET }] = await Promise.all([import('../src/app/api/meta/publish/route'), import('../src/app/api/meta/insights/route')]);
  asked = [];
  assert.equal((await PUT(new NextRequest('https://tienda.test/api/meta/publish', { method: 'PUT', body: JSON.stringify({ postId: 'p1', caption: 'Otro texto' }), headers }))).status, 200);
  assert.equal((await GET(new NextRequest('https://tienda.test/api/meta/insights?postId=p1', { headers }))).status, 200);
  assert.deepEqual([...new Set(asked.map(({ path }) => path))], ['77_1']);
});

test('varias fotos salen en Instagram juntas, en un formato que acepta y cuando ya están listas', async (t) => {
  let checks = 0;
  facebook(t, (path, params) => path === '88/media' ? { id: params.media_type === 'CAROUSEL' ? 'grupo' : `foto-${asked.length}` } : path === '88/media_publish' ? { id: '99' } : path === '77' ? { id: '77' } : { status_code: checks++ ? 'FINISHED' : 'IN_PROGRESS' });
  const { status } = await publish({ platform: 'INSTAGRAM', mediaUrls: [PHOTO, PHOTO.replace('a.webp', 'b.png')] });
  assert.equal(status, 200);
  const made = asked.filter(({ path }) => path === '88/media');
  assert.match(made[0].params.image_url, /\/image\/upload\/[^/]*c_pad[^/]*h_1080[^/]*w_1080[^/]*\/f_jpg/);
  assert.match(made.at(-1)!.params.children, /^foto-\d+,foto-\d+$/);
  assert.deepEqual(asked.slice(-3).map(({ path, method }) => `${method} ${path}`), ['GET grupo', 'GET grupo', 'POST 88/media_publish']);
  assert.deepEqual(saved.at(-1), { status: 'PUBLISHED', metaPostId: '99', errorMessage: null });
});

test('un video va a Instagram como reel', async (t) => {
  facebook(t, (path) => path === '88/media_publish' ? { id: '99' } : path === '88/media' ? { id: 'video' } : { id: '77', status_code: 'FINISHED' });
  await publish({ platform: 'INSTAGRAM', mediaUrls: ['https://res.cloudinary.com/tienda/video/upload/v1/a.mp4'], isVideo: true });
  assert.equal(asked.find(({ path }) => path === '88/media')!.params.media_type, 'REELS');
});

test('cuando Facebook no la acepta se guarda y se dice por qué', async (t) => {
  facebook(t, (path) => path === '77' ? { id: '77' } : refuses(506));
  const { status, answer } = await publish({});
  assert.equal(status, 502);
  assert.match(answer.error!, /dos publicaciones iguales/);
  assert.deepEqual(saved.at(-1), { status: 'FAILED', errorMessage: answer.error });
  assert.match(metaWords(new MetaError('Session has expired', 190)), /venció\. Vuelve a conectarla/);
  assert.match(metaWords(new MetaError('Something odd', 1)), /«Something odd»/);
  assert.equal(metaWords(new TypeError('fetch failed')), 'No pudimos comunicarnos con Facebook. Intenta otra vez.');
});

test('una publicación sin foto o con un texto que no cabe no llega a Facebook', async (t) => {
  facebook(t, () => ({ id: '1' }));
  for (const body of [{ mediaUrls: [] }, { mediaUrls: ['file:///c:/a.jpg'] }, { caption: ' ' }, { platform: 'OTRA' }, { platform: 'BOTH', caption: 'a'.repeat(2201) }]) assert.equal((await publish(body)).status, 400, JSON.stringify(body).slice(0, 60));
  assert.deepEqual(asked, []);
});

test('las reacciones traen el enlace, y sin permiso para leerlas queda al menos el enlace', async (t) => {
  facebook(t, () => ({ likes: { summary: { total_count: 12 } }, comments: { summary: { total_count: 3 } }, shares: { count: 1 }, permalink_url: 'https://www.facebook.com/x/posts/1' }));
  assert.deepEqual(await postReactions('clave', '77_1'), { likes: 12, comments: 3, shares: 1, link: 'https://www.facebook.com/x/posts/1' });
  t.mock.restoreAll();
  facebook(t, () => refuses(10));
  assert.deepEqual(await postReactions('clave', '77_1'), { link: 'https://www.facebook.com/77_1' });
});

const panel = async (url: string, body?: object) => new NextRequest(`https://tienda.test${url}`, {
  headers: { cookie: `${COOKIE_NAME}=${await signAdminToken({ email: 'qa@tienda.test', userId: 'qa', role: 'ADMIN' })}` }, ...(body && { method: 'POST', body: JSON.stringify(body) }),
});

// It said that the connection ended in July: what ended was another key, and it kept on publishing.
test('el estado de la conexión sale de preguntarle a Facebook', async (t) => {
  const { GET } = await import('../src/app/api/meta/status/route');
  const state = async () => (await GET(await panel('/api/meta/status'))).json();
  facebook(t, () => ({ id: '77', name: 'Taller A&R' }));
  assert.deepEqual(await state(), { connected: true, page: 'Taller A&R', instagram: true });
  t.mock.restoreAll();
  facebook(t, () => refuses(190));
  assert.deepEqual(await state(), { connected: false, problem: 'La conexión con Facebook venció. Vuelve a conectarla.' });
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('fetch failed'); });
  assert.deepEqual(await state(), { connected: true, instagram: true });
});

test('para Instagram se piden sus permisos, y sin él solo los de la página', async () => {
  process.env.META_APP_ID = 'app';
  const { GET } = await import('../src/app/api/meta/oauth/login/route');
  const scopes = async (query: string) => new URL((await GET(await panel(`/api/meta/oauth/login?storeId=default${query}`))).headers.get('location')!).searchParams.get('scope')!.split(',');
  assert.deepEqual(await scopes(''), ['pages_show_list', 'pages_manage_posts']);
  assert.deepEqual((await scopes('&instagram=1')).slice(2), ['pages_read_engagement', 'instagram_basic', 'instagram_content_publish']);
});

test('una clave que Facebook no acepta no reemplaza la que funciona', async (t) => {
  facebook(t, () => refuses(190));
  const { POST } = await import('../src/app/api/meta/oauth/manual/route');
  const response = await POST(await panel('/api/meta/oauth/manual', { pageAccessToken: 'otra', pageId: '77' }));
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Facebook no aceptó esa clave/);
});
