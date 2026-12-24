'use client';

import { useStoreSeason } from '@/components/SeasonalGlobalTheme';
import Link from 'next/link';
import { useShippingConfig } from '@/hooks/useShippingConfig';

export default function QuickFilters() {
  const { freeShippingThreshold, isFreeShippingAll } = useShippingConfig();
  const { isNavidad } = useStoreSeason();
  const links = [
    ...['Bajaj', 'Pulsar', 'Dominar', 'Boxer'].map(label => ({ label, href: '/products?q=' + label })),
    { label: 'En stock', href: '/products?inStock=1' },
    { label: 'Envío gratis', href: isFreeShippingAll ? '/products' : '/products?minPrice=' + freeShippingThreshold },
    { label: 'Hasta $50.000', href: '/products?maxPrice=50000' },
    { label: 'Desde $100.000', href: '/products?minPrice=100000' },
    { label: isNavidad ? 'Combos de Navidad' : 'Combos', href: '/combos' },
  ];

  return (
    <nav aria-label="Accesos al catálogo" className="flex flex-wrap gap-2 py-2">
      {links.map(({ label, href }) => (
        <Link key={label} href={href} className="rounded-full border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 hover:border-blue-600 dark:border-slate-600 dark:text-white">
          {label}
        </Link>
      ))}
    </nav>
  );
}
