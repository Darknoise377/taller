import { NextResponse } from 'next/server';
import { ASSISTANT, readCode, readSeller } from '@/lib/panel/codes';
import { prisma } from '@/lib/prisma';

const no = (error: string, status = 400) => NextResponse.json({ error }, { status });
const repeated = (error: unknown) => (error as { code?: string })?.code === 'P2002';

/** Creates a code, or changes the one with that `id`: what is not sent stays as it was. */
export async function saveCode(id: string | undefined, body: object) {
  const saved = id && await prisma.promotion.findUnique({ where: { id } });
  if (id && !saved) return no('Ese código ya no existe.', 404);
  const read = readCode({ ...saved, ...body });
  if ('error' in read) return no(read.error);
  // The store looks for a seller first: with the same name, the discount would never be reached.
  if (await prisma.seller.findUnique({ where: { code: read.data.code } })) return no(`«${read.data.code}» ya es el código de un vendedor. Escribe otro.`, 409);
  // Buyers have always got the percentage, whatever its mode said.
  const data = { ...read.data, mode: 'REAL' as const, targetPrice: null };
  try {
    return NextResponse.json(id ? await prisma.promotion.update({ where: { id }, data }) : await prisma.promotion.create({ data }));
  } catch (error) {
    if (repeated(error)) return no(`Ya hay un código «${data.code}». Escribe otro.`, 409);
    throw error;
  }
}

export async function saveSeller(id: string | undefined, body: object) {
  const saved = id && await prisma.seller.findUnique({ where: { id } });
  if (id && !saved) return no('Ese vendedor ya no existe.', 404);
  const read = readSeller({ ...saved, ...body });
  if ('error' in read) return no(read.error);
  if (saved && saved.code === ASSISTANT && read.data.code !== ASSISTANT) return no('Con ese código se anotan las ventas del asistente. Puedes cambiarle el nombre, no el código.', 409);
  if (await prisma.promotion.findUnique({ where: { code: read.data.code } })) return no(`«${read.data.code}» ya es un código de descuento. Escribe otro.`, 409);
  try {
    return NextResponse.json(id ? await prisma.seller.update({ where: { id }, data: read.data }) : await prisma.seller.create({ data: read.data }));
  } catch (error) {
    if (repeated(error)) return no(`Ya hay un vendedor con el código «${read.data.code}». Escribe otro.`, 409);
    throw error;
  }
}

export async function removeSeller(id: string) {
  const saved = await prisma.seller.findUnique({ where: { id } });
  if (saved?.code === ASSISTANT) return no('Con ese código se anotan las ventas del asistente. No se puede eliminar.', 409);
  if (saved) await prisma.seller.delete({ where: { id } });
  return NextResponse.json({ success: true });
}

/** Only who writes gets here: the middleware asks for the main administrator. */
export async function answering(failure: string, work: () => Promise<NextResponse>) {
  try {
    return await work();
  } catch (error) {
    console.error(`[códigos] ${failure}`, error);
    return no(failure, 500);
  }
}
