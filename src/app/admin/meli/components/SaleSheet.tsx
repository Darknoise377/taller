'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Copy, ExternalLink } from 'lucide-react';
import Sheet from '@/components/Sheet';
import { readableName } from '@/lib/catalog/partName';
import { orderAmounts } from '@/lib/meli/orderAmounts';
import { saleState, shipmentState } from '@/lib/panel/meli';
import { timeWords } from '@/lib/panel/period';
import { formatCurrency } from '@/utils/formatCurrency';
import { plural } from '../../ui/charts';
import { Failure, LINK, Outcome, Photo, Pill, SECONDARY, Skeleton } from '../../ui/kit';
import { useAction, usePanelData } from '../../ui/usePanelData';
import type { MeliConfig, MeliOrderItem, MeliOrderReceiverAddress, MeliOrderRow } from '../types';
import { LabelButton } from './LabelButton';

type Line = MeliOrderItem & { localProduct?: { id: string; images?: string[]; stock: number } | null; localCombo?: { id: string; imageUrl?: string | null } | null };
/** A sale as its service gives it: with what the store has of each part, and its shipment asked at that moment. */
export type Sale = Omit<MeliOrderRow, 'rawPayload'> & {
  rawPayload?: Omit<NonNullable<MeliOrderRow['rawPayload']>, 'order_items'> & { order_items?: Line[] };
  shipment?: { status?: string; substatus?: string; logistic_type?: string; tracking_number?: string; receiver_address?: MeliOrderReceiverAddress } | null;
  labelShipmentId?: string | null;
};

const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="border-t border-(--line) py-5"><h3 className="mb-2.5 font-semibold">{title}</h3>{children}</section>;
const placeName = (place?: { name: string } | string) => typeof place === 'object' ? place.name : place;
const phoneOf = (phone?: { area_code?: string; number?: string } | string) => typeof phone === 'object' ? [phone.area_code, phone.number].filter(Boolean).join(' ') : phone;

function Sold({ order, config }: { order: Sale; config: MeliConfig | null }) {
  const lines = order.rawPayload?.order_items ?? [], { gross, commission, shipping, net, paid, contribution, estimatedCommission, estimatedShipping, pack } = orderAmounts(order, config);
  const line = (name: string, value: string, strong = '') => <div className={`flex justify-between gap-4 ${strong || 'text-(--soft)'}`}><dt>{name}</dt> <dd className="tabular-nums">{value}</dd></div>;
  const spent = (value: number | null) => value == null ? 'Sin confirmar' : value ? formatCurrency(-value) : 'Sin costo', STRONG = 'border-t border-(--line) pt-2 font-semibold';
  return (
    <Part title="Lo que compró">
      <ul className="space-y-3">
        {lines.map(({ item, quantity = 1, unit_price, full_unit_price, localProduct, localCombo }, index) => {
          const name = readableName(item?.title ?? 'Repuesto sin nombre'), price = unit_price ?? full_unit_price ?? 0, href = localProduct ? `/admin/products?edit=${localProduct.id}` : localCombo ? `/admin/combos?combo=${localCombo.id}` : undefined;
          return (
            <li key={`${item?.id}-${index}`} className="flex items-center gap-3 text-sm">
              <Photo src={localProduct?.images?.[0] ?? localCombo?.imageUrl} />
              <span className="min-w-0 flex-1">
                {href ? <Link href={href} className={`line-clamp-2 ${LINK} text-(--ink)!`}>{name}</Link> : <span className="line-clamp-2 font-semibold">{name}</span>}{' '}
                <span className="text-(--soft)">{quantity} × {formatCurrency(price)}</span>{' '}
                {localProduct && <span className="block text-(--soft)">{localProduct.stock > 0 ? `${localProduct.stock === 1 ? 'Te queda' : 'Te quedan'} ${plural(localProduct.stock, 'unidad', 'unidades')}` : 'Agotado en tu tienda'}</span>}
              </span>{' '}
              <span className="font-medium tabular-nums">{formatCurrency(price * quantity)}</span>
            </li>
          );
        })}
      </ul>
      <dl className="mt-4 grid gap-1.5 border-t border-(--line) pt-3 text-sm">
        {line('Total', gross == null ? 'Sin confirmar' : formatCurrency(gross), 'font-semibold')}{' '}
        {paid && <>
          {line(estimatedCommission ? 'Comisión, calculada' : 'Comisión', spent(commission))}{' '}
          {line(pack ? 'Envío, va con otra venta' : estimatedShipping ? 'Envío, calculado' : 'Envío', spent(shipping))}{' '}
          {net != null && line('Recibes', formatCurrency(net), STRONG)}{' '}
          {net != null && order.purchaseCost != null && line('Lo que te costó', formatCurrency(-order.purchaseCost - (order.operatingCost ?? 0)))}{' '}
          {contribution != null && line(contribution < 0 ? 'Perdiste' : 'Ganaste', formatCurrency(Math.abs(contribution)), `${STRONG} ${contribution < 0 ? 'text-(--bad)' : ''}`)}
        </>}
      </dl>
    </Part>
  );
}

