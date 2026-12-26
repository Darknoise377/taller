'use client';

import { useCallback, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { ChevronDownIcon, HeartIcon, HomeIcon, MoonIcon, ShoppingCartIcon, SunIcon, UserIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline';
import { HelpOptions, WhatsAppIcon } from '@/components/HelpMenu';
import PartsMenu from '@/components/PartsMenu';
import SearchBox from '@/components/SearchBox';
import { useStoreSeason } from '@/components/SeasonalGlobalTheme';
import Sheet from '@/components/Sheet';
import { useCart } from '@/hooks/useCart';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { useDismiss } from '@/hooks/useDismiss';
import { useWishlist } from '@/hooks/useWishlist';
import { isCheckoutPath, visiblePath } from '@/utils/routeUtils';
import { shareHeight } from '@/utils/shareHeight';

const menuHeight = shareHeight('--menu-height');
const FOCUS = 'focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]';
const ACTION = `hidden min-h-[44px] items-center gap-2 rounded-xl px-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10 md:flex ${FOCUS}`;
const ICON = `grid size-11 shrink-0 place-items-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10 ${FOCUS}`;
const TAB = `flex h-full w-full flex-col items-center justify-center gap-0.5 text-xs ${FOCUS} focus-visible:ring-inset`;
const HERE = 'font-bold text-[#0A2A66] dark:text-white';
const AWAY = 'text-slate-600 dark:text-slate-300';

function Counted({ icon: Icon, units }: { icon: typeof HeartIcon; units: number }) {
  return (
    <span className="relative">
      <Icon aria-hidden="true" className="size-6" />
      {units > 0 && <span aria-hidden="true" className="absolute -right-2 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#8B1E2F] px-1 text-[11px] font-bold leading-none text-white">{units}</span>}
    </span>
  );
}

/** It appears with the first part that the visitor keeps, and shows where it went. */
export function FavoritesLink({ count }: { count: number }) {
  if (!count) return null;
  return <Link href="/favoritos" aria-label={`Tus favoritos, ${count}`} className={ICON}><Counted icon={HeartIcon} units={count} /></Link>;
}

function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme();
  const change = () => {
    // Without this, every card would change colour at its own pace.
    const still = document.createElement('style');
    still.textContent = '*,*::before,*::after{transition:none!important}';
    document.head.append(still);
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
    setTimeout(() => still.remove(), 100);
  };
  return (
    <button type="button" onClick={change} aria-label="Cambiar entre fondo claro y oscuro" className={ICON}>
      <MoonIcon aria-hidden="true" className="size-5 dark:hidden" />
      <SunIcon aria-hidden="true" className="hidden size-5 dark:block" />
    </button>
  );
}

export default function Navbar() {
  const { totalItems, openCartModal } = useCart();
  const { user } = useCustomerAuth();
  const { items: favorites } = useWishlist();
  const { isNavidad } = useStoreSeason();
  const pathname = visiblePath(usePathname()) ?? '';
  const [menuOpen, setMenuOpen] = useState(false);
  const [sheet, setSheet] = useState<'repuestos' | 'ayuda' | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const closeSheet = useCallback(() => setSheet(null), []);
  useDismiss(menu, menuOpen, closeMenu);

  // Nothing takes the visitor away from the payment.
  if (isCheckoutPath(pathname)) return null;

  const cartLabel = totalItems > 0 ? `Carrito, ${totalItems} ${totalItems === 1 ? 'producto' : 'productos'}` : 'Carrito';
  const inParts = /^\/(products|repuestos)(\/|$)/.test(pathname);
  const inAccount = pathname.startsWith('/cuenta');

  return (
    <>
      {/* On a phone the first row, of the same height as the negative `top`, leaves with the page and the search box stays. */}
      <header className="sticky -top-14 z-50 flex flex-wrap items-center gap-x-1 border-b border-slate-200 bg-white px-4 text-slate-900 dark:border-slate-800 dark:bg-[#07122e] dark:text-slate-100 md:top-0 md:h-[72px] md:flex-nowrap md:gap-x-3 lg:px-[max(2rem,calc(50%-38rem))]" ref={menuHeight}>
        <Link href="/" className={`flex h-14 min-w-0 flex-1 items-center gap-2.5 rounded-lg md:h-auto md:flex-none ${FOCUS}`}>
          <Image src="/logo.png" alt="" width={40} height={40} priority className={`size-10 shrink-0 rounded-full object-cover ring-2 ${isNavidad ? 'ring-[#D6B46A]' : 'ring-slate-200 dark:ring-slate-700'}`} />
          <span className="min-w-0 leading-tight">
            <span className="block whitespace-nowrap text-lg font-extrabold tracking-tight text-[#0A2A66] dark:text-white max-[343px]:text-base md:text-base lg:text-lg">Motoservicio A&amp;R</span>
            <span className="block truncate text-xs text-slate-600 dark:text-slate-400 md:hidden lg:block">Repuestos y taller<span className="max-[343px]:hidden"> en La Ceja</span></span>
          </span>
        </Link>

        <div ref={menu} className="hidden shrink-0 md:block">
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-controls="menu-repuestos"
            onClick={() => setMenuOpen(!menuOpen)}
            className={`flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0A2A66] px-4 text-sm font-bold text-white transition-colors hover:bg-[#123a85] dark:bg-[#2E5FA7] dark:hover:bg-[#3a6fbd] ${FOCUS}`}
          >
            Repuestos
            <ChevronDownIcon aria-hidden="true" className={`size-4 transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
          </button>
          {menuOpen && (
            <div id="menu-repuestos" className="fade-in absolute inset-x-0 top-full max-h-[calc(100dvh-72px)] overflow-y-auto border-b border-slate-200 bg-white px-4 py-7 shadow-xl dark:border-slate-800 dark:bg-[#07122e] lg:px-[max(2rem,calc(50%-38rem))]">
              <PartsMenu onPick={closeMenu} />
            </div>
          )}
        </div>

        <div className="order-last w-full pb-2 md:order-none md:w-auto md:min-w-0 md:flex-1 md:pb-0">
          <SearchBox />
        </div>

        <FavoritesLink count={favorites.length} />
        <ThemeButton />
        <Link href={user ? '/cuenta/pedidos' : '/cuenta/login'} className={ACTION}>
          <UserIcon aria-hidden="true" className="size-6" />
          <span className="sr-only lg:not-sr-only">{user ? 'Mis pedidos' : 'Entrar'}</span>
        </Link>
        <button type="button" onClick={openCartModal} aria-label={cartLabel} className={ACTION}>
          <Counted icon={ShoppingCartIcon} units={totalItems} />
          <span className="hidden lg:inline">Carrito</span>
        </button>
      </header>

      <nav aria-label="Navegación móvil" className="fixed inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-slate-800 dark:bg-[#07122e] md:hidden">
        <ul className="grid h-14 grid-cols-5">
          <li>
            <Link href="/" aria-current={pathname === '/' ? 'page' : undefined} className={`${TAB} ${pathname === '/' ? HERE : AWAY}`}>
              <HomeIcon aria-hidden="true" className="size-6" />
              Inicio
            </Link>
          </li>
          <li>
            <button type="button" aria-haspopup="dialog" onClick={() => setSheet('repuestos')} className={`${TAB} ${inParts ? HERE : AWAY}`}>
              <WrenchScrewdriverIcon aria-hidden="true" className="size-6" />
              Repuestos
            </button>
          </li>
          <li>
            <button type="button" aria-haspopup="dialog" onClick={() => setSheet('ayuda')} className={`${TAB} ${AWAY}`}>
              <WhatsAppIcon className="size-6 text-[#128C7E] dark:text-[#25D366]" />
              WhatsApp
            </button>
          </li>
          <li>
            <Link href={user ? '/cuenta' : '/cuenta/login'} aria-current={inAccount ? 'page' : undefined} className={`${TAB} ${inAccount ? HERE : AWAY}`}>
              <UserIcon aria-hidden="true" className="size-6" />
              Cuenta
            </Link>
          </li>
          <li>
            <button type="button" onClick={openCartModal} aria-label={cartLabel} className={`${TAB} ${AWAY}`}>
              <Counted icon={ShoppingCartIcon} units={totalItems} />
              Carrito
            </button>
          </li>
        </ul>
      </nav>

      {sheet === 'repuestos' && (
        <Sheet title="Repuestos" onClose={closeSheet}>
          <PartsMenu onPick={closeSheet} />
          <ul className="mt-4 grid grid-cols-3 border-t border-slate-200 pt-2 text-center dark:border-slate-700">
            {[['/combos', 'Combos'], ['/taller', 'Taller'], ['/seguimiento', 'Rastrear pedido']].map(([href, label]) => (
              <li key={href}><Link href={href} onClick={closeSheet} className={`grid min-h-[44px] place-items-center rounded-lg text-sm font-semibold text-[#2E5FA7] dark:text-[#8FB6EA] ${FOCUS}`}>{label}</Link></li>
            ))}
          </ul>
        </Sheet>
      )}
      {sheet === 'ayuda' && (
        <Sheet title="¿En qué te ayudamos?" onClose={closeSheet}>
          <HelpOptions onPick={closeSheet} />
        </Sheet>
      )}
    </>
  );
}
