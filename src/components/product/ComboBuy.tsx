'use client';

import { ShoppingCartIcon } from '@heroicons/react/24/outline';
import { useCart } from '@/hooks/useCart';
import { useVisit } from '@/hooks/useVisit';
import { whatsapp } from '@/lib/store/contact';
import type { Combo } from '@/types/combo';

const ACTION = 'flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-6 text-base font-bold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]';

export default function ComboBuy({ combo, name }: { combo: Combo; name: string }) {
  const { addComboToCart } = useCart();
  useVisit(`/combos/${combo.slug}`, combo.name);

  return combo.stock > 0 ? (
    <button type="button" onClick={() => addComboToCart(combo)} className={`${ACTION} bg-[#0A2A66] text-white hover:bg-[#123a85] active:scale-[0.98] dark:bg-[#2E5FA7] dark:hover:bg-[#3a6fbd]`}>
      <ShoppingCartIcon aria-hidden="true" className="size-5" />
      Añadir al carrito
    </button>
  ) : (
    <a href={whatsapp(`Hola, avísame cuando tengan este combo: ${name}`)} target="_blank" rel="noopener noreferrer" className={`${ACTION} border border-slate-300 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800`}>
      Avísame cuando lo tengan
    </a>
  );
}
