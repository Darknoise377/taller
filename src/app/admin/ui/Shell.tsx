'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import {
  BadgePercent, ChartColumn, ClipboardList, Ellipsis, Gift, House, LogOut, MessagesSquare, Moon, Package, PanelLeftClose, PanelLeftOpen, Share2, ShieldCheck, ShoppingBag, Store, Sun, Ticket,
  Truck, Users, type LucideIcon,
} from 'lucide-react';
import IntentLink from '@/components/IntentLink';
import Sheet from '@/components/Sheet';
import { ADMIN_SCREENS, hasRole, ROLE_NAMES, screenFor, type AdminScreen } from '@/config/adminMenu';
import { useAuth } from '@/context/AuthContext';
import { useThemeSwitch } from '@/hooks/useThemeSwitch';
import type { AdminRole, AdminSessionUser } from '@/types/auth';
import { FOCUS, Skeleton } from './kit';

const ICONS: Record<AdminScreen['href'], LucideIcon> = {
  '/admin': House, '/admin/orders': ClipboardList, '/admin/products': Package, '/admin/analytics': ChartColumn, '/admin/meli': ShoppingBag, '/admin/combos': Gift,
  '/admin/flash-sales': BadgePercent, '/admin/codes': Ticket, '/admin/shipping': Truck, '/admin/chat-analytics': MessagesSquare, '/admin/meta': Share2, '/admin/users': Users,
  '/admin/security-audit': ShieldCheck,
};
const GROUPS = [...new Set(ADMIN_SCREENS.map(({ group }) => group))];
const allowed = (role?: AdminRole) => role ? ADMIN_SCREENS.filter((screen) => hasRole(role, screen.role)) : [];

