'use client';

import { useId, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import IntentLink from '@/components/IntentLink';
import { useStoreSeason } from '@/components/SeasonalGlobalTheme';
import { getProductCategoryLabel } from '@/constants/productCategories';
import { useStoreMenu } from '@/hooks/useStoreMenu';
import { CONTACT, whatsapp } from '@/lib/store/contact';
import { isCheckoutPath } from '@/utils/routeUtils';

const LINK = 'relative inline-flex min-h-[40px] items-center rounded leading-snug text-white/85 underline-offset-4 hover:text-white hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f1d69c] md:min-h-[34px]';
const HELP = [
  ['/seguimiento', 'Rastrear mi pedido'],
  ['/devoluciones', 'Devoluciones y garantía'],
  ['/taller', 'Taller de motos'],
  ['/combos', 'Combos'],
  ['/about', 'Quiénes somos'],
  ['/contact', 'Contacto'],
  ['/terms', 'Términos y condiciones'],
  ['/privacy', 'Privacidad'],
];

function Group({ title, className = '', children }: { title: string; className?: string; children: ReactNode }) {
  const id = useId();
  return (
    <nav aria-labelledby={id} className={className}>
      <h2 id={id} className="font-bold text-white">{title}</h2>
      <ul className="mt-2">{children}</ul>
    </nav>
  );
}

const item = (href: string, name: string) => <li key={href}><IntentLink href={href} className={LINK}>{name}</IntentLink></li>;
const outside = (href: string, name: string) => <a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>{name}</a>;

/** The Christmas look belongs to the visitor: their browser remembers what they chose. */
function SeasonSwitch() {
  const { isNavidad, canToggleChristmas } = useStoreSeason();
  if (!canToggleChristmas) return null;
  const change = () => {
    const key = isNavidad ? 'none' : 'navidad';
    try { localStorage.setItem('ar-season-theme', key); } catch { /* It lasts until the page is closed. */ }
    window.dispatchEvent(new CustomEvent('ar-season-theme-change', { detail: { key } }));
  };
  return <button type="button" onClick={change} className={`${LINK} cursor-pointer underline`}>{`${isNavidad ? 'Quitar' : 'Poner'} la decoración de Navidad`}</button>;
}

/** Where the store is, how to reach it, and a way to every shelf from any page. */
export default function Footer() {
  const { models, categories } = useStoreMenu();
  if (isCheckoutPath(usePathname())) return null;

  return (
    <footer className="store-footer text-[15px] text-white/85">
      {/* On a phone the bottom bars, also the one with the price of a part, stay over the page. */}
      <div className="mx-auto max-w-7xl px-4 pb-[calc(9rem+env(safe-area-inset-bottom))] pt-10 [contain-intrinsic-block-size:auto_1100px] [content-visibility:auto] sm:px-6 md:pb-8 lg:px-8 lg:pt-12">
        <div className="grid grid-cols-2 gap-x-6 gap-y-9 md:grid-cols-4 lg:grid-cols-[1.5fr_1fr_1.7fr_1.1fr]">
          <div className="col-span-2 md:col-span-4 lg:col-span-1">
            <p className="text-lg font-extrabold text-white">Motoservicio A&amp;R</p>
            <address className="mt-2 grid gap-x-8 not-italic sm:grid-cols-2 lg:grid-cols-1">
              <p className="py-1.5">{CONTACT.street}, {CONTACT.town}<br />{CONTACT.hours}</p>
              <ul>
                <li>{outside(CONTACT.map, 'Cómo llegar')}</li>
                <li>{outside(whatsapp('Hola, tengo una pregunta: '), `WhatsApp ${CONTACT.phone}`)}</li>
                <li><a href={CONTACT.call} className={LINK}>Llamar al {CONTACT.phone}</a></li>
                <li><a href={`mailto:${CONTACT.email}`} className={LINK}>{CONTACT.email}</a></li>
              </ul>
            </address>
            <p className="flex gap-5">{outside(CONTACT.facebook, 'Facebook')}{outside(CONTACT.instagram, 'Instagram')}</p>
          </div>
          {models.length > 0 && <Group title="Repuestos por moto">{models.map(({ slug, name }) => item(`/repuestos/${slug}`, name))}</Group>}
          <Group title="Ayuda" className="lg:order-last">{HELP.map(([href, name]) => item(href, name))}</Group>
          <Group title="Repuestos por tipo" className="col-span-2 [&>ul]:columns-2 [&>ul]:gap-x-6 lg:col-span-1">
            {categories.map((type) => item(`/products/category/${type}`, getProductCategoryLabel(type)))}
          </Group>
        </div>

        <div className="mt-9 space-y-1 border-t border-white/20 pt-6 text-sm text-white/75">
          <p>En línea pagas con tarjeta, PSE o Nequi, por Wompi. En el almacén también recibimos efectivo.</p>
          <p className="flex flex-wrap items-center gap-x-6">
            {outside('https://www.sic.gov.co', 'Superintendencia de Industria y Comercio')}
            <SeasonSwitch />
          </p>
          <p>© {new Date().getFullYear()} Almacén y Taller Motoservicio A&amp;R. Diseño web por FACRISCD.</p>
        </div>
      </div>
    </footer>
  );
}
