'use client';

import { TruckIcon } from '@heroicons/react/24/outline';
import { useShippingConfig } from '@/hooks/useShippingConfig';
import { formatCurrency } from '@/utils/formatCurrency';

/** How much is missing for free shipping, or that the purchase already has it. */
export default function ShippingPromo({ subtotal }: { subtotal: number }) {
  const { freeShippingThreshold: goal, isFreeShippingAll } = useShippingConfig();
  const truck = <TruckIcon aria-hidden="true" className="size-5 shrink-0" />;
  if (isFreeShippingAll || subtotal >= goal) {
    return <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">{truck}Tienes envío gratis</p>;
  }
  return (
    <div className="text-sm">
      <p className="flex items-center gap-2">{truck}<span>Te faltan <strong>{formatCurrency(goal - subtotal)}</strong> para el envío gratis</span></p>
      <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
        <div className="h-full rounded-full bg-emerald-600 transition-[width] duration-300" style={{ width: `${(subtotal / goal) * 100}%` }} />
      </div>
    </div>
  );
}
