import type { AdminRole } from '@/types/auth';

export type UserRole = AdminRole | 'CUSTOMER';
export interface PanelUser { id: string; email: string; name: string | null; role: UserRole; createdAt: string; orders: number }

/** What each permission opens. It has to say the same as the menu (config/adminMenu) and the middleware. */
export const PERMISSIONS: { value: UserRole; label: string; text: string }[] = [
  { value: 'VENDEDOR', label: 'Vendedor', text: 'Consulta pedidos, productos y códigos. No ve cuánto vende la tienda.' },
  { value: 'ADMIN', label: 'Administrador', text: 'Maneja todo, menos los usuarios, los códigos y el registro de seguridad.' },
  { value: 'SUPERADMIN', label: 'Administrador principal', text: 'Maneja todo, también quién entra al panel.' },
  { value: 'CUSTOMER', label: 'Cliente', text: 'Compra con su cuenta. No entra al panel.' },
];
export const permission = (role: string) => PERMISSIONS.find(({ value }) => value === role);

export interface UserData { email: string; name: string; role: UserRole; password?: string }

/** A user as it was sent, or what is wrong. The password of one that exists is only sent to change it. */
export function readUser(body: Record<string, unknown>, isNew: boolean): { data: UserData } | { error: string } {
  // People sign in with their mail in small letters.
  const email = String(body.email ?? '').trim().toLowerCase(), name = String(body.name ?? '').trim(), password = String(body.password ?? ''), role = permission(String(body.role))?.value;
  if (!name) return { error: 'Escribe el nombre.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Revisa el correo.' };
  if (!role) return { error: 'Elige qué puede hacer.' };
  if ((isNew || password) && password.length < 8) return { error: 'La contraseña lleva 8 letras o números, o más.' };
  return { data: { email, name, role, ...(password && { password }) } };
}
