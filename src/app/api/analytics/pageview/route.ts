import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isVisitor } from '@/lib/store/visitor';

export const runtime = 'nodejs';

/** The steps of a visit and the pages of parts and combos: see lib/store/visits. */
const COUNTED = /^\/(visita|repuesto|carrito|checkout|whatsapp|(products|combos)\/[^/?#\s]{1,200})$/;

export async function POST(req: NextRequest) {
  const { path, label } = await req.json().catch(() => ({})) as { path?: unknown; label?: unknown };
  if (typeof path !== 'string' || !COUNTED.test(path)) return NextResponse.json({ ok: false }, { status: 400 });
  try {
    if (await isVisitor(req)) await prisma.pageView.create({ data: { path, label: typeof label === 'string' ? label.slice(0, 200) : null } });
  } catch { /* A visit that is not counted changes nothing for the visitor. */ }
  return NextResponse.json({ ok: true });
}
