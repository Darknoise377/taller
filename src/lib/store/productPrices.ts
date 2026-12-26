import { getActiveOffers } from './getActiveOffers';
import { priceToday } from './saleAppliesToProduct';
import { normalizeAmount } from '@/utils/formatCurrency';

export async function applyFlashSalesToProducts(
  products: { id: string; price: number; category: string }[]
): Promise<Map<string, { price: number; flashSaleId: string | null }>> {
  const offers = await getActiveOffers();
  return new Map(products.map((product) => {
    const { displayPrice, offerId } = priceToday(product, offers);
    return [product.id, { price: normalizeAmount(displayPrice), flashSaleId: offerId }];
  }));
}
