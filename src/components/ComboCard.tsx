'use client';

import Image from 'next/image';
import { ShoppingCartIcon } from '@heroicons/react/24/outline';
import IntentLink from '@/components/IntentLink';
import { useCart } from '@/hooks/useCart';
import { readableName, shortName } from '@/lib/catalog/partName';
import type { Combo } from '@/types/combo';
import { formatCurrency } from '@/utils/formatCurrency';

const lastDay = (date: string) => new Date(date).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', timeZone: 'America/Bogota' });

/** A combo in a list: what it brings, what it costs and what it saves. With room enough, the photo goes beside the text. */
export default function ComboCard({ combo }: { combo: Combo }) {
  const { addComboToCart } = useCart();
  const name = readableName(combo.name);
  const savings = combo.originalPrice - combo.price;
  const soldOut = combo.stock <= 0;

  return (
    <article className="@container relative grid overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow hover:shadow-lg dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-col @xl:flex-row">
        <div aria-hidden="true" className="relative aspect-[4/3] bg-slate-100 dark:bg-slate-800 @xl:aspect-auto @xl:w-[45%]">
          {combo.imageUrl && <Image src={combo.imageUrl} alt={name} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 400px" className="object-cover" />}
        </div>
        {(soldOut || savings > 0) && (
          <p className={`absolute left-3 top-3 rounded-md px-2 py-1 text-xs font-bold text-white ${soldOut ? 'bg-slate-700' : 'bg-[#8B1E2F]'}`}>
            {soldOut ? 'Agotado' : `${Math.round((savings / combo.originalPrice) * 100)}% menos`}
          </p>
        )}

        <div className="flex flex-1 flex-col p-4 sm:p-5">
          <h3 className="font-bold leading-snug text-slate-900 dark:text-white">
            <IntentLink href={`/combos/${combo.slug}`} className="line-clamp-3 after:absolute after:inset-0 after:rounded-2xl focus:outline-none focus-visible:after:ring-4 focus-visible:after:ring-inset focus-visible:after:ring-[#5B9BD5]">{name}</IntentLink>
          </h3>
          <ul className="mt-2 space-y-0.5 text-sm text-slate-600 dark:text-slate-400">
            {combo.items.map(({ id, quantity, product }) => <li key={id} className="line-clamp-1">{quantity} × {shortName(product.name)}</li>)}
          </ul>
          {combo.surpriseGift && <p className="mt-2 text-sm font-semibold text-[#8B1E2F] dark:text-[#f1d69c]">Trae un regalo sorpresa</p>}

          <p className="mt-auto flex flex-wrap items-baseline gap-x-2 pt-4">
            <span className="text-2xl font-extrabold tabular-nums text-[#0A2A66] dark:text-white">{formatCurrency(combo.price)}</span>
            {savings > 0 && <s className="text-sm text-slate-500 dark:text-slate-400"><span className="sr-only">Antes </span>{formatCurrency(combo.originalPrice)}</s>}
          </p>
          {savings > 0 && <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">Ahorras {formatCurrency(savings)} frente a comprar cada pieza</p>}
          {combo.expiresAt && <p className="text-sm text-slate-600 dark:text-slate-400">Hasta el {lastDay(combo.expiresAt)}</p>}

          {!soldOut && (
            <button type="button" onClick={() => addComboToCart(combo)} className="relative z-10 mt-4 flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#0A2A66] px-4 font-bold text-white transition hover:bg-[#123a85] active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5] dark:bg-[#2E5FA7] dark:hover:bg-[#3a6fbd]">
              <ShoppingCartIcon aria-hidden="true" className="size-5" />
              Añadir al carrito
              <span className="sr-only">: {name}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
