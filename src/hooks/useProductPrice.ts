'use client';

import { useEffect, useState } from 'react';
import type { FlashSale } from '@/types/flash-sale';
import type { Product } from '@/types/product';
import { calculateDisplayPrices } from '@/utils/formatCurrency';

export function useProductPrice(product: Pick<Product, 'id' | 'price' | 'category'> | null) {
  const id = product?.id;
  const category = product?.category;
  const [result, setResult] = useState<{ id: string; sale: FlashSale | null } | null>(null);

  useEffect(() => {
    if (!id || !category) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ productId: id, category });
    fetch('/api/flash-sales/applicable?' + query, { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then((sale: FlashSale | null) => {
        if (!controller.signal.aborted) setResult({ id, sale });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [id, category]);

  const sale = result && result.id === id ? result.sale : null;
  const basePrice = product?.price ?? 0;
  if (!sale) return { displayPrice: basePrice, originalPrice: null, discountPercentage: 0 };
  const targetPrice = sale.products?.find(item => item.productId === id)?.targetPrice ?? sale.targetPrice;
  return calculateDisplayPrices({ basePrice, discountPercentage: sale.discount, mode: sale.mode, targetPrice });
}
