'use client';

import { useEffect, useState } from 'react';
import type { FlashSale } from '@/types/flash-sale';
import type { Product } from '@/types/product';
import { saleAppliesToProduct } from '@/lib/store/saleAppliesToProduct';
import { calculateDisplayPrices } from '@/utils/formatCurrency';

// Share only an outstanding request. Later mounts recheck current offers.
let pending: Promise<FlashSale[]> | undefined;
function loadActiveSales() {
  pending ??= fetch('/api/flash-sales/applicable', { cache: 'no-store' })
    .then(async response => {
      if (!response.ok) throw new Error('No se pudieron consultar las ofertas');
      return await response.json() as FlashSale[];
    })
    .finally(() => { pending = undefined; });
  return pending;
}

export function useProductPrice(product: Pick<Product, 'id' | 'price' | 'category'> | null) {
  const id = product?.id;
  const category = product?.category;
  const [result, setResult] = useState<{ id: string; category: string; sale: FlashSale } | null>(null);

  useEffect(() => {
    if (!id || !category) return;
    let active = true;
    loadActiveSales().then(sales => {
      if (!active) return;
      const sale = sales.find(candidate => saleAppliesToProduct(candidate, id, category));
      setResult(sale ? { id, category, sale } : null);
    }).catch(() => { if (active) setResult(null); });
    return () => { active = false; };
  }, [id, category]);

  const sale = result?.id === id && result?.category === category ? result?.sale : null;
  const basePrice = product?.price ?? 0;
  if (!sale) return { displayPrice: basePrice, originalPrice: null, discountPercentage: 0 };
  const targetPrice = sale.products?.find(item => item.productId === id)?.targetPrice ?? sale.targetPrice;
  return calculateDisplayPrices({ basePrice, discountPercentage: sale.discount, mode: sale.mode, targetPrice });
}
