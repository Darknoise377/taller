'use client';

import { PaymentMethodLabels } from '@/constants/order';
import { stateOf, summary, VIEWS, type OrderView, type PanelOrder } from '@/lib/panel/orders';
import { dayWords } from '@/lib/panel/period';
import { formatCurrency } from '@/utils/formatCurrency';
import { Empty, FOCUS, Pill } from '../ui/kit';

/** One order in each line. On a phone the same line folds: who and how much, what, and how it goes. */
export default function OrderList({ orders, view, search, now, onOpen }: { orders: PanelOrder[]; view: OrderView; search: string; now: number; onOpen: (id: number) => void }) {
  if (!orders.length && search) return <Empty title={`Ningún pedido coincide con «${search}»`}>Busca por nombre, celular, repuesto, ciudad, guía o número de pedido.</Empty>;
  if (!orders.length) return <Empty title={VIEWS.find(({ id }) => id === view)!.empty}>{view === 'todos' && 'Cuando alguien compre en tu página, lo verás aquí.'}</Empty>;
  return (
    <ul className="divide-y divide-(--line) overflow-hidden rounded-2xl border border-(--line) bg-(--card)">
      {orders.map((order) => {
        const { label, tone } = stateOf(order);
        return (
          <li key={order.id}>
            <button type="button" onClick={() => onOpen(order.id)}
              className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 px-4 py-3.5 text-left text-sm transition-colors hover:bg-(--faint) md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.6fr)_minmax(0,1fr)_7rem_8.5rem] ${FOCUS} focus-visible:ring-inset`}>
              <span className="min-w-0"><span className="block truncate font-semibold">{order.customer.name}</span> <span className="block text-(--soft)">Pedido {order.id}, {dayWords(Date.parse(order.createdAt), now)}</span></span>{' '}
              <span className="order-2 col-span-2 line-clamp-2 min-w-0 md:order-none md:col-span-1">{summary(order)}</span>{' '}
              <span className="order-3 min-w-0 text-(--soft) md:order-none"><span className="block truncate">{order.delivery?.city ?? 'Entrega por coordinar'}</span> <span className="block">{PaymentMethodLabels[order.paymentMethod]}</span></span>{' '}
              <span className="order-1 text-right font-semibold tabular-nums md:order-none">{formatCurrency(order.total)}</span>{' '}
              <span className="order-4 self-end text-right md:order-none md:self-auto"><Pill tone={tone}>{label}</Pill></span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
