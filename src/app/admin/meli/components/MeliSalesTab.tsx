'use client';

import React, { useMemo, useState } from 'react';
import {
  Button,
  Card,
  Tag,
  Input,
  Segmented,
  Tooltip,
} from 'antd';
import {
  SyncOutlined,
  EyeOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { formatCurrency } from '@/utils/formatCurrency';
import MeliReturns from './MeliReturns';
import MeliDispatch from './MeliDispatch';
import FinancialSummary from './FinancialSummary';
import MeliTable from './MeliTable';
import { orderAmounts, summarizeOrders } from '@/lib/meli/orderAmounts';
import type { MeliConfig, MeliOrderRow, MeliStatus } from '../types';
import MeliOrderDetailModal from './MeliOrderDetailModal';


type RawPayload = NonNullable<MeliOrderRow['rawPayload']>;

interface MeliSalesTabProps {
  initialReturn?:string;
  refreshStock:()=>Promise<void>;
  control:()=>void;
  status: MeliStatus | null;
  config: MeliConfig | null;
  orders: MeliOrderRow[];
  ordersLoading: boolean;
  orderDateRange: [string, string] | null;
  setOrderDateRange: (range: [string, string] | null) => void;
  syncingOrders: boolean;
  handleSyncOrdersFromMeli: () => Promise<void>;
}

const formatOrderProducts = (payload: RawPayload | null | undefined): string => {
  if (!payload?.order_items?.length) return 'Sin detalle de producto';

  return payload.order_items
    .map((orderItem) => {
      const title = orderItem?.item?.title?.trim();
      if (!title) return null;
      const quantity = orderItem?.quantity ?? 1;
      return quantity > 1 ? `${title} (x${quantity})` : title;
    })
    .filter(Boolean)
    .join(', ');
};

const formatOrderBuyer = (payload: RawPayload | null | undefined): string => {
  const firstName = payload?.buyer?.first_name?.trim();
  const lastName = payload?.buyer?.last_name?.trim();
  const fullName = [firstName, lastName].filter(Boolean).join(' ');
  const nickname = payload?.buyer?.nickname?.trim();

  if (fullName && nickname) return `${fullName} (${nickname})`;
  if (fullName) return fullName;
  if (nickname) return nickname;
  if (payload?.buyer?.email) return payload.buyer.email;
  return 'Comprador MeLi';
};

const formatSaleDate = (order: MeliOrderRow): string => {
  const dateStr = order.rawPayload?.date_created ?? order.createdAt;
  return new Date(dateStr).toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getOrderSaleDate = (order: MeliOrderRow): Date => {
  return new Date(order.rawPayload?.date_created ?? order.createdAt);
};

const renderOrderStatus = (status: string): React.ReactNode => {
  const normalized = status?.toLowerCase?.() ?? '';
  const statusMap: Record<string, { label: string; color: string }> = {
    paid: { label: 'Pagada', color: 'success' },
    cancelled: { label: 'Cancelada', color: 'error' },
    payment_required: { label: 'Pendiente', color: 'warning' },
    refunded: {label:'Reembolsada',color:'orange'},
    partially_refunded: { label: 'Reembolso parcial', color: 'processing' },
    confirmed: { label: 'Confirmada', color: 'processing' },
  };

  const mapped = statusMap[normalized] ?? {
    label: normalized ? normalized.replace(/_/g, ' ') : 'Sin estado',
    color: 'default',
  };

  return <Tag color={mapped.color} className="uppercase font-semibold text-[11px]">{mapped.label}</Tag>;
};

export default function MeliSalesTab({
  initialReturn,refreshStock,control,
  status,
  config,
  orders,
  ordersLoading,
  orderDateRange,
  setOrderDateRange,
  syncingOrders,
  handleSyncOrdersFromMeli,
}: MeliSalesTabProps) {
  const [view,setView]=useState(initialReturn?'returns':'orders');
  const [returnId,focusReturn]=useState(initialReturn);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Filtering
  const filteredOrders = useMemo(() => {
    let result = orders;

    // Date range
    if (orderDateRange) {
      const [start, end] = orderDateRange;
      result = result.filter(order => {
        const date = getOrderSaleDate(order);
        if (Number.isNaN(date.getTime())) return false;
        const local = date.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
        return (!start || local >= start) && (!end || local <= end);
      });
    }

    // Status
    if (statusFilter === 'paid') {
      result = result.filter((o) => orderAmounts(o,null).paid);
    } else if (statusFilter === 'pending') {
      result = result.filter((o) =>
        ['payment_required', 'pending', 'confirmed'].includes(o.status.toLowerCase()),
      );
    } else if (statusFilter === 'refund') {
      result=result.filter(o=>['refunded','partially_refunded'].includes(o.status) ||
        o.rawPayload?.payments?.some(p=>p.status==='refunded' || (p.transaction_amount_refunded??0)>0));
    } else if (statusFilter === 'cancelled') {
      result = result.filter((o) => o.status.toLowerCase() === 'cancelled');
    }

    // Search term
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      result = result.filter((o) => {
        const matchesId = o.meliOrderId.toLowerCase().includes(q);
        const buyerName = formatOrderBuyer(o.rawPayload).toLowerCase();
        const products = formatOrderProducts(o.rawPayload).toLowerCase();
        return matchesId || buyerName.includes(q) || products.includes(q);
      });
    }

    return result;
  }, [orders, orderDateRange, statusFilter, searchTerm]);

  // Overall Financial Metrics from filtered orders
  const metrics = useMemo(() => {
    return summarizeOrders(filteredOrders.map(order => orderAmounts(order, config)));
  }, [filteredOrders, config]);

  const handleOpenDetail = (orderId: string) => {
    setSelectedOrderId(orderId);
    setModalOpen(true);
  };

  const columns: ColumnsType<MeliOrderRow> = useMemo(
    () => [
      {
        title: 'Orden MeLi',
        dataIndex: 'meliOrderId',
        key: 'meliOrderId',
        width: 140,
        render: (id: string) => (
          <div className="font-mono text-xs font-semibold text-slate-800 flex items-center gap-1">
            <span>#{id}</span>
          </div>
        ),
      },
      {
        title: 'Estado',
        dataIndex: 'status',
        key: 'status',
        width: 100,
        render: (status: string,order) => status==='paid' && !orderAmounts(order,null).paid
          ? <Tag color="orange">Con reembolso</Tag> : renderOrderStatus(status),
      },
      {
        title: 'Comprador',
        dataIndex: 'rawPayload',
        key: 'buyer',
        width: 180,
        ellipsis: true,
        render: (payload: RawPayload | null | undefined) => (
          <div className="truncate">
            <span className="font-medium text-slate-900 block text-xs">{formatOrderBuyer(payload)}</span>
            {payload?.buyer?.email && (
              <span className="text-[11px] text-slate-400 block truncate">{payload.buyer.email}</span>
            )}
          </div>
        ),
      },
      {
        title: 'Destino',
        key: 'destination',
        width: 150,
        ellipsis: true,
        render: (_, order) => {
          const addr = order.rawPayload?.shipping?.receiver_address;
          if (!addr) {
            return <span className="text-slate-400 text-xs">A convenir</span>;
          }
          const city = typeof addr.city === 'object' ? addr.city?.name : addr.city;
          const state = typeof addr.state === 'object' ? addr.state?.name : addr.state;
          return (
            <div className="text-xs">
              <span className="font-medium text-slate-800 block truncate">{city || '—'}</span>
              <span className="text-[11px] text-slate-500 block truncate">{state || ''}</span>
            </div>
          );
        },
      },
      {
        title: 'Monto Venta',
        dataIndex: 'rawPayload',
        key: 'total_amount',
        align: 'right',
        width: 120,
        render: (_, order) => {
          const { gross, net, estimatedCommission, estimatedShipping } = orderAmounts(order, config);
          return (
            <div className="text-right">
              <div className="font-bold text-slate-900 text-xs">{gross == null ? 'Sin importe' : formatCurrency(gross)}</div>
              {net != null && (
                <div className="text-[10px] text-emerald-600 font-medium">
                  Neto {estimatedCommission || estimatedShipping ? 'est.' : ''} {formatCurrency(net)}
                </div>
              )}
            </div>
          );
        },
      },
      {
        title: 'Productos',
        dataIndex: 'rawPayload',
        key: 'products',
        ellipsis: true,
        render: (payload: RawPayload | null | undefined) => (
          <Tooltip title={formatOrderProducts(payload)}>
            <span className="text-xs text-slate-700 block truncate max-w-[280px]">
              {formatOrderProducts(payload)}
            </span>
          </Tooltip>
        ),
      },
      {
        title: 'Fecha',
        key: 'saleDate',
        width: 120,
        render: (_: unknown, order: MeliOrderRow) => (
          <span className="text-xs text-slate-500">{formatSaleDate(order)}</span>
        ),
      },
      {
        title: 'Acción',
        key: 'actions',
        fixed: 'right',
        width: 90,
        align: 'center',
        render: (_, order) => (
          <Button
            size="small"
            type="primary"
            icon={<EyeOutlined />}
            onClick={(e) => {
              e.stopPropagation();
              handleOpenDetail(order.meliOrderId);
            }}
            className="bg-blue-600 hover:bg-blue-700 text-xs"
          >
            Ver
          </Button>
        ),
      },
    ],
    [config],
  );

  return (
    <div className="space-y-5">
      <div className="md-switch" role="group" aria-label="Vista de ventas">
        <button type="button" aria-pressed={view==='orders'} onClick={()=>setView('orders')}>Órdenes</button>
        <button type="button" aria-pressed={view==='dispatch'} disabled={!status?.connected} onClick={()=>setView('dispatch')}>Despachos</button>
        <button type="button" aria-pressed={view==='returns'} onClick={()=>{focusReturn(undefined);setView('returns');}}>Devoluciones</button>
      </div>
      {view==='returns'?<MeliReturns initial={returnId} open={handleOpenDetail} refreshStock={refreshStock}/>:
        view==='dispatch' && status?.connected?<MeliDispatch open={handleOpenDetail} syncing={syncingOrders}
        inspect={id=>{focusReturn(id);setView('returns');}}
        sync={handleSyncOrdersFromMeli} control={control}/>:<>
      <FinancialSummary totals={metrics} />

      {/* Main Table Card */}
      <Card
        className="shadow-sm border-slate-200"
        title={<span className="text-base sm:text-lg font-bold text-slate-800">Órdenes de Mercado Libre</span>}
        extra={
          <Button
            type="primary"
            icon={<SyncOutlined spin={syncingOrders} />}
            loading={syncingOrders}
            disabled={!status?.connected}
            onClick={handleSyncOrdersFromMeli}
            size="small"
            className="bg-blue-600 hover:bg-blue-700 font-semibold"
          >
            Importar órdenes
          </Button>
        }
      >
        {/* Filters bar */}
        <div className="flex flex-col md:flex-row gap-3 mb-4 justify-between items-start md:items-center">
          <div className="flex flex-wrap gap-2 items-center w-full md:w-auto">
            <Segmented
              value={statusFilter}
              onChange={(v) => setStatusFilter(String(v))}
              options={[
                { label: 'Todas', value: 'all' },
                { label: 'Pagadas', value: 'paid' },
                { label: 'Pendientes', value: 'pending' },
                { label: 'Canceladas', value: 'cancelled' },
                { label: 'Reembolsos', value: 'refund' },
              ]}
            />
            <div className="meli-dates">
              <label>Desde<input type="date" value={orderDateRange?.[0] ?? ''} max={orderDateRange?.[1] || undefined}
                onChange={e => setOrderDateRange([e.target.value, orderDateRange?.[1] ?? ''])} /></label>
              <label>Hasta<input type="date" value={orderDateRange?.[1] ?? ''} min={orderDateRange?.[0] || undefined}
                onChange={e => setOrderDateRange([orderDateRange?.[0] ?? '', e.target.value])} /></label>
            </div>
          </div>

          <Input.Search
            aria-label="Buscar órdenes"
            placeholder="Buscar por ID, comprador o producto..."
            allowClear
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full md:max-w-xs"
          />
        </div>

        {/* Responsive Table */}
        <MeliTable
          primaryFields={['status', 'total_amount', 'actions']}
          dataSource={filteredOrders}
          rowKey="meliOrderId"
          loading={ordersLoading}
          size="small"
          pagination={{
            defaultPageSize: 15,
            showSizeChanger: true,
            showTotal: (total) => `${total} órdenes`,
          }}
          scroll={{ x: 800 }}
          onRow={(record) => ({
            onClick: () => handleOpenDetail(record.meliOrderId),
            className: 'cursor-pointer hover:bg-slate-50 transition-colors',
          })}
          locale={{
            emptyText: ordersLoading
              ? 'Consultando órdenes...'
              : orders.length === 0
                ? 'No hay órdenes de Mercado Libre registradas aún'
                : 'No se encontraron órdenes con los filtros actuales',
          }}
          columns={columns}
        />
      </Card>

      </>}
      {/* Order Detail Modal */}
      <MeliOrderDetailModal
        config={config}
        orderId={selectedOrderId}
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setSelectedOrderId(null);
        }}
      />
    </div>
  );
}

export { formatOrderProducts, formatOrderBuyer, formatSaleDate, getOrderSaleDate, renderOrderStatus };
