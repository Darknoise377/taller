import test from 'node:test';
import assert from 'node:assert/strict';

type Field = { type?: string; nullable?: boolean; anyOf?: unknown };

// Vertex AI rejects a field with `anyOf` next to anything else, and nobody would notice: the route falls back to the plain search.
test('la búsqueda con IA pide los precios en un formato que Google admite', async t => {
  process.env.GEMINI_API_KEY = 'prueba';
  Object.assign(globalThis, { prisma: { product: { findMany: async () => [] } } });
  let asked: { generationConfig: { responseSchema: { properties: Record<string, Field> } } } | undefined;
  t.mock.method(globalThis, 'fetch', async (_: unknown, init?: RequestInit) => {
    asked = JSON.parse(String(init?.body));
    const text = JSON.stringify({ keywords: ['aceite'], category: null, minPrice: null, maxPrice: 50000 });
    return Response.json({ candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }] });
  });

  const { GET } = await import('../src/app/api/search/route');
  const answer = await (await GET(new Request('https://tienda.test/api/search?q=un+aceite+barato'))).json();
  assert.deepEqual(answer.intent, { keywords: ['aceite'], category: null }, 'usa la respuesta de la IA');
  const { minPrice, maxPrice } = asked!.generationConfig.responseSchema.properties;
  for (const { type, nullable, anyOf } of [minPrice, maxPrice]) assert.deepEqual({ type, nullable, anyOf }, { type: 'number', nullable: true, anyOf: undefined });
});
