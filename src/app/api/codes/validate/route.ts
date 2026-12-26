import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getActiveOffers } from '@/lib/store/getActiveOffers';
import { saleAppliesToProduct } from '@/lib/store/saleAppliesToProduct';

const no = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Whether a code works for this cart: `code` and `items`, a list of { id, category }. The order checks it again. */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const code = searchParams.get('code')?.trim().toUpperCase();
    if (!code) return no('Escribe el código.', 400);
    const items: { id: string; category: string }[] = JSON.parse(searchParams.get('items') || '[]');

    const seller = await prisma.seller.findUnique({ where: { code } });
    if (seller) return NextResponse.json({ type: 'seller', data: { id: seller.id, name: seller.name, code: seller.code } });

    const promotion = await prisma.promotion.findFirst({
      where: { code, isActive: true },
      select: { code: true, discount: true, description: true, appliesTo: true, targetCategories: true, targetProductIds: true, expiresAt: true },
    });
    if (!promotion) return no('No encontramos ese código. Revísalo e intenta de nuevo.', 404);
    if (promotion.expiresAt && promotion.expiresAt < new Date()) return no('Ese código ya venció.', 400);

    const offers = await getActiveOffers();
    if (items.some(({ id, category }) => offers.some((offer) => saleAppliesToProduct(offer, id, category)))) {
      return no('Un repuesto de tu carrito ya tiene oferta, y el código no se suma a ella.', 409);
    }
    return NextResponse.json({ type: 'promotion', data: promotion });
  } catch (error) {
    console.error('[códigos] No se pudo revisar:', error);
    return no('No se pudo revisar el código. Intenta de nuevo.', 500);
  }
}
