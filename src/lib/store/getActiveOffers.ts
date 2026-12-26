import { cache } from 'react';
import { prisma } from '@/lib/prisma';

/** The offers that count at this moment, the newest first. */
export function getActiveOffers() {
  const now = new Date();
  return prisma.flashSale.findMany({
    where: { isActive: true, startTime: { lte: now }, OR: [{ endTime: null }, { endTime: { gte: now } }] },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    select: {
      id: true, discount: true, mode: true, targetPrice: true, appliesTo: true, targetCategories: true, targetProductIds: true,
      products: { select: { productId: true, targetPrice: true } },
    },
  });
}

/** The same for a page. If the database does not answer, the page is written with the usual prices and the browser asks again. */
export const getOffersForPage = cache(async () => {
  try {
    return await getActiveOffers();
  } catch (error) {
    console.error('[ofertas] No se pudieron leer:', error);
    return [];
  }
});