function Delivery({ order, paid }: { order: Sale; paid: boolean }) {
  const { shipment, rawPayload, labelShipmentId } = order, buyer = rawPayload?.buyer, address = shipment?.receiver_address ?? rawPayload?.shipping?.receiver_address;
  const name = [buyer?.first_name, buyer?.last_name].filter(Boolean).join(' '), phone = phoneOf(buyer?.phone) || address?.receiver_phone, place = [placeName(address?.city), placeName(address?.state)].filter(Boolean).join(', ');
  const state = shipmentState(shipment ?? (rawPayload?.shipping?.id ? null : rawPayload?.shipping));
  return (
    <Part title="Comprador y entrega">
      <div className="space-y-0.5 text-sm [overflow-wrap:anywhere]">
        {paid && <p className="mb-2"><Pill tone={state.tone}>{state.label}</Pill></p>}
        <p className="font-medium">{name || buyer?.nickname || 'Comprador sin nombre'}</p>
        {name && buyer?.nickname && <p className="text-(--soft)">Usuario {buyer.nickname}</p>}
        {phone && <p>{phone}</p>}
        {buyer?.email && <p>{buyer.email}</p>}
        {buyer?.billing_info?.doc_number && <p>{buyer.billing_info.doc_type ?? 'C.C.'} {buyer.billing_info.doc_number}</p>}
        {address ? <p className="pt-2">{address.receiver_name && address.receiver_name !== name && <>Recibe {address.receiver_name}<br /></>}{[address.street_name, address.street_number].filter(Boolean).join(' ')}{address.comment && <><br />{address.comment}</>}{place && <><br />{place}</>}</p>
          : <p className="pt-2 text-(--soft)">Mercado Libre no muestra la dirección de esta venta.</p>}
        {shipment?.tracking_number && <p className="pt-2">Guía {shipment.tracking_number}</p>}
        {shipment?.logistic_type === 'fulfillment' && <p className="pt-2 text-(--soft)">La despacha Mercado Libre desde su bodega.</p>}
      </div>
      {labelShipmentId && <div className="mt-3"><LabelButton ids={[labelShipmentId]} /></div>}
    </Part>
  );
}

export function SaleView({ order, config, now }: { order: Sale; config: MeliConfig | null; now: number }) {
  const { label, tone } = saleState(order), time = Date.parse(order.rawPayload?.date_created ?? String(order.createdAt)), { busy, problem, done, run } = useAction();
  return (
    <div className="pb-6">
      <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"><Pill tone={tone}>{label}</Pill> <span className="text-(--soft)">{Number.isFinite(time) ? `${timeWords(time, now)}, venta ${order.meliOrderId}` : `Venta ${order.meliOrderId}`}</span></p>
      <div className="mb-5 flex flex-wrap gap-2">
        <a href={`https://www.mercadolibre.com.co/ventas/${order.meliOrderId}/detalle`} target="_blank" rel="noopener noreferrer" className={SECONDARY}><ExternalLink aria-hidden="true" className="size-4" />Ver en Mercado Libre</a>
        <button type="button" disabled={busy} onClick={() => void run(async () => { await navigator.clipboard.writeText(order.meliOrderId).catch(() => { throw new Error('Tu navegador no dejó copiar el número.'); }); return 'Número copiado.'; })} className={SECONDARY}><Copy aria-hidden="true" className="size-4" />Copiar el número</button>
      </div>
      <Outcome problem={problem} done={done} />
      <Sold order={order} config={config} />
      <Delivery order={order} paid={order.status.toLowerCase() === 'paid'} />
    </div>
  );
}

/** One sale of Mercado Libre over the screen. */
export default function SaleSheet({ id, config, onClose }: { id: string; config: MeliConfig | null; onClose: () => void }) {
  const { data, error, reload } = usePanelData<{ order: Sale }>(`/api/admin/meli/orders/${encodeURIComponent(id)}`);
  return (
    <Sheet side="right" title="Venta de Mercado Libre" onClose={onClose}>
      {data ? <SaleView order={data.order} config={config} now={Date.now()} /> : error ? <Failure message={error} onRetry={reload} /> : <div role="status" aria-label="Abriendo la venta" className="grid gap-4"><Skeleton className="h-10" /><Skeleton className="h-40" /><Skeleton className="h-40" /></div>}
    </Sheet>
  );
}
