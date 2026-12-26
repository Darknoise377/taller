import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { answering, saveCode } from '../save';

const FAILED = 'No se pudo guardar el código. Intenta otra vez.';

export const POST = (req: Request) => answering(FAILED, async () => saveCode(undefined, await req.json()));

/** `id` and only what changes. */
export const PUT = (req: Request) => answering(FAILED, async () => {
  const { id, ...body } = await req.json();
  return saveCode(String(id ?? 'ninguno'), body);
});

export const DELETE = (req: Request) => answering('No se pudo eliminar el código. Intenta otra vez.', async () => {
  const { id } = await req.json();
  await prisma.promotion.deleteMany({ where: { id: String(id) } });
  return NextResponse.json({ success: true });
});
