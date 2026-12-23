import HolidayLights from './HolidayLights';
import Image from 'next/image';
import Link from 'next/link';
import InstantSearch from '@/components/home/InstantSearch';
import QuickFilters from '@/components/home/QuickFilters';
import {
  TruckIcon,
  ShieldCheckIcon,
  LockClosedIcon,
  GiftIcon,
  MagnifyingGlassIcon,
  CheckBadgeIcon,
} from '@heroicons/react/24/outline';
import type { HomeSearchCatalogItem } from '@/lib/seo/searchSuggestions';

interface SearchHeroProps {
  searchCatalog: HomeSearchCatalogItem[];
}

export default function SearchHero({
  searchCatalog,
}: SearchHeroProps) {
  return (
    <section className="holiday-storefront text-white">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
        <div className="holiday-spread">
          <div className="holiday-copy">
            <p className="mb-3 flex items-center gap-3 text-xs font-bold uppercase tracking-[.18em] text-[#ecd099]">
              <span aria-hidden="true" className="h-px w-8 bg-current" />
              Motoservicio A&amp;R · La Ceja
            </p>
            <h1 className="holiday-title">
              <span className="holiday-on">Navidad <em>sobre ruedas</em></span>
              <span className="holiday-off">Repuestos <em>y taller</em></span>
            </h1>
            <p className="mt-4 max-w-md text-base leading-relaxed text-[#e8e7dc]">
              Repuestos para moto, servicio técnico en La Ceja y combos de mantenimiento con envío a toda Colombia.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link href="/combos" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#f1d69c] px-5 font-bold text-[#172b22] hover:bg-[#ffebbe]">
                <GiftIcon aria-hidden="true" className="size-5" /> Ver combos
              </Link>
              <a href="#categorias" className="inline-flex min-h-11 items-center text-sm font-semibold underline decoration-[#c6ac77] underline-offset-4">
                Explorar categorías
              </a>
              <Link href="/taller" className="inline-flex min-h-11 items-center text-sm font-semibold underline decoration-[#c6ac77] underline-offset-4">
                Servicios del taller
              </Link>
            </div>
          </div>
          <div className="holiday-photo">
            <Image
              src="/images/navidad-taller.webp"
              alt="Una moto roja junto al árbol iluminado y los regalos de Navidad en el taller"
              width={1200}
              height={800}
              priority
              fetchPriority="high"
              sizes="(min-width: 1152px) 560px, (min-width: 768px) 50vw, 100vw"
              className="holiday-on h-full w-full object-cover"
            />
            <HolidayLights />
          </div>
        </div>
        {/* ── Caja Flotante de Búsqueda Protagonista ── */}
        <div className="mt-8 rounded-2xl relative z-10 bg-white dark:bg-[#10243B] border border-[#D6B46A]/35 shadow-[0_12px_40px_rgba(7,18,46,0.4)] p-3.5 sm:p-5">
          <div className="flex items-center justify-between pb-2.5 mb-2 border-b border-slate-200/60 dark:border-white/10">
            <div className="flex items-center gap-2">
              <MagnifyingGlassIcon className="w-4 h-4 text-[#D6B46A]" />
              <span className="text-xs sm:text-sm font-bold text-[#07122E] dark:text-[#F5F1E8]">
                Encuentra el repuesto exacto para tu moto
              </span>
            </div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-[#D6B46A]/80 hidden sm:inline">
              Busca por marca, modelo o referencia
            </span>
          </div>

          <InstantSearch products={searchCatalog} />

          {/* Accesos rápidos de compatibilidad guiada */}
          <div className="mt-3">
            <QuickFilters />
          </div>
        </div>

        {/* ── Propuestas de Valor (USPs) Automotrices Premium ── */}
        <div className="mt-7 grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
          {[
            {
              icon: <TruckIcon className="w-4 h-4" />,
              title: 'Envíos a toda Colombia',
              desc: 'Consulta el costo al comprar',
            },
            {
              icon: <ShieldCheckIcon className="w-4 h-4" />,
              title: 'Garantía de productos',
              desc: 'Consulta las condiciones',
            },
            {
              icon: <LockClosedIcon className="w-4 h-4" />,
              title: 'Pagos en línea',
              desc: 'Tarjetas, PSE y Nequi con Wompi',
            },
            {
              icon: <CheckBadgeIcon className="w-4 h-4" />,
              title: 'Taller Especializado',
              desc: '+10 años en La Ceja, Antioquia',
            },
          ].map(({ icon, title, desc }) => (
            <div
              key={title}
              className="flex items-start gap-2.5 px-3 py-2.5 rounded-xl bg-white/5 border border-[#D6B46A]/20 text-left transition-colors hover:bg-white/10 hover:border-[#D6B46A]/40"
            >
              <span className="text-[#D6B46A] shrink-0 mt-0.5">{icon}</span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">{title}</p>
                <p className="text-[10px] text-[#F5F1E8]/60">{desc}</p>
              </div>
            </div>
          ))}
        </div>

      </div>
    </section>

  );
}
