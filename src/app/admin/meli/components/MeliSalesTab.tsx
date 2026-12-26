'use client';

import { useMemo, useState } from 'react';
import { Button, Card, Input, Segmented } from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { readableName } from '@/lib/catalog/partName';
import { orderAmounts, summarizeOrders } from '@/lib/meli/orderAmounts';
import { saleState } from '@/lib/panel/meli';
import { timeWords } from '@/lib/panel/period';
import { formatCurrency } from '@/utils/formatCurrency';
import { plural } from '../../ui/charts';
import { LINK, Pill } from '../../ui/kit';
import type { MeliConfig, MeliOrderRow } from '../types';
import FinancialSummary from './FinancialSummary';
import MeliTable from './MeliTable';

type RawPayload = NonNullable<MeliOrderRow['rawPayload']>;

interface MeliSalesTabProps {
  open: (orderId: string) => void;
  connected: boolean;
  config: MeliConfig | null;
  orders: MeliOrderRow[];
  ordersLoading: boolean;
  orderDateRange: [string, string] | null;
  setOrderDateRange: (range: [string, string] | null) => void;
  syncingOrders: boolean;
  now: number;
  handleSyncOrdersFromMeli: () => Promise<void>;
}

/** What was sold, as a person would write it. */
export function soldNames(payload: RawPayload | null | undefined): string {
  const names = (payload?.order_items ?? []).flatMap(({ item, quantity = 1 }) => item?.title?.trim() ? [`${readableName(item.title)}${quantity > 1 ? ` (${quantity} unidades)` : ''}`] : []);
  return names.join(', ') || 'Venta sin detalle';
}

function buyerOf(payload: RawPayload | null | undefined): string {
  const { first_name, last_name, nickname, email } = payload?.buyer ?? {};
  return [first_name?.trim(), last_name?.trim()].filter(Boolean).join(' ') || nickname?.trim() || email || 'Comprador sin nombre';
}

function placeOf(payload: RawPayload | null | undefined): string {
  const address = payload?.shipping?.receiver_address, name = (place?: { name: string } | string) => typeof place === 'object' ? place.name : place;
  return [name(address?.city), name(address?.state)].filter(Boolean).join(', ');
}

const moment = (order: MeliOrderRow) => new Date(order.rawPayload?.date_created ?? order.createdAt).getTime();
const STATES: Record<string, (order: MeliOrderRow) => boolean> = {
  all: () => true,
  paid: (order) => orderAmounts(order, null).paid,
  pending: ({ status }) => ['payment_required', 'pending', 'confirmed', 'payment_in_process', 'partially_paid'].includes(status.toLowerCase()),
  cancelled: ({ status }) => status.toLowerCase() === 'cancelled',
  refund: ({ status, rawPayload }) => ['refunded', 'partially_refunded'].includes(status) || !!rawPayload?.payments?.some((payment) => payment.status === 'refunded' || (payment.transaction_amount_refunded ?? 0) > 0),
};

