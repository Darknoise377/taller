type SaleScope = {
  mode: string;
  appliesTo: string;
  targetCategories: string[];
  targetProductIds: string[];
  products?: { productId: string }[];
};

export function saleAppliesToProduct(sale: SaleScope, productId: string, category: string) {
  if (sale.mode === 'FIXED_PRICE') return sale.products?.some(item => item.productId === productId) ?? false;
  if (sale.appliesTo === 'CATEGORY') return sale.targetCategories.includes(category);
  if (sale.appliesTo === 'PRODUCT') return sale.targetProductIds.includes(productId);
  return sale.appliesTo === 'ALL';
}
