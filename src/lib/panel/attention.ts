import { DAY } from '@/lib/meli/analytics';
import type { dispatchRows } from '@/lib/meli/dispatch';
import { readableName } from '@/lib/catalog/partName';
import { toCollect, toShip } from './orders';
import { dayName } from './period';

export interface OpenOrder { id: number; status: string; paymentMethod: string; customerName: string; createdAt: Date; stockRestoredAt: Date | null }

/** Something that somebody has to do today, and the screen where it is done. */
export interface Task { id: string; count: number; title: string; detail: string; action: string; href: string; urgent: boolean }

interface Pending {
  /** Orders of the page that are paid or wait for the payment. */
  orders: OpenOrder[];
  shipments: ReturnType<typeof dispatchRows>;
  /** Publications that Mercado Libre stopped or is reviewing. */
  stopped: number;
  /** What to buy, the first thing first. */
  buy: { name: string }[];
  offers: { name: string; isActive: boolean; startTime: Date; endTime: Date | null }[];
  now: number;
}

const many = (count: number, one: string, more: string) => `${count} ${count === 1 ? one : more}`;
/** The start of a long name, until the end of a word. */
const start = (name: string) => name.length <= 40 ? name : `${name.slice(0, 40).replace(/[\s/(,-]+\S*$/, '')}…`;

const oldest = (orders: OpenOrder[]) => orders.reduce((first, order) => order.createdAt < first.createdAt ? order : first);

/** What to attend today, the urgent first. Nothing pending gives an empty list: a warning that is always on says nothing. */
export function attention({ orders, shipments, stopped, buy, offers, now }: Pending): Task[] {
  const tasks: Task[] = [];
  const add = (count: number, task: () => Omit<Task, 'count'>) => { if (count) tasks.push({ count, ...task() }); };

  const ready = orders.filter(toShip), unpaid = orders.filter(toCollect);
  const unreserved = ready.filter(({ status, stockRestoredAt }) => status === 'APPROVED' && stockRestoredAt), send = ready.filter((order) => !unreserved.includes(order));
  add(unreserved.length, () => ({
    id: 'unreserved', urgent: true, title: many(unreserved.length, 'pedido pagado sin unidades apartadas', 'pedidos pagados sin unidades apartadas'),
    detail: 'Confirma que tienes las piezas antes de prometer la entrega.', action: 'Revisar', href: '/admin/orders?ver=despachar',
  }));

  const waiting = shipments.filter(({ stage }) => stage === 'prepare'), late = waiting.filter((row) => row.late), onTime = waiting.filter((row) => !row.late);
  add(late.length, () => ({
    id: 'meli-late', urgent: true, title: many(late.length, 'venta de Mercado Libre atrasada', 'ventas de Mercado Libre atrasadas'),
    detail: 'Ya pasó el plazo de entrega al transportador y baja tu reputación.', action: 'Despachar', href: '/admin/meli?ver=despachos',
  }));
  add(send.length, () => {
    const first = oldest(send);
    return {
      id: 'ship', urgent: now - first.createdAt.getTime() > 2 * DAY, title: many(send.length, 'pedido de la página por despachar', 'pedidos de la página por despachar'),
      detail: `${send.length > 1 ? 'El más antiguo es de' : 'De'} ${first.customerName}, del ${dayName(first.createdAt.getTime())}.`, action: 'Despachar', href: '/admin/orders?ver=despachar',
    };
  });
  const today = onTime.filter((row) => row.today).length;
  add(onTime.length, () => ({
    id: 'meli-ship', urgent: false, title: many(onTime.length, 'venta de Mercado Libre por despachar', 'ventas de Mercado Libre por despachar'),
    detail: today ? `${many(today, 'se debe', 'se deben')} entregar hoy.` : 'Ninguna vence hoy.', action: 'Despachar', href: '/admin/meli?ver=despachos',
  }));
  add(unpaid.length, () => ({
    id: 'unpaid', urgent: false, title: many(unpaid.length, 'pedido sin pagar', 'pedidos sin pagar'),
    detail: 'A las 48 horas se cancelan solos. Un mensaje a tiempo puede cerrar la venta.', action: 'Escribir', href: '/admin/orders?ver=cobrar',
  }));

  const ending = offers.filter(({ isActive, startTime, endTime }) => isActive && startTime.getTime() <= now && endTime && endTime.getTime() > now && endTime.getTime() - now < 3 * DAY);
  add(ending.length, () => ({
    id: 'offers', urgent: false, title: ending.length === 1 ? `La oferta «${ending[0].name}» está por terminar` : `${ending.length} ofertas están por terminar`,
    detail: `Termina el ${dayName(Math.min(...ending.map(({ endTime }) => endTime!.getTime())))}.`, action: 'Ver ofertas', href: '/admin/flash-sales',
  }));

  // Without this limit an old sale that nobody can fix would stay here for ever.
  const doubts = shipments.filter(({ stage, orders: sales }) => stage === 'issues' && sales.some(({ date }) => date && now - Date.parse(date) < 30 * DAY));
  add(doubts.length, () => ({
    id: 'meli-check', urgent: false, title: many(doubts.length, 'venta de Mercado Libre por revisar', 'ventas de Mercado Libre por revisar'),
    detail: `${doubts[0].reason.replace(/\.$/, '')}.`, action: 'Revisar', href: '/admin/meli?ver=despachos',
  }));
  add(stopped, () => ({
    id: 'stopped', urgent: false, title: many(stopped, 'publicación frenada por Mercado Libre', 'publicaciones frenadas por Mercado Libre'),
    detail: 'Mientras tanto nadie las ve.', action: 'Corregir', href: '/admin/meli?ver=corregir',
  }));
  add(buy.length, () => ({
    id: 'buy', urgent: false, title: many(buy.length, 'repuesto por reponer', 'repuestos por reponer'),
    detail: `${start(readableName(buy[0].name))}${buy.length > 1 ? ` y ${buy.length - 1} más` : ''}.`, action: 'Ver qué comprar', href: '/admin/analytics?ver=inventario',
  }));

  return tasks.sort((a, b) => Number(b.urgent) - Number(a.urgent));
}