const Waiting = ({ orders, className }: { orders: number; className: string }) => orders > 0 && (
  <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-[#ffcb1f] px-1.5 text-xs font-bold leading-none text-[#10131c] ${className}`}>{orders}<span className="sr-only"> por atender</span></span>
);

const ON_NAVY = 'text-white/75 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#5B9BD5]/70';

/** The screens that a role opens, by groups. On a phone the first four are in the bar at the bottom. */
function Screens({ role, orders, compact = false, skip = 0, onNavy = true }: { role?: AdminRole; orders: number; compact?: boolean; skip?: number; onNavy?: boolean }) {
  const here = screenFor(usePathname() ?? '')?.href;
  const screens = allowed(role).slice(skip);
  return GROUPS.map((group) => {
    const own = screens.filter((screen) => screen.group === group);
    return own.length > 0 && (
      <div key={group} className="mt-3 first:mt-0">
        {group && !compact && <p className={`px-3 pb-1 text-xs font-medium ${onNavy ? 'text-white/60' : 'text-(--soft)'}`}>{group}</p>}
        <ul className="space-y-0.5">
          {own.map(({ href, label }) => {
            const Icon = ICONS[href], active = href === here;
            return (
              <li key={href}>
                <IntentLink href={href} aria-current={active ? 'page' : undefined} title={compact ? label : undefined}
                  className={`relative flex items-center gap-3 overflow-hidden rounded-xl px-3 text-sm font-medium ${compact ? 'justify-center' : ''} ${onNavy ? `min-h-9 ${ON_NAVY} ${active ? 'bg-white/12 text-white' : ''}` : `min-h-11 text-(--ink) hover:bg-(--faint) ${FOCUS} ${active ? 'bg-(--faint)' : ''}`}`}>
                  {active && <span aria-hidden="true" className="absolute inset-y-2.5 left-0 w-1 rounded-r-full bg-[#ffcb1f]" />}
                  <Icon aria-hidden="true" className="size-5 shrink-0" />
                  <span className={compact ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{label}</span>
                  {href === '/admin/orders' && <Waiting orders={orders} className={compact ? 'absolute right-1 top-1' : ''} />}
                </IntentLink>
              </li>
            );
          })}
        </ul>
      </div>
    );
  });
}

function ThemeButton({ className, labelled }: { className: string; labelled: boolean }) {
  const change = useThemeSwitch();
  return (
    <button type="button" onClick={change} aria-label={labelled ? undefined : 'Cambiar entre fondo claro y oscuro'} className={className}>
      <Moon aria-hidden="true" className="size-5 dark:hidden" /><Sun aria-hidden="true" className="hidden size-5 dark:block" />
      {labelled && <><span className="dark:hidden">Fondo oscuro</span><span className="hidden dark:inline">Fondo claro</span></>}
    </button>
  );
}

export function SideMenu({ user, orders, compact, onLogout, onCompact }: { user: AdminSessionUser | null; orders: number; compact: boolean; onLogout: () => void; onCompact?: () => void }) {
  const TOOL = `grid size-11 place-items-center rounded-xl ${ON_NAVY}`;
  const Fold = compact ? PanelLeftOpen : PanelLeftClose;
  const list = useRef<HTMLElement>(null), pathname = usePathname(), signedIn = !!user;
  useEffect(() => {
    // On a short screen the open one could be under the edge.
    const nav = list.current, open = nav?.querySelector('[aria-current="page"]');
    if (!nav || !open) return;
    const box = nav.getBoundingClientRect(), item = open.getBoundingClientRect();
    if (item.bottom > box.bottom) nav.scrollTop += item.bottom - box.bottom + 12;
    else if (item.top < box.top) nav.scrollTop -= box.top - item.top + 12;
  }, [pathname, signedIn]);
  return (
    <div className="flex h-full flex-col text-white">
      <div className={`flex items-center gap-3 px-4 py-3 ${compact ? 'justify-center' : ''}`}>
        <Image src="/logo.png" alt="" width={36} height={36} className="size-9 shrink-0 rounded-full object-cover ring-2 ring-white/20" />
        {!compact && <p className="min-w-0 truncate font-semibold">Taller A&amp;R</p>}
      </div>
      <nav ref={list} aria-label="Pantallas del panel" className="flex-1 overflow-y-auto px-3 pb-2 [scrollbar-color:rgb(255_255_255/0.25)_transparent] [scrollbar-width:thin]">
        {user ? <Screens role={user.role} orders={orders} compact={compact} /> : <div className="space-y-2">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-10 opacity-10" />)}</div>}
      </nav>
      <div className="border-t border-white/10 p-3">
        {user && !compact && (
          <div className="px-3 pb-2 text-sm">
            <p className="truncate font-medium">{user.name || user.email}</p>
            <p className="text-white/60">{ROLE_NAMES[user.role]}</p>
          </div>
        )}
        <div className={`flex ${compact ? 'flex-col items-center' : 'justify-between'}`}>
          <a href="/" target="_blank" rel="noopener" aria-label="Ver la tienda" title="Ver la tienda" className={TOOL}><Store aria-hidden="true" className="size-5" /></a>
          <ThemeButton className={TOOL} labelled={false} />
          <button type="button" onClick={onCompact} aria-label={compact ? 'Ampliar el menú' : 'Reducir el menú'} title={compact ? 'Ampliar el menú' : 'Reducir el menú'} className={TOOL}><Fold aria-hidden="true" className="size-5" /></button>
          <button type="button" onClick={onLogout} aria-label="Cerrar sesión" title="Cerrar sesión" className={TOOL}><LogOut aria-hidden="true" className="size-5" /></button>
        </div>
      </div>
    </div>
  );
}

/** Where the thumb is: the four screens of every day. */
export function PhoneBar({ role, orders, onMore }: { role?: AdminRole; orders: number; onMore: () => void }) {
  const pathname = usePathname() ?? '', here = screenFor(pathname)?.href;
  const main = allowed(role).slice(0, 4), elsewhere = !main.some(({ href }) => href === here);
  const TAB = `relative flex h-full w-full flex-col items-center justify-center gap-0.5 text-[0.6875rem] ${FOCUS} focus-visible:ring-inset`;
  const tone = (active: boolean) => active ? 'font-bold text-(--ink)' : 'font-medium text-(--soft)';
  return (
    <nav aria-label="Pantallas de cada día" className="fixed inset-x-0 bottom-0 z-30 border-t border-(--line) bg-(--card) pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="grid h-16 grid-cols-5">
        {main.map(({ href, label }) => {
          const Icon = ICONS[href], active = href === here;
          return (
            <li key={href}>
              <IntentLink href={href} aria-current={active ? 'page' : undefined} className={`${TAB} ${tone(active)}`}>
                {active && <span aria-hidden="true" className="absolute inset-x-5 top-0 h-1 rounded-b-full bg-[#ffcb1f]" />}
                <Icon aria-hidden="true" className="size-6" />{label.split(' ')[0]}
                {href === '/admin/orders' && <Waiting orders={orders} className="absolute left-1/2 top-1 ml-1" />}
              </IntentLink>
            </li>
          );
        })}
        <li><button type="button" onClick={onMore} className={`${TAB} ${tone(elsewhere)}`}>{elsewhere && <span aria-hidden="true" className="absolute inset-x-5 top-0 h-1 rounded-b-full bg-[#ffcb1f]" />}<Ellipsis aria-hidden="true" className="size-6" />Más</button></li>
      </ul>
    </nav>
  );
}

/** How many orders of the store wait for somebody. It is asked again on each screen, and when one of them changes. */
function useWaitingOrders(signedIn: boolean, pathname: string) {
  const [orders, count] = useState(0);
  useEffect(() => {
    if (!signedIn) return;
    const stop = new AbortController();
    const ask = () => {
      fetch('/api/admin/stats?view=badges', { signal: stop.signal }).then((response) => response.ok ? response.json() : null)
        .then((answer) => { if (typeof answer?.orders === 'number') count(answer.orders); }).catch(() => { /* The menu works without the number. */ });
    };
    ask();
    window.addEventListener(ORDERS_CHANGED, ask, { signal: stop.signal });
    return () => stop.abort();
  }, [signedIn, pathname]);
  return orders;
}

const COMPACT = 'admin_sidebar_collapsed';
/** The screen of orders says it to the menu, which counts them. */
export const ORDERS_CHANGED = 'panel:orders';

export default function Shell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname() ?? '';
  const [more, openMore] = useState(false), [compact, setCompact] = useState(false), [inside, setInside] = useState(false);
  const orders = useWaitingOrders(!!user, pathname);
  useEffect(() => {
    // Mercado Libre opens a product in a frame, where the menu is already outside.
    setInside(window.self !== window.top);
    try { setCompact(localStorage.getItem(COMPACT) === 'true'); } catch { /* A browser that keeps nothing. */ }
  }, []);
  useEffect(() => openMore(false), [pathname]);
  const fold = () => {
    setCompact(!compact);
    try { localStorage.setItem(COMPACT, String(!compact)); } catch { /* It lasts until the page is closed. */ }
  };

  if (pathname === '/admin/login' || inside) return <main id="main-content" className="panel min-h-dvh">{children}</main>;
  const OPTION = `flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium hover:bg-(--faint) ${FOCUS}`;
  return (
    <div className="panel min-h-dvh">
      <aside className={`fixed inset-y-0 left-0 z-30 hidden bg-[#07122E] lg:block ${compact ? 'w-19' : 'w-64'} dark:border-r dark:border-(--line)`}>
        <SideMenu user={user} orders={orders} compact={compact} onLogout={logout} onCompact={fold} />
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-(--line) bg-(--card) px-4 lg:hidden">
        <Image src="/logo.png" alt="" width={32} height={32} className="size-8 rounded-full object-cover" />
        <p className="min-w-0 flex-1 truncate font-semibold">Taller A&amp;R</p>
        <a href="/" target="_blank" rel="noopener" className={`-mr-2 inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-medium text-(--link) ${FOCUS}`}><Store aria-hidden="true" className="size-5" />Ver la tienda</a>
      </header>

      <main id="main-content" className={`min-w-0 px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8 ${compact ? 'lg:ml-19' : 'lg:ml-64'}`}>
        <div className="mx-auto w-full max-w-7xl">{children}</div>
      </main>

      <PhoneBar role={user?.role} orders={orders} onMore={() => openMore(true)} />
      {more && (
        <Sheet title="Más" onClose={() => openMore(false)}>
          <div className="pb-2"><Screens role={user?.role} orders={orders} skip={4} onNavy={false} /></div>
          <div className="border-t border-(--line) pt-2">
            <ThemeButton className={OPTION} labelled />
            <button type="button" onClick={logout} className={OPTION}><LogOut aria-hidden="true" className="size-5" />Cerrar sesión</button>
          </div>
          {user && <p className="truncate px-3 pt-2 text-sm text-(--soft)">{user.name || user.email}, {ROLE_NAMES[user.role].toLowerCase()}</p>}
        </Sheet>
      )}
    </div>
  );
}
