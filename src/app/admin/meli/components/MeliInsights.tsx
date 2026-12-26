'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Button, Input, InputNumber, Select } from 'antd';
import { byPublication, visitsByListing, type Sale } from '@/lib/meli/analytics';
import { readableName } from '@/lib/catalog/partName';
import { dayName, dayWords } from '@/lib/panel/period';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { plural } from '../../ui/charts';
import { Choice, LINK } from '../../ui/kit';
import { percent } from './MeliPerformance';
import type { ListingRow, MeliOrderRow } from '../types';

type Props = {
  sales: Sale[]; all: Sale[]; products: ListingRow[]; now: number; target: number;
  setTarget: (n: number) => void; editOrder: (o: MeliOrderRow) => void; editProduct: (id: string) => void;
  refreshVisits: () => void; refreshing: boolean; busy: boolean;
};
type Tab = 'alerts' | 'items' | 'visits';

const FILTERS: Record<Tab, [string, string][]> = {
  alerts: [['all', 'Todo'], ['loss', 'Con pérdida'], ['low', 'Con poca ganancia'], ['pending', 'Sin completar']],
  items: [['all', 'Lo que más vendió'], ['profit', 'Lo que más dejó'], ['margin', 'Lo que menos dejó']],
  visits: [['all', 'Todas'], ['zero', 'Con visitas y sin ventas'], ['old', 'Por actualizar']],
};
const joined = (parts: string[]) => parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : parts[0];

/** What the sales of these dates need from the owner, the worst first. */
function toReview(sales: Sale[], target: number, now: number) {
  const rank = ['loss', 'low', 'pending'];
  return sales.flatMap(({ order, time, contribution, gross, estimatedCommission, estimatedShipping, pack }) => {
    const title = readableName(order.rawPayload?.order_items?.[0]?.item?.title ?? 'Venta sin detalle'), number = `Venta ${order.meliOrderId}${Number.isFinite(time) ? `, ${dayWords(time, now)}` : ''}.`;
    if (contribution == null) {
      const missing = [order.purchaseCost == null && 'el costo de compra', order.operatingCost == null && 'la preparación', estimatedCommission && 'la comisión real', (pack || estimatedShipping) && 'el envío real'].filter((name) => name !== false);
      const written = order.purchaseCost != null && order.operatingCost != null;
      return [{ order, title, reason: 'pending', detail: `${number} Falta ${joined(missing) ?? 'saber en cuánto se vendió'}.`, action: written ? 'Revisar' : 'Escribir el costo' }];
    }
    if (contribution >= 0 && !(gross && contribution * 100 < target * gross)) return [];
    const share = percent(gross ? Math.abs(contribution) * 100 / gross : null);
    return [contribution < 0
      ? { order, title, reason: 'loss', detail: `${number} Perdiste ${money(-contribution)}, el ${share} de lo vendido.`, action: 'Revisar' }
      : { order, title, reason: 'low', detail: `${number} Ganaste ${money(contribution)}, el ${share} de lo vendido.`, action: 'Revisar' }];
  }).sort((a, b) => rank.indexOf(a.reason) - rank.indexOf(b.reason));
}

