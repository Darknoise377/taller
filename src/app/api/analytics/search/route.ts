import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isVisitor } from '@/lib/store/visitor';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const { query, results } = await req.json().catch(() => ({})) as { query?: unknown; results?: unknown };
  const words = typeof query === 'string' ? query.trim().toLowerCase() : '';
  if (words.length < 2 || words.length > 200 || typeof results !== 'number' || !Number.isSafeInteger(results) || results < 0) return NextResponse.json({ ok: false }, { status: 400 });
  try {
    if (await isVisitor(req)) await prisma.searchLog.create({ data: { query: words, results } });
  } catch { /* A search that is not counted changes nothing for the visitor. */ }
  return NextResponse.json({ ok: true });
}
