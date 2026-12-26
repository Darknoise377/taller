'use client';

import Image from 'next/image';
import { useStoreSeason } from '@/components/SeasonalGlobalTheme';
import HolidayLights from './HolidayLights';

const PHOTOS = [
  { src: '/images/navidad-taller.webp', alt: 'Una moto roja junto al árbol iluminado y los regalos de Navidad en el taller', christmas: true },
  { src: '/images/mostrador.webp', alt: 'Un cilindro, un filtro y aceite sobre el mostrador del almacén, con las estanterías de repuestos detrás', christmas: false },
];

/** The photo of the season. The other one is only downloaded if the visitor changes the theme. */
export default function HeroPhoto() {
  const { isNavidad } = useStoreSeason();
  return (
    <div className="relative aspect-[3/2] w-full overflow-hidden lg:absolute lg:inset-y-0 lg:right-0 lg:aspect-auto lg:w-[62%]">
      {/* Always 3:2 and never smaller than its frame, so the lights stay over the bulbs of the photo. */}
      <div className="absolute left-1/2 top-1/2 aspect-[3/2] w-full -translate-x-1/2 -translate-y-1/2 lg:w-[max(100%,56rem)]">
        {PHOTOS.map(({ src, alt, christmas }) => (
          <Image key={src} src={src} alt={alt} fill priority={christmas === isNavidad} sizes="(min-width: 1024px) max(62vw, 56rem), 100vw" className={`object-cover ${christmas ? 'holiday-on' : 'holiday-off'}`} />
        ))}
        <HolidayLights />
      </div>
      <div aria-hidden="true" className="home-shade absolute inset-0" />
    </div>
  );
}
