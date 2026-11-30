import { prisma } from '@/lib/prisma';
import { calculateDisplayPrices, normalizeAmount } from '@/utils/formatCurrency';

export async function applyFlashSalesToProducts(
  dbProducts: { id: string; price: number; category: string }[]
): Promise<Map<string, { price: number; flashSaleId: string | null }>> {
  const productPriceMap = new Map<string, { price: number; flashSaleId: string | null }>();
  const now = new Date();

  const activeFlashSales = await prisma.flashSale.findMany({
    where: {
      isActive: true,
      startTime: { lte: now },
      OR: [{ endTime: null }, { endTime: { gte: now } }],
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    select: {
      id: true,
      discount: true,
      mode: true,
      targetPrice: true,
      appliesTo: true,
      targetCategories: true,
      targetProductIds: true,
      products: {
        select: { productId: true, targetPrice: true },
      },
    },
  });

  for (const p of dbProducts) {
    let finalPrice = p.price;
    let appliedFlashSaleId: string | null = null;

    for (const sale of activeFlashSales) {
      let applies = false;
      if (sale.appliesTo === 'ALL') applies = true;
      else if (sale.appliesTo === 'CATEGORY' && sale.targetCategories.includes(p.category)) applies = true;
      else if (sale.appliesTo === 'PRODUCT' && sale.targetProductIds.includes(p.id)) applies = true;

      if (sale.mode === 'FIXED_PRICE') {
        applies = sale.products.some(fp => fp.productId === p.id);
      }

      if (applies) {
        let currentTargetPrice = sale.targetPrice;
        if (sale.mode === 'FIXED_PRICE') {
          const fpInfo = sale.products.find(fp => fp.productId === p.id);
          if (fpInfo) {
            currentTargetPrice = fpInfo.targetPrice;
          }
        }

        const result = calculateDisplayPrices({
          basePrice: p.price,
          discountPercentage: sale.discount,
          mode: sale.mode,
          targetPrice: currentTargetPrice,
        });
        finalPrice = result.displayPrice;
        appliedFlashSaleId = sale.id;
        break;
      }
    }
    productPriceMap.set(p.id, { price: normalizeAmount(finalPrice), flashSaleId: appliedFlashSaleId });
  }

  return productPriceMap;
}
