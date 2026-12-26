import { after, NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { hasRole } from '@/config/adminMenu';
import { assertListingClosed, syncCombo, unpublishCombo } from '@/lib/meli/sync';
import { ChannelError } from '@/lib/meli/editorial';
import { readCombo, type PanelCombo } from '@/lib/panel/combos';
import { prisma } from '@/lib/prisma';
import { getRequestActorFromCookie } from '@/lib/security/auditDb';
import { refreshStorefront } from '@/lib/store/refreshStorefront';

export const COMBO_VIEW = {
  items: { orderBy: { id: 'asc' }, select: { productId: true, quantity: true, product: { select: { name: true, price: true, stock: true, cost: true, imageUrl: true } } } },
  surpriseGift: { select: { giftName: true, hint: true } }, meliListing: { select: { meliItemId: true, status: true, meliPermalink: true } },
} satisfies Prisma.ComboInclude;

/** The cover goes first, also in the combos that kept it apart. */
export const comboView = ({ id, slug, name, description, price, imageUrl, images, isActive, isFeatured, stock, soldCount, expiresAt, items, surpriseGift, meliExport, meliTitle, meliListingType, meliListing }: Prisma.ComboGetPayload<{ include: typeof COMBO_VIEW }>): PanelCombo => ({
  id, slug, name, description, price, imageUrl: imageUrl ?? images[0] ?? null, images: [...new Set([imageUrl, ...images])].filter((url): url is string => !!url), isActive, isFeatured, stock, sold: soldCount, expiresAt: expiresAt?.toISOString() ?? null,
  items, surpriseGift, meliExport, meliTitle, meliListingType, meliListing,
});

/** `channel`: what has to be told to Mercado Libre afterwards. */
interface Saved { answer: NextResponse; id?: string; channel?: 'publicar' | 'cerrar' }
const no = (error: string, status = 400): Saved => ({ answer: NextResponse.json({ error }, { status }) });

const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[^a-z0-9\s-]/g, '').trim().replace(/[\s-]+/g, '-').replace(/^-+|-+$/g, '') || 'combo';
/** An address that no other combo has. */
export async function freeAddress(name: string) {
  const start = plain(name);
  for (let turn = 1; ; turn++) {
    const slug = turn === 1 ? start : `${start}-${turn}`;
    if (!await prisma.combo.findUnique({ where: { slug }, select: { id: true } })) return slug;
  }
}

/** Creates a combo, or changes the one with that `id`: what is not sent stays as it was, and so does its address, which people have already shared. */
export async function saveCombo(id: string | undefined, body: object): Promise<Saved> {
  const saved = id ? await prisma.combo.findUnique({ where: { id }, include: COMBO_VIEW }) : null;
  if (id && !saved) return no('Ese combo ya no existe.', 404);
  const read = readCombo({ ...(saved && comboView(saved)), ...body });
  if ('error' in read) return no(read.error);
  const prices = new Map((await prisma.product.findMany({ where: { id: { in: read.items.map(({ productId }) => productId) } }, select: { id: true, price: true } })).map(({ id: part, price }) => [part, price]));
  if (read.items.some(({ productId }) => !prices.has(productId))) return no('Uno de los repuestos ya no existe. Quítalo del combo.');

  // The store works out the saving from the prices of the day. This one stays as a record.
  const data = { ...read.data, originalPrice: Math.max(read.data.price, read.items.reduce((sum, { productId, quantity }) => sum + quantity * prices.get(productId)!, 0)) };
  const gift = read.gift ?? undefined;
  const combo = id
    ? await prisma.combo.update({ where: { id }, data: { ...data, items: { deleteMany: {}, create: read.items }, surpriseGift: gift ? { upsert: { create: gift, update: gift } } : saved!.surpriseGift ? { delete: true } : undefined }, include: COMBO_VIEW })
    : await prisma.combo.create({ data: { ...data, slug: await freeAddress(data.name), currency: 'COP', items: { create: read.items }, surpriseGift: gift && { create: gift } }, include: COMBO_VIEW });
  refreshStorefront();
  return { answer: NextResponse.json(comboView(combo), { status: id ? 200 : 201 }), id: combo.id, channel: data.meliExport ? 'publicar' : saved?.meliExport ? 'cerrar' : undefined };
}

/** Another one alike, turned off until it is looked at. */
export async function copyCombo(id: string): Promise<Saved> {
  const saved = await prisma.combo.findUnique({ where: { id }, include: COMBO_VIEW });
  if (!saved) return no('Ese combo ya no existe.', 404);
  const { name, description, price, originalPrice, currency, imageUrl, images, stock, expiresAt, items, surpriseGift } = saved;
  const copy = await prisma.combo.create({
    data: {
      name: `${name} (copia)`, slug: await freeAddress(`${name} copia`), description, price, originalPrice, currency, imageUrl, images, stock, isActive: false, expiresAt: expiresAt && expiresAt > new Date() ? expiresAt : null,
      items: { create: items.map(({ productId, quantity }) => ({ productId, quantity })) }, ...(surpriseGift && { surpriseGift: { create: surpriseGift } }),
    },
    include: COMBO_VIEW,
  });
  return { answer: NextResponse.json(comboView(copy), { status: 201 }) };
}

export async function removeCombo(id: string): Promise<Saved> {
  const saved = await prisma.combo.findUnique({ where: { id }, select: { id: true } });
  if (saved) {
    if (await prisma.orderCombo.count({ where: { comboId: id } })) return no('Este combo ya tiene ventas y sus pedidos lo necesitan. Apágalo: deja de verse en la tienda.', 409);
    try {
      await assertListingClosed({ comboId: id });
    } catch (error) {
      if (error instanceof ChannelError) return no(error.message, 409);
      throw error;
    }
    await prisma.combo.delete({ where: { id } });
    refreshStorefront();
  }
  return { answer: NextResponse.json({ success: true }) };
}

/** Its price, its units and whether it is on, told to Mercado Libre. What fails there is seen in its own screen. */
async function tellChannel({ id, channel }: Saved) {
  if (!id || !channel) return;
  try {
    await (channel === 'publicar' ? syncCombo(id) : unpublishCombo(id));
  } catch (error) {
    console.error(`[combos] Mercado Libre no aceptó el combo ${id}:`, error);
  }
}

/** Does something with a combo for who may do it, and tells Mercado Libre when the answer has already left. */
export async function answering(req: Request, failure: string, work: () => Promise<Saved>): Promise<NextResponse> {
  const actor = await getRequestActorFromCookie(req);
  if (!actor || !hasRole(actor.role, 'ADMIN')) return NextResponse.json({ error: actor ? 'Tu usuario no puede ver los combos.' : 'No autorizado' }, { status: actor ? 403 : 401 });
  try {
    const done = await work();
    if (done.channel) after(() => tellChannel(done));
    return done.answer;
  } catch (error) {
    console.error(`[combos] ${failure}`, error);
    return NextResponse.json({ error: failure }, { status: 500 });
  }
}
