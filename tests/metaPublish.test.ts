import assert from 'node:assert/strict';
import test from 'node:test';

test('publicar en ambas redes conserva el éxito de Facebook cuando falla Instagram', async t => {
  const saved = new Map<string, { status: string; metaPostId?: string | null }>();
  const database = {
    metaToken: { findUnique: async () => ({ isValid: true, pageId: 'page', pageAccessToken: 'test', instagramAccountId: 'ig' }) },
    socialPost: {
      create: async ({ data }: { data: { platform: string; status: string } }) => {
        saved.set(data.platform, data);
        return { id: data.platform };
      },
      update: async ({ where, data }: { where: { id: string }; data: { status: string; metaPostId: string | null } }) => {
        saved.set(where.id, data);
      },
    },
  };
  const globals = globalThis as typeof globalThis & { prisma?: unknown };
  const previous = globals.prisma;
  globals.prisma = database;
  t.after(() => { globals.prisma = previous; });
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/page/photos')) return Response.json({ id: 'photo', post_id: 'post' });
    if (url.endsWith('/ig/media')) return Response.json({ error: { code: 10, message: 'Permission denied' } }, { status: 403 });
    throw new Error('Solicitud inesperada');
  });
  const { POST } = await import('../src/app/api/meta/publish/route');
  const request = new Request('https://example.com/api/meta/publish', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storeId: 'default', platform: 'BOTH', caption: 'Texto', mediaUrls: ['https://example.com/photo.jpg'] }),
  });
  const response = await POST(request);
  assert.equal(response.status, 207);
  assert.equal(saved.get('FACEBOOK')?.metaPostId, 'post');
  assert.equal(saved.get('FACEBOOK')?.status, 'PUBLISHED');
  assert.equal(saved.get('INSTAGRAM')?.status, 'FAILED');
  assert.deepEqual((await response.json()).results.map((row: { published: boolean }) => row.published), [true, false]);
});
