'use client';

import { memo } from 'react';
import Image from 'next/image';
import { HeartIcon, ShoppingCartIcon } from '@heroicons/react/24/outline';
import { HeartIcon as HeartSolid } from '@heroicons/react/24/solid';
import IntentLink from '@/components/IntentLink';
import { useCardCartActions } from '@/context/CartContext';
import { useProductPrice } from '@/hooks/useProductPrice';
import { useShippingConfig } from '@/hooks/useShippingConfig';
import { toggleFavorite, useIsFavorite } from '@/hooks/useWishlist';
import { fitLine } from '@/lib/catalog/partFit';
import { partBrand, shortName } from '@/lib/catalog/partName';
import { makeProductPlaceholder } from '@/lib/placeholder';
import { whatsapp } from '@/lib/store/contact';
import type { Product } from '@/types/product';
import { formatCurrency } from '@/utils/formatCurrency';

const ACTION = 'relative z-10 mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-2 text-sm font-bold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]';

export const ProductCard = memo(function ProductCard({ product, priorityImage = false }: { product: Product; priorityImage?: boolean }) {
  const { addToCart } = useCardCartActions();
  const { displayPrice, originalPrice, discountPercentage } = useProductPrice(product);
  const { freeShippingThreshold, isFreeShippingAll } = useShippingConfig();
  const liked = useIsFavorite(product.id);

  const name = shortName(product.name);
  const brand = partBrand(product.brand, product.name);
  const fit = fitLine(product.sizes);
  const image = product.images?.[0] ?? product.imageUrl ?? makeProductPlaceholder(product.name, product.id);
  const drawn = image.startsWith('data:');
  const soldOut = product.stock <= 0;
  const notice = soldOut ? 'Agotado' : discountPercentage > 0 ? `${discountPercentage}% menos` : product.stock === 1 ? 'Queda 1' : null;

  return (
    <article className="relative flex w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow hover:shadow-lg dark:border-slate-700 dark:bg-slate-900">
      <div aria-hidden="true" className="relative aspect-square bg-white">
        <Image
          src={image}
          alt={name}
          fill
          priority={priorityImage && !drawn}
          unoptimized={drawn}
          sizes="(max-width: 640px) calc(50vw - 22px), (max-width: 1024px) 33vw, (max-width: 1280px) 25vw, 292px"
          className={`object-cover ${soldOut ? 'opacity-60' : ''}`}
        />
      </div>
      {notice && (
        <p className={`absolute left-2 top-2 rounded-md px-2 py-1 text-xs font-bold text-white ${soldOut ? 'bg-slate-700' : discountPercentage > 0 ? 'bg-[#8B1E2F]' : 'bg-amber-800'}`}>{notice}</p>
      )}

      <div className="flex flex-1 flex-col p-3 sm:p-4">
        {brand && <p className="text-xs font-semibold text-[#2E5FA7] dark:text-[#8FB6EA]">{brand}</p>}
        <h3 className="text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100 sm:text-[15px]">
          {/* The link covers the whole card, below its two buttons. */}
          <IntentLink href={`/products/${product.slug ?? product.id}`} className="line-clamp-3 after:absolute after:inset-0 after:rounded-2xl focus:outline-none focus-visible:after:ring-4 focus-visible:after:ring-inset focus-visible:after:ring-[#5B9BD5]">
            {name}
          </IntentLink>
        </h3>
        {fit && <p className="mt-1 line-clamp-2 text-xs leading-snug text-slate-600 dark:text-slate-400">{fit}</p>}

        <p className="mt-auto flex flex-wrap items-baseline gap-x-2 pt-2.5">
          <span className="text-lg font-extrabold tabular-nums text-[#0A2A66] dark:text-white sm:text-xl">{formatCurrency(displayPrice)}</span>
          {originalPrice && originalPrice > displayPrice && (
            <s className="text-sm text-slate-500 dark:text-slate-400"><span className="sr-only">Antes </span>{formatCurrency(originalPrice)}</s>
          )}
        </p>
        {(isFreeShippingAll || displayPrice >= freeShippingThreshold) && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Envío gratis</p>}

        {soldOut ? (
          <a href={whatsapp(`Hola, avísame cuando llegue este repuesto: ${name}`)} target="_blank" rel="noopener noreferrer" className={`${ACTION} border border-slate-300 text-slate-800 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-slate-800`}>
            Avísame
            <span className="sr-only">cuando llegue: {name}</span>
          </a>
        ) : (
          <button type="button" onClick={() => addToCart({ ...product, price: displayPrice, imageUrl: image })} className={`${ACTION} bg-[#0A2A66] text-white hover:bg-[#123a85] active:scale-[0.98] dark:bg-[#2E5FA7] dark:hover:bg-[#3a6fbd]`}>
            <ShoppingCartIcon aria-hidden="true" className="size-5 shrink-0" />
            <span>Añadir<span className="hidden sm:inline"> al carrito</span></span>
            <span className="sr-only">: {name}</span>
          </button>
        )}
      </div>

      <button
        type="button"
        aria-pressed={liked}
        aria-label={`Guardar ${name} en favoritos`}
        onClick={() => toggleFavorite(product.id)}
        className="absolute right-1 top-1 z-10 grid size-11 place-items-center focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]"
      >
        <span className="grid size-8 place-items-center rounded-full bg-white/95 text-slate-500 shadow-sm transition hover:text-red-600">
          {liked ? <HeartSolid className="size-4 text-red-600" /> : <HeartIcon className="size-4" />}
        </span>
      </button>
    </article>
  );
});
