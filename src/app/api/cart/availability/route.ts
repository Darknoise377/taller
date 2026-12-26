import { NextResponse } from 'next/server';
import { comboOffer } from '@/lib/catalog/combo';
import { prisma } from '@/lib/prisma';
import { rateLimit } from '@/lib/rateLimit';
import { getActiveOffers } from '@/lib/store/getActiveOffers';
import { priceToday } from '@/lib/store/saleAppliesToProduct';

/** «id:units,id:units», as the cart writes it. */
const lines = (text: string | null) => (text ?? '').split(',').flatMap((line) => {
  const [id, units] = line.split(':').map((part) => part.trim());
  const quantity = Number(units);
  return id && Number.isInteger(quantity) && quantity > 0 && quantity <= 1000 ? { id, quantity } : [];
}).slice(0, 100);

/**
 * GET /api/cart/availability?items=id:units,…&combos=id:units,…
 * The price and the units of this moment for what a cart holds. What is not for sale any more has no units.
 */
export async function GET(req: Request) {
  try {
    const limiter = await rateLimit(req, { keyPrefix: 'cart-avail', windowMs: 60_000, max: 60 });
    if (!limiter.ok) {
      return NextResponse.json({ message: 'Demasiadas solicitudes' }, { status: 429 });
    }

    const { searchParams } = new URL(req.url);
    const parts = lines(searchParams.get('items')), combos = lines(searchParams.get('combos'));
    if (!parts.length && !combos.length) return NextResponse.json({ available: true, items: [], combos: [] });

    const ids = (asked: { id: string }[]) => ({ in: asked.map(({ id }) => id) });
    const [products, offers, savedCombos] = await Promise.all([
      parts.length ? prisma.product.findMany({ where: { id: ids(parts) }, select: { id: true, name: true, price: true, category: true, stock: true } }) : [],
      parts.length ? getActiveOffers() : [],
      combos.length ? prisma.combo.findMany({
        where: { id: ids(combos), isActive: true, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
        select: { id: true, price: true, stock: true, items: { select: { quantity: true, product: { select: { price: true, stock: true } } } } },
      }) : [],
    ]);

    const items = parts.map(({ id, quantity }) => {
      const product = products.find((saved) => saved.id === id);
      const inStock = product?.stock ?? 0;
      return {
        productId: id,
        name: product?.name ?? '',
        requested: quantity,
        price: product ? priceToday(product, offers).displayPrice : 0,
        inStock,
        available: inStock >= quantity,
      };
    });
    return NextResponse.json({
      available: items.every((item) => item.available),
      items,
      combos: combos.map(({ id }) => {
        const combo = savedCombos.find((saved) => saved.id === id);
        return { comboId: id, price: combo?.price ?? 0, inStock: combo ? Math.max(0, comboOffer(combo).stock) : 0 };
      }),
    });
  } catch (error) {
    console.error('Error checking cart availability:', error);
    return NextResponse.json({ message: 'Error interno' }, { status: 500 });
  }
}
