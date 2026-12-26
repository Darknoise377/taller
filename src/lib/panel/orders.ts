import type { OrderStatus, PaymentMethod } from '@/types/order';
import { formatCurrency } from '@/utils/formatCurrency';

export interface OrderLine { key: string; kind: 'product' | 'combo'; id: string; name: string; imageUrl: string | null; units: number; /** What was charged for each one. */ price: number; /** What goes in the box, when the name does not say it. */ contents?: string[] }

/** An order as the panel shows it. What nobody has written yet is null, never the text that the store saves in its place. */
export interface PanelOrder {
  id: number;
  reference: string;
  createdAt: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  total: number;
  shipping: number;
  /** Paid, and by then there were no units left to set aside. */
  unreserved: boolean;
  customer: { name: string; email: string | null; phone: string | null; document: string | null };
  delivery: { address: string; city: string; department: string | null; postalCode: string | null } | null;
  /** What the seller wrote in a payment link. */
  note: string | null;
  tracking: { number: string | null; url: string | null };
  transaction: string | null;
  seller: string | null;
  coupon: string | null;
  /** An email to the buyer did not go out and waits to be sent again. */
  unsent: boolean;
  lines: OrderLine[];
}

type State = { status: string; paymentMethod: string };
/** Cash on delivery is sent before it is paid. */
export const toShip = ({ status, paymentMethod }: State) => status === 'APPROVED' || (status === 'PENDING' && paymentMethod === 'CONTRAENTREGA');
export const toCollect = (order: State) => order.status === 'PENDING' && !toShip(order);

/** The lists of the screen. Each order is in one of them, and all of them in the last. */
export const VIEWS = [
  { id: 'despachar', label: 'Por despachar', empty: 'No hay pedidos por despachar', has: toShip },
  { id: 'cobrar', label: 'Sin pagar', empty: 'No hay pedidos sin pagar', has: toCollect },
  { id: 'enviados', label: 'Enviados', empty: 'No hay pedidos enviados', has: ({ status }: State) => status === 'SHIPPED' },
  { id: 'cancelados', label: 'Cancelados', empty: 'No hay pedidos cancelados', has: ({ status }: State) => status === 'CANCELLED' || status === 'DECLINED' },
  { id: 'todos', label: 'Todos', empty: 'Aún no hay pedidos', has: () => true },
] as const;
export type OrderView = (typeof VIEWS)[number]['id'];
export const countViews = (orders: PanelOrder[]) => Object.fromEntries(VIEWS.map(({ id, has }) => [id, orders.filter(has).length])) as Record<OrderView, number>;

export function stateOf(order: PanelOrder): { label: string; tone: 'good' | 'warn' | 'bad' | 'calm' } {
  if (order.unreserved && order.status === 'APPROVED') return { label: 'Sin unidades', tone: 'bad' };
  if (toShip(order)) return { label: 'Por despachar', tone: 'warn' };
  if (order.status === 'SHIPPED') return { label: 'Enviado', tone: 'good' };
  if (order.status === 'DECLINED') return { label: 'Pago rechazado', tone: 'calm' };
  return order.status === 'CANCELLED' ? { label: 'Cancelado', tone: 'calm' } : { label: 'Sin pagar', tone: 'calm' };
}

const month = ({ createdAt }: PanelOrder) => new Date(Date.parse(createdAt) - 5 * 3_600_000).toISOString().slice(0, 7);
/** `wanted` is a month of the calendar of Colombia, as «2026-12». Empty is any. */
export const inMonth = (order: PanelOrder, wanted: string) => !wanted || month(order) === wanted;
export const monthsOf = (orders: PanelOrder[]) => [...new Set(orders.map(month))].sort().reverse();

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Every word, wherever it is. A short number is the number of the order: inside a phone it says nothing. */
export function matches(order: PanelOrder, text: string): boolean {
  const asked = plain(text).replace(/#/g, '').trim();
  if (/^\d{1,2}$/.test(asked)) return String(order.id) === asked;
  const { id, reference, customer, delivery, tracking, seller, coupon, lines } = order;
  const all = plain([id, reference, ...Object.values(customer), ...Object.values(delivery ?? {}), tracking.number, seller, coupon, ...lines.map(({ name }) => name)].filter(Boolean).join(' '));
  return asked.split(/\s+/).every((word) => all.includes(word));
}

/** «Filtro de aceite y 2 más». */
export const summary = ({ lines }: PanelOrder) => !lines.length ? 'Sin repuestos' : lines.length > 1 ? `${lines[0].name} y ${lines.length - 1} más` : lines[0].name;

/** What to tell the buyer now, ready to send or to change. */
export function firstMessage(order: PanelOrder, origin: string): string {
  const { customer, total, reference, tracking } = order, what = summary(order);
  const name = /^(cliente|venta) whatsapp/i.test(customer.name) ? '' : `, ${customer.name.trim().split(/\s+/)[0]}`;
  const hello = `Hola${name}. Te escribimos de Taller A&R`;
  if (toCollect(order)) return `${hello}. Tu pedido de ${what} por ${formatCurrency(total)} está listo para pagar${order.paymentMethod === 'WOMPI' ? ` aquí: ${origin}/api/wompi/redirect?ref=${encodeURIComponent(reference)}` : ''}\n¿Te ayudamos con algo?`;
  if (toShip(order)) return `${hello}. Ya estamos alistando tu pedido de ${what}.`;
  if (order.status === 'SHIPPED') return `${hello}. Tu pedido de ${what} va en camino.${tracking.number ? ` La guía es ${tracking.number}.` : ''}${tracking.url ? ` Síguelo aquí: ${tracking.url}` : ''}`;
  return `${hello} por tu pedido de ${what}.`;
}

/** A chat with a buyer. A Colombian mobile is usually saved without the code of the country. */
export function chatWith(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  return `https://wa.me/${/^3\d{9}$/.test(digits) ? `57${digits}` : digits}?text=${encodeURIComponent(message)}`;
}

/** What the form of the carrier asks for, to paste it at once. */
export const shippingText = ({ customer, delivery }: PanelOrder) => [
  customer.name, customer.document && `C.C. ${customer.document}`, customer.phone && `Cel. ${customer.phone}`, delivery?.address, delivery && [delivery.city, delivery.department].filter(Boolean).join(', '),
].filter(Boolean).join('\n');

/** How the total was made. The coupon is what is missing, because the lines keep the price of each part. */
export function accounts({ lines, shipping, total }: PanelOrder) {
  const goods = lines.reduce((sum, { units, price }) => sum + units * price, 0);
  return { goods, shipping, discount: Math.max(0, Math.round(goods + shipping - total)), total };
}
