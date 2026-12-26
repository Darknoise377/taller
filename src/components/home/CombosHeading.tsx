'use client';

import Link from 'next/link';
import { useStoreSeason } from '@/components/SeasonalGlobalTheme';
import { useShippingConfig } from '@/hooks/useShippingConfig';

/** During a campaign the link is the one written in the panel. */
export default function CombosHeading({ id, className, linkClass }: { id: string; className: string; linkClass: string }) {
  const { isNavidad, active } = useStoreSeason();
  const { seasonalCampaign: campaign } = useShippingConfig().config;
  return (
    <>
      <h2 id={id} className={className}>{isNavidad ? 'Combos para regalar' : 'Combos para tu moto'}</h2>
      <Link href={(active && campaign?.ctaHref.trim()) || '/combos'} className={linkClass}>
        {(active && campaign?.ctaLabel.trim()) || 'Ver todos'}
      </Link>
    </>
  );
}
