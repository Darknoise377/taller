'use client';

import { useMemo, useState } from 'react';
import { Button, Input, InputNumber, Select } from 'antd';
import { byPublication, visitsByListing, type Sale } from '@/lib/meli/analytics';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { percent } from './MeliPerformance';
import type { ListingRow, MeliOrderRow } from '../types';

type Props = {
  sales: Sale[]; all: Sale[]; products: ListingRow[]; now: number; target: number;
  setTarget: (n: number) => void; editOrder: (o: MeliOrderRow) => void; editProduct: (id: string) => void;
  refreshVisits: () => void; refreshing: boolean; busy: boolean;
};

export default function MeliInsights({ sales, all, products, now, target, setTarget, editOrder, editProduct, refreshVisits, refreshing, busy }: Props) {
  const [tab, setTab] = useState('alerts');
  const [query, search] = useState('');
  const [filter, setFilter] = useState('all');
  const [limit, show] = useState(6);
  const groups = useMemo(() => byPublication(sales,products), [sales,products]);
  const readings = useMemo(() => visitsByListing(products,all,now), [products,all,now]);
  const alerts = useMemo(() => {
    const rows: { key: string; title: string; detail: string; reason: string; order?: MeliOrderRow; id?: string }[] = [];
    for (const s of sales) {
      const title = '#' + s.order.meliOrderId + ' · ' + (s.order.rawPayload?.order_items?.[0]?.item?.title ?? 'Venta');
      const base = { title, key: 'o' + s.order.meliOrderId, order: s.order };
      if (s.contribution == null) {
        const reasons = [s.order.purchaseCost == null && 'compra',s.order.operatingCost == null && 'preparación',
          s.estimatedCommission && 'comisión', (s.pack || s.estimatedShipping) && 'flete'].filter(Boolean);
        rows.push({ ...base, reason: 'pending', detail: 'Por confirmar · ' + (reasons.join(', ') || 'valor vendido') });
      } else if (s.contribution < 0 || (s.gross && s.contribution * 100 < target * s.gross)) {
        rows.push({ ...base, reason: s.contribution < 0 ? 'loss' : 'low',
          detail: (s.contribution < 0 ? 'Pérdida' : 'Margen bajo') + ' · ' + money(s.contribution) + ' · ' +
            percent(s.gross ? s.contribution * 100 / s.gross : null) });
      }
    }
    for (const p of products) {
      if (!(p.cost && p.cost > 0)) rows.push({ key:'p'+p.productId, id:p.productId, title:p.productName,
        detail:'Falta costo unitario para futuras ventas', reason:'cost' });
    }
    const rank = ['loss','low','pending','cost'];
    return rows.sort((a,b) => rank.indexOf(a.reason)-rank.indexOf(b.reason));
  }, [sales,products,target]);
  const matches = (text: string) => text.toLocaleLowerCase('es').includes(query.trim().toLocaleLowerCase('es'));
  const filteredAlerts = alerts.filter(a => (filter === 'all' || filter === a.reason) && matches(a.title));
  const filteredGroups = groups.filter(g => matches(g.id + ' ' + g.title));
  if (filter === 'profit') filteredGroups.sort((a,b) => (b.contribution ?? -Infinity) - (a.contribution ?? -Infinity));
  if (filter === 'margin') filteredGroups.sort((a,b) => (a.margin ?? Infinity) - (b.margin ?? Infinity));
  const traffic = readings.filter(r => matches(r.product.productName + ' ' + r.product.meliItemId) &&
    (filter === 'all' || (filter === 'zero' && r.visits > 0 && !r.count && !r.stale) || (filter === 'old' && r.stale)));
  const size = tab === 'alerts' ? filteredAlerts.length : tab === 'items' ? filteredGroups.length : traffic.length;
  const options = tab === 'alerts' ? [['all','Todas'],['loss','Pérdidas'],['low','Margen bajo'],['pending','Por confirmar'],['cost','Sin costo actual']]
    : tab === 'items' ? [['all','Mayor venta'],['profit','Mayor contribución'],['margin','Menor margen']]
    : [['all','Todas las lecturas'],['zero','Visitas sin ventas'],['old','Lecturas antiguas']];
  return <section className="mc-insights">
    <div className="mc-heading">
      <h3>Análisis comercial</h3>
      <label>Margen objetivo <InputNumber aria-label="Margen objetivo" min={0} max={99} precision={1}
        value={target} onChange={v => { if (v != null && v >= 0 && v <= 99) setTarget(v); }} suffix="%" /></label>
    </div>
    <div className="mc-switch" role="group" aria-label="Análisis comercial">
      {Object.entries({alerts:'Alertas ('+alerts.length+')',items:'Rentabilidad',visits:'Conversión'}).map(([id,name]) =>
        <button key={id} type="button" aria-pressed={tab===id} onClick={()=>{setTab(id);setFilter('all');search('');show(6);}}>{name}</button>)}
    </div>
    <div className="mc-actions mc-tools">
      <Input allowClear aria-label="Buscar en análisis" placeholder={tab==='alerts'?'Buscar orden o repuesto':'Buscar publicación'} value={query}
        onChange={e=>{search(e.target.value);show(6);}} />
      <Select aria-label="Filtrar análisis" value={filter} options={options.map(([value,label])=>({value,label}))}
        onChange={v=>{setFilter(v);show(6);}} />
      {tab==='visits' && <Button onClick={refreshVisits} loading={refreshing}>Actualizar visitas</Button>}
    </div>
    {tab==='alerts' && <>
      <p>Órdenes del período y costos actuales del catálogo. El objetivo se conserva en esta pestaña y solo afecta las alertas y la simulación.</p>
      {filteredAlerts.slice(0,limit).map(a => <div className="mc-line" key={a.key}>
        <span>{a.title}<small className={a.reason==='loss'?'mc-negative':''}>{a.detail}</small></span>
        <Button disabled={busy} onClick={()=>a.order ? editOrder(a.order) : editProduct(a.id!)}>
          {a.order ? 'Revisar venta' : 'Registrar costo'}</Button>
      </div>)}
    </>}
    {tab==='items' && <>
      <p>Margen ponderado por el valor vendido con costos completos. Las órdenes mixtas se agrupan para evitar duplicar ingresos.</p>
      {filteredGroups.slice(0,limit).map(g => <div className="mc-result" key={g.id}>
        <div><b>{g.title}</b><small>{g.id === 'mixed' ? 'Grupo' : g.id} · {g.units ?? '—'} uds. · {g.covered}/{g.paid} confirmadas</small></div>
        <div><small>Ventas</small>{g.grossCount ? money(g.gross) : '—'}</div>
        <div><small>Contribución</small>{g.contribution == null ? 'Pendiente' : money(g.contribution)}</div>
        <div><small>Margen</small><b className={g.margin == null ? '' : g.margin < target ? 'mc-negative':'mc-positive'}>{percent(g.margin)}</b></div>
        {g.product && <Button disabled={busy} onClick={()=>editProduct(g.product!.productId)}>Simular</Button>}
      </div>)}
    </>}
    {tab==='visits' && <>
      <p>Órdenes pagadas importadas por cada 100 visitas. Cada lectura cubre los 30 días previos a su fecha de corte UTC, independientemente del período de ventas. Una orden cuenta una vez por publicación.</p>
      {traffic.slice(0,limit).map(({product,visits,count,rate,stale,end}) => <div className="mc-result" key={product.productId}>
        <div><b>{product.productName}</b><small>Corte {new Date(end).toISOString().slice(0,10)} · {stale?'Actualizar lectura':visits && !count?'Revisar oferta':'Últimos 30 días'}</small></div>
        <div><small>Visitas</small>{visits}</div><div><small>Órdenes</small>{count}</div><div><small>Conversión</small><b>{percent(rate)}</b></div>
        <Button disabled={busy} onClick={()=>editProduct(product.productId)}>Simular</Button>
      </div>)}
    </>}
    {!size && <div className="mc-empty">{tab==='visits' && !readings.length ? 'Actualiza las visitas para medir la conversión.' :
      tab==='alerts' && !alerts.length ? 'Sin alertas para el período y catálogo actuales.' : 'Sin resultados para esta selección.'}</div>}
    {size>limit && <Button block onClick={()=>show(limit+10)}>Mostrar más · {limit} de {size}</Button>}
  </section>;
}
