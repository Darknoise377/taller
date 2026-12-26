import type { AdminRole } from '@/types/auth';

const RANK: Record<AdminRole, number> = { SUPERADMIN: 3, ADMIN: 2, VENDEDOR: 1 };
export const hasRole = (role: AdminRole, needed: AdminRole) => RANK[role] >= RANK[needed];

export const ROLE_NAMES: Record<AdminRole, string> = { SUPERADMIN: 'Administrador principal', ADMIN: 'Administrador', VENDEDOR: 'Vendedor' };

/** The screens of the panel and who opens them: the menu shows them and the middleware enforces it. */
export const ADMIN_SCREENS = [
  { href: '/admin', label: 'Inicio', group: '', role: 'VENDEDOR' },
  { href: '/admin/orders', label: 'Pedidos', group: '', role: 'VENDEDOR' },
  { href: '/admin/products', label: 'Productos', group: '', role: 'VENDEDOR' },
  { href: '/admin/analytics', label: 'Estadísticas', group: '', role: 'ADMIN' },
  { href: '/admin/meli', label: 'Mercado Libre', group: 'Vender más', role: 'ADMIN' },
  { href: '/admin/combos', label: 'Combos', group: 'Vender más', role: 'ADMIN' },
  { href: '/admin/flash-sales', label: 'Ofertas', group: 'Vender más', role: 'ADMIN' },
  { href: '/admin/codes', label: 'Códigos y vendedores', group: 'Vender más', role: 'VENDEDOR' },
  { href: '/admin/shipping', label: 'Envíos y campaña', group: 'Vender más', role: 'ADMIN' },
  { href: '/admin/chat-analytics', label: 'Conversaciones', group: 'Clientes', role: 'ADMIN' },
  { href: '/admin/meta', label: 'Redes sociales', group: 'Clientes', role: 'ADMIN' },
  { href: '/admin/users', label: 'Usuarios', group: 'Sistema', role: 'SUPERADMIN' },
  { href: '/admin/security-audit', label: 'Registro de seguridad', group: 'Sistema', role: 'SUPERADMIN' },
] as const satisfies readonly { href: string; label: string; group: string; role: AdminRole }[];
export type AdminScreen = (typeof ADMIN_SCREENS)[number];

/** Where to go after signing in: the screen that was asked for, when it is one of the panel. */
export function afterLogin(search: string): string {
  const asked = new URLSearchParams(search).get('volver') ?? '';
  return /^\/admin([/?][\w/?=&%.,-]*)?$/.test(asked) && !asked.includes('..') && !asked.startsWith('/admin/login') ? asked : '/admin';
}

/** The screen that an address belongs to. */
export const screenFor = (pathname: string): AdminScreen | undefined =>
  ADMIN_SCREENS.find(({ href }) => pathname === href || (href !== '/admin' && pathname.startsWith(`${href}/`)));
