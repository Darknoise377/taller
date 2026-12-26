import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUturnLeftIcon, CameraIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import ComboCard from '@/components/ComboCard';
import IntentLink from '@/components/IntentLink';
import { ProductCard } from '@/components/ProductCard';
import CombosHeading from '@/components/home/CombosHeading';
import Hero from '@/components/home/Hero';
import RecentlyViewed from '@/components/product/RecentlyViewed';
import { getCategoriesForSeo, getFeaturedCombosForHome, getModelsForHome, getMostSeenForHome } from '@/lib/seo/queries';
import { SITE_NAME, SITE_DESCRIPTION, SITE_KEYWORDS } from '@/lib/seo/brand';
import { STORE_PICTURE } from '@/lib/seo/share';
import { getBaseUrl } from '@/lib/site';
import { CONTACT, whatsapp } from '@/lib/store/contact';

export const revalidate = 600;

export const metadata: Metadata = {
  title: 'Repuestos para moto y servicio técnico en La Ceja',
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  alternates: { canonical: '/' },
  openGraph: {
    title: `${SITE_NAME} | Repuestos y servicio técnico`,
    description: SITE_DESCRIPTION,
    url: '/',
    type: 'website',
    locale: 'es_CO',
    images: [STORE_PICTURE],
  },
};

const WIDE = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';
const TITLE = 'text-2xl font-extrabold tracking-tight md:text-3xl';
const FOCUS = 'focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]';
const MORE = `inline-flex min-h-[44px] shrink-0 items-center rounded font-semibold underline underline-offset-4 ${FOCUS}`;
const BLUE = 'text-[#2E5FA7] dark:text-[#8FB6EA]';

function Fact({ icon: Icon, title, children }: { icon: typeof CameraIcon; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <Icon aria-hidden="true" className={`mt-0.5 size-6 shrink-0 ${BLUE}`} />
      <p className="text-slate-700 dark:text-slate-300">
        <strong className="block font-bold text-slate-900 dark:text-white">{title}</strong> {children}
      </p>
    </li>
  );
}

/** A block below the first screen: the browser lays it out when it comes close. `height` is about what it takes on a phone. */
function Block({ id, height, className = '', children }: { id: string; height: number; className?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} className={`deferred-block ${className}`} style={{ containIntrinsicBlockSize: `auto ${height}px` }}>
      <div className={`${WIDE} py-10 md:py-12`}>{children}</div>
    </section>
  );
}

export default async function HomePage() {
  const [models, products, types, combos] = await Promise.all([
    getModelsForHome(),
    getMostSeenForHome(8),
    getCategoriesForSeo(),
    getFeaturedCombosForHome(6),
  ]);

  const baseUrl = getBaseUrl();
  const homeJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: SITE_NAME,
    url: baseUrl,
    description: SITE_DESCRIPTION,
    inLanguage: 'es-CO',
    isPartOf: { '@type': 'WebSite', url: baseUrl, name: SITE_NAME },
  };

  return (
    <div className="bg-white text-slate-900 dark:bg-[#070617] dark:text-slate-100">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd) }} />
      <Hero models={models} />

      <ul className={`${WIDE} grid gap-x-8 gap-y-5 py-7 sm:grid-cols-3`}>
        <Fact icon={CameraIcon} title="¿No sabes cuál es?">
          Mándanos una foto <a href={whatsapp('Hola, busco este repuesto para mi moto. Te mando una foto:')} target="_blank" rel="noopener noreferrer" className={`font-semibold underline ${BLUE}`}>por WhatsApp</a> y te ayudamos.
        </Fact>
        <Fact icon={LockClosedIcon} title="Pagas en línea">Con tarjeta, PSE o Nequi, por Wompi.</Fact>
        <Fact icon={ArrowUturnLeftIcon} title="Puedes devolverlo">
          Tienes 5 días hábiles, y garantía legal. <Link href="/devoluciones" className={`font-semibold underline ${BLUE}`}>Cómo funciona</Link>
        </Fact>
      </ul>

      {products.length > 0 && (
        <Block id="vistos" height={1650} className="border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-end justify-between gap-4">
            <h2 id="vistos-titulo" className={`${TITLE} text-[#0A2A66] dark:text-white`}>Lo más visto</h2>
            <IntentLink href="/products" className={`relative ${MORE} ${BLUE}`}>Ver todos</IntentLink>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
            {products.map((product) => <ProductCard key={product.id} product={product} />)}
          </div>
        </Block>
      )}

      <RecentlyViewed className={`${WIDE} pb-10`} />

      {types.length > 0 && (
        <Block id="tipos" height={900} className="bg-slate-100 dark:bg-[#0b1230]">
          <h2 id="tipos-titulo" className={`${TITLE} text-[#0A2A66] dark:text-white`}>¿Qué repuesto necesitas?</h2>
          <ul className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900 sm:grid-cols-5 lg:grid-cols-8">
            {types.map(({ slug, name, image }) => (
              <li key={slug} className="shadow-[0_0_0_1px_var(--color-slate-300)] dark:shadow-[0_0_0_1px_var(--color-slate-700)]">
                <IntentLink href={`/products/category/${slug}`} className="group relative block h-full focus:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#5B9BD5]">
                  <span className="relative block aspect-square overflow-hidden bg-slate-100 dark:bg-slate-800">
                    {image && <Image src={image} alt="" fill sizes="(max-width: 640px) 33vw, (max-width: 1024px) 20vw, 160px" className="object-cover" />}
                  </span>
                  <span className="block px-2 py-2.5 text-center text-[13px] font-semibold leading-tight group-hover:underline sm:text-sm">{name}</span>
                </IntentLink>
              </li>
            ))}
          </ul>
        </Block>
      )}

      {combos.length > 0 && (
        <Block id="combos" height={680} className="holiday-band">
          <div className="flex items-end justify-between gap-4">
            <CombosHeading id="combos-titulo" className={TITLE} linkClass={MORE} />
          </div>
          <ul className={`-mx-4 mt-5 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 [scrollbar-width:thin] sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 sm:pb-0 ${combos.length > 2 ? 'lg:grid-cols-3' : ''}`}>
            {combos.map((combo) => <li key={combo.id} className="grid w-[82%] shrink-0 snap-start sm:w-auto"><ComboCard combo={combo} /></li>)}
          </ul>
        </Block>
      )}

      <Block id="taller" height={420}>
        <div className="grid gap-x-12 gap-y-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div className="max-w-2xl">
            <h2 id="taller-titulo" className={`${TITLE} text-[#0A2A66] dark:text-white`}>También arreglamos tu moto en La Ceja</h2>
            <p className="mt-2 text-slate-700 dark:text-slate-300">
              Hacemos mantenimiento y reparación en {CONTACT.street}, {CONTACT.town}. {CONTACT.hours}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <a href={whatsapp('Hola, quiero agendar una cita en el taller de La Ceja. Mi moto es ')} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-[48px] items-center rounded-xl bg-emerald-700 px-6 font-bold text-white transition-colors hover:bg-emerald-800 ${FOCUS}`}>Pedir cita por WhatsApp</a>
            <a href={CONTACT.map} target="_blank" rel="noopener noreferrer" className={`${MORE} ${BLUE}`}>Cómo llegar</a>
          </div>
        </div>
      </Block>
    </div>
  );
}
