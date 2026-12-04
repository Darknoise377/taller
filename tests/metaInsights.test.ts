import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchInsightsForPosts, fetchInstagramAccountId, publishToFacebook, publishInstagramContainer } from '../src/lib/meta/graphApi';

test('mantiene ceros reales, campos ausentes y errores individuales por red', async t => {
  const batches: string[][] = [];
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const batch = JSON.parse((init.body as URLSearchParams).get('batch')!) as { relative_url: string }[];
    batches.push(batch.map(entry => entry.relative_url));
    const entries = batch.map(({ relative_url }) => {
      if (relative_url.startsWith('deleted?')) return { code: 404, body: '{}' };
      const body = relative_url.startsWith('ig?') ? { comments_count: 3 } : { likes: { summary: { total_count: 0 } } };
      return { code: 200, body: JSON.stringify(body) };
    });
    return Response.json(entries);
  });
  const result = await fetchInsightsForPosts('test', [
    { platform: 'FACEBOOK', metaPostId: 'deleted' },
    { platform: 'BOTH', metaPostId: 'fb' },
    { platform: 'INSTAGRAM', metaPostId: 'ig' },
    { platform: 'FACEBOOK', metaPostId: null },
  ]);
  assert.equal(batches.length, 2);
  assert.match(batches[1][0], /like_count,comments_count/);
  assert.equal(result.has('deleted'), false);
  assert.deepEqual(result.get('fb'), { like: 0, comments: null, shares: null });
  assert.deepEqual(result.get('ig'), { like: null, comments: 3, shares: null });
});

test('obtiene la cuenta profesional enlazada a la página', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ instagram_business_account: { id: 'ig' } }));
  assert.equal(await fetchInstagramAccountId('test', 'page'), 'ig');
});

test('guarda el identificador de publicación de Facebook para una foto', async t => {
  const calls = t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 'photo', post_id: 'page_post' }));
  assert.equal(await publishToFacebook('test', 'page', 'https://example.com/photo.jpg', 'Texto'), 'page_post');
  assert.equal(calls.mock.callCount(), 1);
});

test('un carrusel incompleto no se envía al feed', async t => {
  const urls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    urls.push(url);
    const photo = (init.body as FormData).get('url');
    return photo === 'https://example.com/a.jpg' ? Response.json({ id: 'a' }) : Response.json({ error: {} }, { status: 400 });
  });
  const images = ['https://example.com/a.jpg', 'https://example.com/b.jpg'];
  assert.equal(await publishToFacebook('test', 'page', images, 'Texto'), null);
  assert.ok(urls.every(url => url.endsWith('/photos')));
});

test('un reel con error de procesamiento no se envía a publicar', async t => {
  const calls = t.mock.method(globalThis, 'fetch', async () => Response.json({ status_code: 'ERROR' }));
  assert.equal(await publishInstagramContainer('test', 'ig', 'container', true), null);
  assert.equal(calls.mock.callCount(), 1);
});
