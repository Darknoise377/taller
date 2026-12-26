import { calculateDisplayPrices, type DiscountMode } from '@/utils/formatCurrency';

type SaleScope = {
  mode: string;
  appliesTo: string;
  targetCategories: string[];
  targetProductIds: string[];
  products?: { productId: string }[];
};

/** What the store needs to know of an offer to say a price. */
export type Offer = Omit<SaleScope, 'mode' | 'products'> & {
  id: string;
  mode: DiscountMode;
  discount: number;
  targetPrice: number | null;
  products?: { productId: string; targetPrice: number }[];
};

export function saleAppliesToProduct(sale: SaleScope, productId: string, category: string) {
  if (sale.mode === 'FIXED_PRICE') return sale.products?.some(item => item.productId === productId) ?? false;
  if (sale.appliesTo === 'CATEGORY') return sale.targetCategories.includes(category);
  if (sale.appliesTo === 'PRODUCT') return sale.targetProductIds.includes(productId);
  return sale.appliesTo === 'ALL';
}

/** What the store charges for a product with these offers: the first one that applies. The page, the order and the list for Google say the same. */
export function priceToday(product: { id: string; category: string; price: number }, offers: Offer[]) {
  const offer = offers.find((candidate) => saleAppliesToProduct(candidate, product.id, product.category));
  if (!offer) return { offerId: null, displayPrice: product.price, originalPrice: null, discountPercentage: 0 };
  const targetPrice = offer.products?.find((item) => item.productId === product.id)?.targetPrice ?? offer.targetPrice;
  return { offerId: offer.id, ...calculateDisplayPrices({ basePrice: product.price, discountPercentage: offer.discount, mode: offer.mode, targetPrice }) };
}
