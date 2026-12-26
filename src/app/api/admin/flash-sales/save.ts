import { NextResponse } from 'next/server';
import { readOffer } from '@/lib/panel/offers';
import { prisma } from '@/lib/prisma';

const include = { products: { select: { productId: true, targetPrice: true } } };
const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function createOffer(body: Record<string, unknown>) {
  const read = readOffer(body);
  if ('error' in read) return no(read.error);
  return NextResponse.json(await prisma.flashSale.create({ data: { ...read.data, products: { create: read.prices } }, include }));
}

/** `body` may bring only what changes: the rest stays as it was, also its mode and its prices. */
export async function changeOffer(id: string, body: Record<string, unknown>) {
  const saved = await prisma.flashSale.findUnique({ where: { id }, include });
  if (!saved) return no('Esa oferta ya no existe.', 404);
  const read = readOffer({ ...saved, ...body });
  if ('error' in read) return no(read.error);
  return NextResponse.json(await prisma.flashSale.update({ where: { id }, data: { ...read.data, products: { deleteMany: {}, create: read.prices } }, include }));
}
