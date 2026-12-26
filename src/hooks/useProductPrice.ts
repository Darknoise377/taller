'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { priceToday, type Offer } from '@/lib/store/saleAppliesToProduct';
import type { Product } from '@/types/product';

const OffersContext = createContext<Offer[]>([]);

/** The offers that the server knew when it wrote the page, so the first price that is seen is already the right one. */
export const OffersProvider = OffersContext.Provider;

// Share only an outstanding request. Later mounts recheck current offers.
let pending: Promise<Offer[]> | undefined;
function loadActiveOffers() {
  pending ??= fetch('/api/flash-sales/applicable', { cache: 'no-store' })
    .then(async (response) => {
      if (!response.ok) throw new Error('No se pudieron consultar las ofertas');
      return await response.json() as Offer[];
    })
    .finally(() => { pending = undefined; });
  return pending;
}

export function useProductPrice(product: Pick<Product, 'id' | 'price' | 'category'>) {
  const [offers, setOffers] = useState(useContext(OffersContext));

  useEffect(() => {
    let active = true;
    // Without an answer, the ones that came with the page. The order always charges the price of the moment.
    loadActiveOffers().then((current) => {
      if (active) setOffers((known) => JSON.stringify(known) === JSON.stringify(current) ? known : current);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  return priceToday(product, offers);
}
