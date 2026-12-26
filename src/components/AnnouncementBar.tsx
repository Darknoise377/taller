'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useStoreSeason } from '@/components/SeasonalGlobalTheme';
import { useShippingConfig } from '@/hooks/useShippingConfig';
import { CONTACT } from '@/lib/store/contact';
import { formatCurrency } from '@/utils/formatCurrency';
import { isCheckoutPath } from '@/utils/routeUtils';

const LINK = 'rounded hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B46A]';

/** What the store promises today, over the menu, and on wide screens its other pages. */
export default function AnnouncementBar() {
  const { isNavidad } = useStoreSeason();
  const { freeShippingThreshold, isFreeShippingAll } = useShippingConfig();
  if (isCheckoutPath(usePathname())) return null;

  return (
    <div className={`store-announcement relative text-white ${isNavidad ? 'bg-gradient-to-r from-[#07122E] via-[#173D32] to-[#07122E]' : 'bg-[#07122E]'}`}>
      <div className="flex min-h-9 items-center justify-center gap-6 px-4 py-1.5 text-center text-[13px] leading-snug md:justify-between lg:px-[max(2rem,calc(50%-38rem))]">
        <p className="font-semibold">
          {isNavidad && <span className="hidden text-[#f1d69c] sm:inline">Navidad sobre ruedas. </span>}
          {isFreeShippingAll ? 'Envío gratis a toda Colombia' : `Envío gratis desde ${formatCurrency(freeShippingThreshold)} a toda Colombia`}
        </p>
        <nav aria-label="Más de la tienda" className="hidden md:block">
          <ul className="flex gap-5 whitespace-nowrap">
            <li><Link href="/combos" className={LINK}>Combos</Link></li>
            <li><Link href="/taller" className={LINK}>Taller</Link></li>
            <li><Link href="/seguimiento" className={LINK}>Rastrear pedido</Link></li>
            <li className="hidden lg:block"><a href={CONTACT.map} target="_blank" rel="noopener noreferrer" className={LINK}>{CONTACT.street}, {CONTACT.town}</a></li>
          </ul>
        </nav>
      </div>
    </div>
  );
}