export default function MeliInsights({ sales, all, products, now, target, setTarget, editOrder, editProduct, refreshVisits, refreshing, busy }: Props) {
  const [tab, setTab] = useState<Tab>('alerts');
  const [query, search] = useState('');
  const [filter, setFilter] = useState('all');
  const [limit, show] = useState(6);
  const groups = useMemo(() => byPublication(sales, products), [sales, products]);
  const readings = useMemo(() => visitsByListing(products, all, now), [products, all, now]);
  const alerts = useMemo(() => toReview(sales, target, now), [sales, target, now]);
  const withoutCost = products.filter(({ cost }) => !cost || cost <= 0).length;
  const matches = (text: string) => text.toLocaleLowerCase('es').includes(query.trim().toLocaleLowerCase('es'));
  const filteredAlerts = alerts.filter(a => (filter === 'all' || filter === a.reason) && matches(a.title + ' ' + a.detail));
  const filteredGroups = groups.filter(g => matches(g.id + ' ' + g.title));
  if (filter === 'profit') filteredGroups.sort((a, b) => (b.contribution ?? -Infinity) - (a.contribution ?? -Infinity));
  if (filter === 'margin') filteredGroups.sort((a, b) => (a.margin ?? Infinity) - (b.margin ?? Infinity));
  const traffic = readings.filter(r => matches(r.product.productName + ' ' + r.product.meliItemId) &&
    (filter === 'all' || (filter === 'zero' && r.visits > 0 && !r.count && !r.stale) || (filter === 'old' && r.stale)));
  const size = tab === 'alerts' ? filteredAlerts.length : tab === 'items' ? filteredGroups.length : traffic.length;
  return <section className="mc-insights">
    <div className="mc-heading">
      <h3>Tus ventas de cerca</h3>
      <label>Ganancia mínima que esperas <InputNumber aria-label="Ganancia mínima que esperas" min={0} max={99} precision={1}
        value={target} onChange={v => { if (v != null && v >= 0 && v <= 99) setTarget(v); }} suffix="%" /></label>
    </div>
    <div className="my-3"><Choice label="Tus ventas de cerca" value={tab} onChange={id => { setTab(id); setFilter('all'); search(''); show(6); }}
      options={[{ value: 'alerts', label: `Por revisar (${alerts.length})` }, { value: 'items', label: 'Qué deja cada una' }, { value: 'visits', label: 'Visitas y ventas' }]} /></div>
    <div className="mc-actions mc-tools">
      <Input allowClear aria-label="Buscar" placeholder={tab === 'alerts' ? 'Venta o repuesto' : 'Repuesto o publicación'} value={query}
        onChange={e => { search(e.target.value); show(6); }} />
      <Select aria-label="Qué mostrar" value={filter} options={FILTERS[tab].map(([value, label]) => ({ value, label }))}
        onChange={v => { setFilter(v); show(6); }} />
      {tab === 'visits' && <Button onClick={refreshVisits} loading={refreshing}>Actualizar las visitas</Button>}
    </div>
    {tab === 'alerts' && <>
      {withoutCost > 0 && <p>{`${withoutCost} de ${products.length} repuestos no tienen costo de compra, y sin él no se sabe cuánto ganas. `}<Link href="/admin/products?ver=sin-costo" className={LINK}>Escribirlos en una lista</Link></p>}
      {filteredAlerts.slice(0, limit).map(a => <div className="mc-line" key={a.order.meliOrderId}>
        <span>{a.title}<small className={a.reason === 'loss' ? 'mc-negative' : ''}>{a.detail}</small></span>
        <Button disabled={busy} onClick={() => editOrder(a.order)}>{a.action}</Button>
      </div>)}
    </>}
    {tab === 'items' && <>
      <p>La ganancia sale de las ventas con todos sus costos escritos. Las que llevan varios repuestos van juntas.</p>
      {filteredGroups.slice(0, limit).map(g => <div className="mc-result" key={g.id}>
        <div><b>{readableName(g.title)}</b><small>{[g.units != null && plural(g.units, 'unidad', 'unidades'), g.covered < g.paid && `${g.covered} de ${plural(g.paid, 'venta', 'ventas')} con su costo`].filter(Boolean).join(', ')}</small></div>
        <div><small>Vendido</small>{g.grossCount ? money(g.gross) : '—'}</div>
        <div><small>Ganancia</small>{g.contribution == null ? 'Falta el costo' : money(g.contribution)}</div>
        <div><small>De lo vendido</small><b className={g.margin == null ? '' : g.margin < target ? 'mc-negative' : 'mc-positive'}>{percent(g.margin)}</b></div>
        {g.product && <Button disabled={busy} onClick={() => editProduct(g.product!.productId)}>Probar un precio</Button>}
      </div>)}
    </>}
    {tab === 'visits' && <>
      <p>Cuántas ventas hubo por cada 100 visitas, en los 30 días antes de cada consulta.</p>
      {traffic.slice(0, limit).map(({ product, visits, count, rate, stale, end }) => <div className="mc-result" key={product.productId}>
        <div><b>{readableName(product.productName)}</b><small>{stale ? `Visitas del ${dayName(end)}. Actualízalas.` : visits && !count ? 'La ven y no la compran: revisa precio, fotos y descripción.' : `Hasta el ${dayName(end)}`}</small></div>
        <div><small>Visitas</small>{visits}</div><div><small>Ventas</small>{count}</div><div><small>Por cada 100 visitas</small><b>{rate == null ? '—' : rate.toLocaleString('es-CO', { maximumFractionDigits: 1 })}</b></div>
        <Button disabled={busy} onClick={() => editProduct(product.productId)}>Probar un precio</Button>
      </div>)}
    </>}
    {!size && <div className="mc-empty">{tab === 'visits' && !readings.length ? 'Actualiza las visitas para ver cuántas terminan en venta.' :
      tab === 'alerts' && !alerts.length ? 'Nada por revisar en las ventas de estas fechas.' : 'Nada coincide con lo que buscas.'}</div>}
    {size > limit && <Button block onClick={() => show(limit + 10)}>Mostrar más, van {limit} de {size}</Button>}
  </section>;
}
