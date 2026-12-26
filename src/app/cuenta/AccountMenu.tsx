'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCustomerAuth } from '@/context/CustomerAuthContext';

const PAGES = [['/cuenta/pedidos', 'Mis pedidos'], ['/cuenta/perfil', 'Mis datos'], ['/favoritos', 'Favoritos']];
const FOCUS = 'focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]';

/** Over every page of the account, for whoever has entered. */
export default function AccountMenu() {
  const { user, logout } = useCustomerAuth();
  const pathname = usePathname() ?? '';
  if (!user) return null;
  return (
    <nav aria-label="Tu cuenta" className="mb-7 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-4 dark:border-slate-800">
      {PAGES.map(([path, name]) => {
        const here = pathname.startsWith(path);
        return (
          <Link key={path} href={path} aria-current={here ? 'page' : undefined} className={`flex min-h-[40px] items-center rounded-full px-4 text-sm font-semibold ${here ? 'bg-[#0A2A66] text-white dark:bg-[#2E5FA7]' : 'bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'} ${FOCUS}`}>{name}</Link>
        );
      })}
      <button type="button" onClick={logout} className={`min-h-[40px] rounded px-2 text-sm font-semibold text-slate-700 underline dark:text-slate-300 sm:ml-auto ${FOCUS}`}>Cerrar sesión</button>
    </nav>
  );
}
