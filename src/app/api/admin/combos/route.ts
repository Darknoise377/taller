import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { answering, COMBO_VIEW, comboView, saveCombo } from './save';

/** Every combo, also the ones that buyers do not see. */
export const GET = (req: Request) => answering(req, 'No pudimos leer los combos. Intenta otra vez.', async () => ({
  answer: NextResponse.json((await prisma.combo.findMany({ orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }], include: COMBO_VIEW })).map(comboView), { headers: { 'Cache-Control': 'private, no-store' } }),
}));

export const POST = (req: Request) => answering(req, 'No se pudo crear el combo. Intenta otra vez.', async () => saveCombo(undefined, await req.json()));
