'use client';

import { useState, type ReactNode } from 'react';
import { ShoppingCartIcon, TruckIcon } from '@heroicons/react/24/outline';
import Quantity from '@/components/Quantity';
import ShippingQuote from '@/components/ShippingQuote';
import { useCardCartActions } from '@/context/CartContext';
import { useProductPrice } from '@/hooks/useProductPrice';
import { useShippingConfig } from '@/hooks/useShippingConfig';
import { useVisit } from '@/hooks/useVisit';
import { whatsapp } from '@/lib/store/contact';
import type { Product } from '@/types/product';
import { formatCurrency } from '@/utils/formatCurrency';

const PRIMARY = 'flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0A2A66] font-bold text-white transition hover:bg-[#123a85] dark:bg-[#2E5FA7] dark:hover:bg-[#3a6fbd] active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]';

/** Price, units and purchase of a part. On a phone the button follows the visitor at the bottom of the screen. */
export default function BuyBox({ product, name, children }: { product: Product; name: string; children?: ReactNode }) {
  const { addToCart } = useCardCartActions();
  const { displayPrice, originalPrice, discountPercentage } = useProductPrice(product);
  const { freeShippingThreshold, minShippingRate, isFreeShippingAll } = useShippingConfig();
  const [quantity, setQuantity] = useState(1);
  const { id, stock } = product;
  const freeShipping = isFreeShippingAll || displayPrice * quantity >= freeShippingThreshold;

  useVisit(`/products/${id}`, product.name);

  const action = (label: string, size: string) => stock > 0 ? (
    <button type="button" onClick={() => addToCart({ ...product, price: displayPrice }, quantity)} aria-describedby="unidades" className={`${PRIMARY} ${size}`}>
      <ShoppingCartIcon aria-hidden="true" className="size-5 shrink-0" />
      <span className="whitespace-nowrap">{label}</span>
    </button>
  ) : (
    <a href={whatsapp(`Hola, avísame cuando llegue este repuesto: ${name}`)} target="_blank" rel="noopener noreferrer" className={`${PRIMARY} ${size}`}>
      Avísame cuando llegue
    </a>
  );

  return (
    <>
      <div>
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-4xl font-black tracking-tight text-[#0A2A66] tabular-nums dark:text-white">{formatCurrency(displayPrice)}</span>
          {originalPrice && originalPrice > displayPrice && (
            <>
              <s className="text-lg text-slate-500 dark:text-slate-400"><span className="sr-only">Antes </span>{formatCurrency(originalPrice)}</s>
              <span className="rounded-md bg-[#8B1E2F] px-2 py-0.5 text-sm font-bold text-white">{discountPercentage}% menos</span>
            </>
          )}
        </p>
        <p className={`mt-2 flex items-center gap-2 text-sm ${freeShipping ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'}`}>
          <TruckIcon aria-hidden="true" className="size-5 shrink-0" />
          {freeShipping ? 'Envío gratis a toda Colombia' : `Envío desde ${formatCurrency(minShippingRate)}. Gratis si tu compra llega a ${formatCurrency(freeShippingThreshold)}`}
        </p>
        <p id="unidades" className={`mt-1.5 flex items-center gap-2 text-sm font-semibold ${stock > 5 ? 'text-emerald-700 dark:text-emerald-400' : stock > 0 ? 'text-amber-800 dark:text-amber-300' : 'text-red-700 dark:text-red-400'}`}>
          <span aria-hidden="true" className="mx-1.5 size-2 shrink-0 rounded-full bg-current" />
          {stock <= 0 ? 'Agotado' : stock === 1 ? 'Queda 1 unidad' : stock <= 5 ? `Quedan ${stock} unidades` : 'Disponible'}
        </p>
      </div>

      {children}

      <div className="hidden items-stretch gap-3 md:flex">
        <Quantity value={quantity} stock={stock} onChange={setQuantity} />
        {action('Añadir al carrito', 'min-h-[52px] px-6 text-base')}
      </div>

      {stock > 0 && !freeShipping && <ShippingQuote subtotal={displayPrice * quantity} />}

      <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 mb-0 flex items-stretch gap-3 border-t border-slate-200 bg-white px-4 py-2.5 shadow-[0_-4px_20px_rgba(7,18,46,0.12)] dark:border-slate-700 dark:bg-[#0b1220] md:hidden">
        <Quantity value={quantity} stock={stock} onChange={setQuantity} />
        {action(`Añadir · ${formatCurrency(displayPrice * quantity)}`, 'min-h-[46px] px-3 text-[15px]')}
      </div>
    </>
  );
}
