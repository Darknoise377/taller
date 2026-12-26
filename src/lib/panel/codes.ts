import { DAY } from '@/lib/meli/analytics';
import { formatCurrency } from '@/utils/formatCurrency';
import type { CatalogueItem } from './catalogue';
import { covers, priceNotes, readScope, scopeWords, type Scope } from './offers';
import { dayName } from './period';

/** The orders already paid that carry a code. The money, only for who may see it. */
export interface Used { orders: number; total?: number }
export interface PanelCode extends Scope, Used { id: string; code: string; /** Only for the owner: the buyers never read it. */ description: string; discount: number; isActive: boolean; expiresAt: string | null }
export interface PanelSeller extends Used { id: string; name: string; code: string }
export interface PanelCodes { promotions: PanelCode[]; sellers: PanelSeller[] }

/** The assistant writes its orders under this seller (`api/chat` and WhatsApp). */
export const ASSISTANT = 'ASISTENTE_VIRTUAL';

const BOGOTA = 5 * 3_600_000;
/** The last day of a code counts whole, with the clock of Colombia. */
export const endOfDay = (day: string) => day ? new Date(Date.parse(`${day}T00:00:00Z`) + BOGOTA + DAY - 1).toISOString() : null;
export const lastDay = (moment: string | null) => moment ? new Date(Date.parse(moment) - BOGOTA).toISOString().slice(0, 10) : '';

export function codeState({ isActive, expiresAt }: Pick<PanelCode, 'isActive' | 'expiresAt'>, now: number): { label: string; tone: 'good' | 'calm' } {
  const last = expiresAt && Date.parse(expiresAt);
  if (last && last < now) return { label: `Venció el ${dayName(last)}`, tone: 'calm' };
  if (!isActive) return { label: 'Apagado', tone: 'calm' };
  return { label: last ? `Sirve hasta el ${dayName(last)}` : 'Sirve', tone: 'good' };
}

export const codeWords = (code: Scope & { discount: number }) => `${code.discount} % menos en ${scopeWords(code, 'toda la compra')}`;
export const usedWords = ({ orders, total }: Used) => !orders ? 'Todavía no se ha usado' : `${orders} ${orders === 1 ? 'pedido pagado' : 'pedidos pagados'}${total === undefined ? '' : ` por ${formatCurrency(total)}`}`;

/** What a part costs with the code alone. */
export const priceWithCode = ({ discount }: Pick<PanelCode, 'discount'>, price: number) => Math.round(price * (1 - discount / 100));
export const codeNotes = (code: Scope & { discount: number }, parts: CatalogueItem[]) => priceNotes(parts.filter((part) => covers(code, part)), ({ price }) => priceWithCode(code, price));

const CODE = /^[A-ZÑ0-9_-]{3,30}$/, WRONG_CODE = { error: 'El código lleva de 3 a 30 letras o números, sin espacios.' };
const written = (value: unknown) => String(value ?? '').trim().toUpperCase();

export interface CodeData extends Scope { code: string; description: string; discount: number; isActive: boolean; expiresAt: Date | null }

/** A code as it was sent, or what is wrong with it. */
export function readCode(body: Record<string, unknown>): { data: CodeData } | { error: string } {
  const code = written(body.code), discount = Number(body.discount), expiresAt = body.expiresAt ? new Date(body.expiresAt as string) : null;
  if (!CODE.test(code)) return WRONG_CODE;
  if (!(discount >= 1 && discount <= 90)) return { error: 'El descuento va de 1 a 90 %.' };
  if (expiresAt && Number.isNaN(expiresAt.getTime())) return { error: 'Revisa el último día.' };
  const scope = readScope(body);
  return 'error' in scope ? scope : { data: { code, description: String(body.description ?? '').trim(), discount, isActive: body.isActive !== false, expiresAt, ...scope } };
}

export function readSeller(body: Record<string, unknown>): { data: { name: string; code: string } } | { error: string } {
  const name = String(body.name ?? '').trim(), code = written(body.code);
  if (!name) return { error: 'Escribe el nombre del vendedor.' };
  return CODE.test(code) ? { data: { name, code } } : WRONG_CODE;
}