export default function MeliSalesTab({ now, open, connected, config, orders, ordersLoading, orderDateRange, setOrderDateRange, syncingOrders, handleSyncOrdersFromMeli }: MeliSalesTabProps) {
  const [state, choose] = useState('all');
  const [search, setSearch] = useState('');

  const found = useMemo(() => {
    const [start, end] = orderDateRange ?? ['', ''], words = search.toLowerCase().trim();
    return orders.filter((order) => {
      const time = moment(order), day = Number.isFinite(time) ? new Date(time).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }) : '';
      if ((start && day < start) || (end && (!day || day > end)) || !STATES[state](order)) return false;
      return !words || [order.meliOrderId, buyerOf(order.rawPayload), order.rawPayload?.buyer?.nickname, soldNames(order.rawPayload)].join(' ').toLowerCase().includes(words);
    }).sort((a, b) => (moment(b) || 0) - (moment(a) || 0));
  }, [orders, orderDateRange, state, search]);
  const totals = useMemo(() => summarizeOrders(found.map((order) => orderAmounts(order, config))), [found, config]);

  const columns: ColumnsType<MeliOrderRow> = useMemo(() => [
    {
      title: 'Venta', key: 'sold',
      // The row opens the sale wherever it is touched. The button is the way in for the keyboard.
      render: (_, order) => <div><button type="button" className={`${LINK} text-left text-(--ink)!`}>{soldNames(order.rawPayload)}</button>{' '}
        <small>{Number.isFinite(moment(order)) ? `${timeWords(moment(order), now)}, venta ${order.meliOrderId}` : `Venta ${order.meliOrderId}`}</small></div>,
    },
    { title: 'Estado', key: 'status', width: 170, render: (_, order) => { const { label, tone } = saleState(order); return <Pill tone={tone}>{label}</Pill>; } },
    { title: 'Comprador', key: 'buyer', width: '24%', render: (_, { rawPayload }) => <div>{buyerOf(rawPayload)}{' '}<small>{placeOf(rawPayload)}</small></div> },
    {
      title: 'Valor', key: 'value', align: 'right', width: 160,
      render: (_, order) => {
        const { gross, net, estimatedCommission, estimatedShipping } = orderAmounts(order, config);
        return <div className="text-right"><strong className="font-semibold">{gross == null ? 'Sin importe' : formatCurrency(gross)}</strong>{' '}
          {net != null && <small>Recibes {estimatedCommission || estimatedShipping ? 'cerca de ' : ''}{formatCurrency(net)}</small>}</div>;
      },
    },
  ], [config, now]);

  return (
    <div className="space-y-5">
      <FinancialSummary totals={totals} />
      <Card
        title={<span className="text-base font-bold sm:text-lg">Todas las ventas</span>}
        extra={<Button icon={<SyncOutlined spin={syncingOrders} />} loading={syncingOrders} disabled={!connected} onClick={handleSyncOrdersFromMeli}>Traer las ventas nuevas</Button>}
      >
        <div className="mb-4 flex flex-col items-start justify-between gap-3 md:flex-row md:items-center">
          <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
            <Segmented
              value={state}
              onChange={(value) => choose(String(value))}
              options={[
                { label: 'Todas', value: 'all' },
                { label: 'Pagadas', value: 'paid' },
                { label: 'Sin pagar', value: 'pending' },
                { label: 'Canceladas', value: 'cancelled' },
                { label: 'Reembolsos', value: 'refund' },
              ]}
            />
            <div className="meli-dates">
              <label>Desde<input type="date" value={orderDateRange?.[0] ?? ''} max={orderDateRange?.[1] || undefined}
                onChange={(event) => setOrderDateRange([event.target.value, orderDateRange?.[1] ?? ''])} /></label>
              <label>Hasta<input type="date" value={orderDateRange?.[1] ?? ''} min={orderDateRange?.[0] || undefined}
                onChange={(event) => setOrderDateRange([orderDateRange?.[0] ?? '', event.target.value])} /></label>
            </div>
          </div>
          <Input.Search aria-label="Buscar ventas" placeholder="Repuesto, comprador o número" allowClear value={search} onChange={(event) => setSearch(event.target.value)} className="w-full md:max-w-xs" />
        </div>
        <MeliTable
          primaryFields={['status', 'value']}
          dataSource={found}
          rowKey="meliOrderId"
          loading={ordersLoading}
          size="small"
          pagination={{ defaultPageSize: 15, showSizeChanger: true, showTotal: (total) => plural(total, 'venta', 'ventas') }}
          onRow={(order) => ({ onClick: () => open(order.meliOrderId), className: 'cursor-pointer transition-colors hover:bg-(--faint)' })}
          locale={{ emptyText: ordersLoading ? 'Consultando las ventas' : orders.length ? 'Ninguna venta coincide con lo que elegiste' : 'Aún no hay ventas de Mercado Libre' }}
          columns={columns}
        />
      </Card>
    </div>
  );
}
