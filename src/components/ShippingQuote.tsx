'use client';

import { useState } from 'react';
import { estimateShippingWithConfig, SHIPPING_REGIONS } from '@/config/shippingRates';
import { useShippingConfig } from '@/hooks/useShippingConfig';
import { formatCurrency } from '@/utils/formatCurrency';

const DEPARTMENTS = SHIPPING_REGIONS.flatMap(({ departments }) => departments)
  .filter((name, place, all) => all.indexOf(name) === place).sort((a, b) => a.localeCompare(b, 'es'));

/** What the shipping costs before filling in the purchase. The rate depends only on the department. */
export default function ShippingQuote({ subtotal }: { subtotal: number }) {
  const { config } = useShippingConfig();
  const [department, setDepartment] = useState('');
  const { regionLabel, total } = estimateShippingWithConfig(department, 'WOMPI', subtotal, config);
  return (
    <details className="text-sm">
      <summary className="flex min-h-[44px] cursor-pointer items-center rounded font-semibold text-[#2E5FA7] underline underline-offset-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5] dark:text-[#8FB6EA] [&::-webkit-details-marker]:hidden">Calcular el envío</summary>
      <label className="block pb-1">
        ¿A qué departamento va?
        <select value={department} onChange={(event) => setDepartment(event.target.value)} className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5] dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100">
          <option value="">Elige el departamento</option>
          {DEPARTMENTS.map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <p aria-live="polite" className="py-1 text-base font-semibold">
        {department && (regionLabel ? `Envío a ${department}: ${formatCurrency(total)}` : `Escríbenos y te damos la tarifa para ${department}.`)}
      </p>
    </details>
  );
}
