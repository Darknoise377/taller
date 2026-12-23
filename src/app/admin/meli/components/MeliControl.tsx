'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, InputNumber, Popconfirm, Select, Spin, message } from 'antd';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { analyze, paidSales } from '@/lib/meli/analytics';
import { MeliPerformance, percent } from './MeliPerformance';
import MeliInsights from './MeliInsights';
import MeliSimulator from './MeliSimulator';
import type { ListingRow, MeliConfig, MeliOrderRow } from '../types';

type Queue = {
  failed: { id: number; type: string; lastError: string | null; attempts: number }[];
  pending: number;
  guards: { key: string; remoteId: string | null }[];
};
const endpoint = '/api/admin/meli/control';
const stockLabels: Record<string,string> = {
  historical: 'Revisar importación anterior', review_return: 'Comprobar devolución física',
  unmapped: 'Falta vínculo', shortage: 'Stock insuficiente',
};

function goTo(id: string) {
  const section = document.getElementById(id);
  section?.focus({ preventScroll: true });
  section?.scrollIntoView({ block: 'center' });
}

export default function MeliControl({ inspect, openCosts, listings, orders, config, refresh, settings, days, setDays, now, report, refreshVisits, refreshing }: {
  inspect:(id:string)=>void;
  openCosts: () => void; days: number; setDays: (value: number) => void; now: number; report: () => void;
  refreshVisits: () => void; refreshing: boolean;
  listings: ListingRow[]; orders: MeliOrderRow[]; config: MeliConfig | null;
  refresh: () => Promise<void>; settings: () => void;
}) {
  const [queue, setQueue] = useState<Queue>();
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [cost, setCost] = useState<number | null>(null);
  const [orderId, setOrderId] = useState<string>();
  const [purchase, setPurchase] = useState<number | null>(null);
  const [operating, setOperating] = useState<number | null>(null);
  const [target, setTarget] = useState(() => {
    try {
      const stored = sessionStorage.getItem('meli.marginGoal');
      const number = stored == null ? 10 : Number(stored);
      return Number.isFinite(number) && number >= 0 && number <= 99 ? number : 10;
    } catch { return 10; }
  });
  const updateTarget = (number: number) => {
    setTarget(number);
    try { sessionStorage.setItem('meli.marginGoal', String(number)); } catch { /* Private browsing */ }
  };
  const [failure, setFailure] = useState('');
  const load = useCallback(async () => {
    try {
      const res = await fetch(endpoint, { cache: 'no-store' });
      if (!res.ok) throw new Error();
      setQueue(await res.json());
      setFailure('');
    } catch { setFailure('No se pudo consultar la cola del servidor.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const products = useMemo(() => listings.filter(p => p.meliExport || p.meliItemId), [listings]);
  const missing = products.filter(p => !p.cost || p.cost <= 0);
  const product = products.find(p => p.productId === selected);
  const paid = useMemo(() => paidSales(orders, config), [orders, config]);
  const view = useMemo(() => analyze(paid,days,now), [paid,days,now]);
  const sale = paid.find(s => s.order.meliOrderId === orderId);
  const projected = sale && sale.net != null && !sale.estimatedShipping && !sale.estimatedCommission &&
    purchase != null && purchase > 0 && operating != null ? sale.net - purchase - operating : null;
  const alerts = products.filter(p => p.localStatus === 'ACTIVE' && (!p.meliExport || !p.stock || p.syncState === 'out_of_sync'));
  const reviews = orders.filter(o => o.stockState && stockLabels[o.stockState]);
  const editOrder = (o: MeliOrderRow) => {
    setOrderId(o.meliOrderId);
    setPurchase(o.purchaseCost ?? null);
    setOperating(o.operatingCost ?? null);
  };

  async function act(payload: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      await Promise.all([load(), refresh()]);
      message.success(payload.action === 'retry' ? 'Reintento solicitado' : 'Cambios guardados');
    } catch (error) { message.error(error instanceof Error ? error.message : 'Error de conexión'); }
    finally { setBusy(false); }
  }
  const selectProduct = (id: string) => {
    setSelected(id);
    setCost(products.find(p => p.productId === id)?.cost ?? null);
  };
  return <div className="meli-control">
    <MeliPerformance view={view} days={days} setDays={setDays} report={report} />
    {config?.fixedCostMode === 'unconfirmed' && <Alert type="warning" showIcon message="Clasifica el costo fijo para cotizar y publicar precios" action={<Button onClick={settings}>Ir a ajustes</Button>}/>}
    <MeliInsights sales={view.current} all={paid} products={products} now={now} target={target} setTarget={updateTarget}
      busy={busy} editOrder={o=>{editOrder(o);goTo('mc-sale');}}
      editProduct={id=>{selectProduct(id);goTo('mc-product');}} refreshVisits={refreshVisits} refreshing={refreshing} />
    <div className="mc-grid">
      <section id="mc-product" tabIndex={-1}>
        <div className="mc-heading"><h3>Compra y simulación de precio</h3><Button onClick={openCosts}>Costos por Excel</Button></div>
        <p>{missing.length} de {products.length} referencias del canal requieren costo. El cambio solo aplica a ventas futuras.</p>
        <Select showSearch optionFilterProp="label" aria-label="Repuesto" placeholder="Buscar un repuesto" value={selected} disabled={busy}
          onChange={selectProduct} options={products.map(p=>({value:p.productId,label:p.productName + (!p.cost?' · Sin costo':'')}))}/>
        <label>Costo unitario en COP<InputNumber value={cost} onChange={setCost} min={1} precision={0}/></label>
        <Button type="primary" loading={busy} disabled={!selected || !cost || cost === product?.cost}
          onClick={()=>act({action:'cost',id:selected,cost})}>Guardar costo</Button>
        {product && config && <MeliSimulator key={product.productId + '-' + product.cost} product={product}
          config={config} cost={cost} target={target} />}
      </section>
      <section id="mc-sale" tabIndex={-1}>
        <h3>Conciliar una venta</h3>
        <p>Registra el costo total de la mercancía y la preparación de esta orden. Excluye el flete y la comisión de MeLi.</p>
        <Select showSearch optionFilterProp="label" aria-label="Orden pagada" placeholder="Seleccionar una venta" value={orderId} disabled={busy}
          options={paid.map(({order:o})=>({value:o.meliOrderId,label:'#'+o.meliOrderId+' · '+(o.rawPayload?.order_items?.[0]?.item?.title ?? '')}))}
          onChange={id=>{const o=orders.find(row=>row.meliOrderId===id);if(o)editOrder(o);}}/>
        {sale && <p>Venta {sale.gross == null ? '—' : money(sale.gross)} · Comisión {sale.commission == null ? '—' : money(sale.commission)} · Flete {sale.shipping == null ? '—' : money(sale.shipping)}
          {(sale.pack || sale.estimatedCommission || sale.estimatedShipping) && <b> · Cargos pendientes de confirmar en MeLi</b>}</p>}
        <label>Compra total en COP<InputNumber min={1} precision={0} value={purchase} onChange={setPurchase}/></label>
        <label>Preparación en COP<InputNumber min={0} precision={0} value={operating} onChange={setOperating}/></label>
        {sale && <p aria-live="polite">Contribución con estos costos <b>{projected == null ? 'Pendiente' : money(projected)}</b>
          {projected != null && !!sale.gross && ' · Margen ' + percent(projected * 100 / sale.gross)}</p>}
        <Button type="primary" loading={busy} disabled={!sale || !purchase || operating==null} onClick={()=>act({action:'historical',id:orderId,purchaseCost:purchase,operatingCost:operating})}>Guardar en la orden</Button>
      </section>
    </div>
    <section><h3>Inventario y sincronización · {alerts.length + reviews.length} por revisar</h3>
      {failure && <Alert type="error" message={failure} action={<Button onClick={load}>Reintentar</Button>}/>}
      {!queue && !failure && <Spin/>}
      {queue && <p>{queue.pending} tareas en espera o ejecución · {queue.failed.length} con fallo reciente · {queue.guards.length} publicaciones por verificar</p>}
      {queue?.failed.map(j=><div className="mc-line" key={j.id}><span>{j.type} · {j.lastError}</span><Button disabled={busy} onClick={()=>act({action:'retry',id:j.id})}>Reintentar</Button></div>)}
      {queue?.guards.map(g=><p key={g.key}>Verifica el vínculo de {g.key} · {g.remoteId ?? 'Respuesta pendiente de MeLi'}</p>)}
      {alerts.map(p=><div className="mc-line" key={p.productId}><span>{p.productName}</span><b>{!p.stock?'Sin stock local':!p.meliExport?'Exportación desactivada':'Datos desactualizados'}</b></div>)}
      {reviews.map(o=><div className="mc-line" key={o.meliOrderId}>
        <span>#{o.meliOrderId} · {stockLabels[o.stockState!]}</span>
        {o.stockState !== 'review_return' && <div className="mc-actions">
          {o.stockState !== 'historical' && <Popconfirm title="¿Ya corregiste los vínculos y existencias?"
            description="Se consultará la orden y se descontarán las unidades pendientes si hay stock." okText="Procesar" cancelText="Cancelar"
            onConfirm={()=>act({action:'recheck',id:o.meliOrderId})}><Button disabled={busy}>Reprocesar</Button></Popconfirm>}
          <Popconfirm title="¿El inventario físico ya refleja esta venta?" description="Se cerrará el aviso sin descontar existencias."
            okText="Confirmar" cancelText="Cancelar" onConfirm={()=>act({action:'counted',id:o.meliOrderId})}>
            <Button disabled={busy}>Ya contabilizada</Button></Popconfirm>
        </div>}
        {o.stockState === 'review_return' && <Button disabled={busy} onClick={()=>inspect(o.meliOrderId)}>Revisar devolución</Button>}
      </div>)}
    </section>
  </div>;
}
