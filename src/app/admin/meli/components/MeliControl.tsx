'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, InputNumber, Popconfirm, Select, Spin } from 'antd';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { analyze, paidSales } from '@/lib/meli/analytics';
import { readableName } from '@/lib/catalog/partName';
import { plural } from '../../ui/charts';
import { MeliPerformance, percent } from './MeliPerformance';
import MeliInsights from './MeliInsights';
import MeliSimulator from './MeliSimulator';
import type { ListingRow, MeliConfig, MeliOrderRow } from '../types';
import { message } from './notify';

type Queue = {
  failed: { id: number; type: string; lastError: string | null; attempts: number }[];
  pending: number;
  guards: { key: string; remoteId: string | null }[];
};
const endpoint = '/api/admin/meli/control';
const stockLabels: Record<string,string> = {
  historical: 'Venta de antes de conectar la cuenta', review_return: 'Comprobar si volvió el repuesto',
  unmapped: 'Sin repuesto de la tienda', shortage: 'No alcanzaban las unidades',
};

function goTo(id: string) {
  const section = document.getElementById(id);
  section?.focus({ preventScroll: true });
  section?.scrollIntoView({ block: 'center' });
}

export default function MeliControl({ inspect, openCosts, changes, listings, orders, config, refresh, settings, days, setDays, now, report, refreshVisits, refreshing }: {
  inspect:(id:string)=>void;
  openCosts: () => void; changes: () => void; days: number; setDays: (value: number) => void; now: number; report: () => void;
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
    } catch { setFailure('No se pudo revisar lo que está por enviarse.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const products = useMemo(() => listings.filter(p => p.meliExport || p.meliItemId), [listings]);
  const product = products.find(p => p.productId === selected);
  const paid = useMemo(() => paidSales(orders, config), [orders, config]);
  const view = useMemo(() => analyze(paid,days,now), [paid,days,now]);
  const sale = paid.find(s => s.order.meliOrderId === orderId);
  const projected = sale && sale.net != null && !sale.estimatedShipping && !sale.estimatedCommission &&
    purchase != null && purchase > 0 && operating != null ? sale.net - purchase - operating : null;
  const active = products.filter(p => p.localStatus === 'ACTIVE');
  const alerts = active.filter(p => !p.meliExport || !p.stock);
  const behind = listings.filter(p => p.syncState === 'out_of_sync').length;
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
      message.success(payload.action === 'retry' ? 'Lo intentamos otra vez' : 'Cambios guardados');
    } catch (error) { message.error(error instanceof Error && error.message ? error.message : 'No se pudo completar. Intenta otra vez.'); }
    finally { setBusy(false); }
  }
  const selectProduct = (id: string) => {
    setSelected(id);
    setCost(products.find(p => p.productId === id)?.cost ?? null);
  };
  return <div className="meli-control">
    <MeliPerformance view={view} days={days} setDays={setDays} report={report} />
    {config?.fixedCostMode === 'unconfirmed' && <Alert type="warning" showIcon message="Falta decir qué cubre el costo fijo. Hasta entonces no se envían precios." action={<Button onClick={settings}>Ir a Ajustes</Button>}/>}
    <MeliInsights sales={view.current} all={paid} products={products} now={now} target={target} setTarget={updateTarget}
      busy={busy} editOrder={o=>{editOrder(o);goTo('mc-sale');}}
      editProduct={id=>{selectProduct(id);goTo('mc-product');}} refreshVisits={refreshVisits} refreshing={refreshing} />
    <div className="mc-grid">
      <section id="mc-product" tabIndex={-1}>
        <div className="mc-heading"><h3>Prueba un precio</h3><Button onClick={openCosts}>Costos por Excel</Button></div>
        <p>Elige un repuesto, escribe lo que te cuesta y mira cuánto te queda. El costo cuenta para las ventas que vengan.</p>
        <Select showSearch optionFilterProp="label" aria-label="Repuesto" placeholder="Buscar un repuesto" value={selected} disabled={busy}
          onChange={selectProduct} options={products.map(p=>({value:p.productId,label:readableName(p.productName) + (!p.cost?', sin costo':'')}))}/>
        <label>Lo que te cuesta cada unidad<InputNumber prefix="$" value={cost} onChange={setCost} min={1} precision={0}/></label>
        <Button type="primary" loading={busy} disabled={!selected || !cost || cost === product?.cost}
          onClick={()=>act({action:'cost',id:selected,cost})}>Guardar costo</Button>
        {product && config && <MeliSimulator key={product.productId + '-' + product.cost} product={product}
          config={config} cost={cost} target={target} />}
      </section>
      <section id="mc-sale" tabIndex={-1}>
        <h3>Lo que costó una venta</h3>
        <p>Escribe lo que pagaste por la mercancía de esa venta y por prepararla, sin el envío ni la comisión.</p>
        <Select showSearch optionFilterProp="label" aria-label="Venta pagada" placeholder="Buscar una venta" value={orderId} disabled={busy}
          options={paid.map(({order:o})=>({value:o.meliOrderId,label:`${readableName(o.rawPayload?.order_items?.[0]?.item?.title ?? 'Sin detalle')}, venta ${o.meliOrderId}`}))}
          onChange={id=>{const o=orders.find(row=>row.meliOrderId===id);if(o)editOrder(o);}}/>
        {sale && <p className="mc-readings"><span>Vendiste en <b>{sale.gross == null ? '—' : money(sale.gross)}</b></span><span>Comisión <b>{sale.commission == null ? '—' : money(sale.commission)}</b></span><span>Envío <b>{sale.shipping == null ? '—' : money(sale.shipping)}</b></span></p>}
        {sale && (sale.pack || sale.estimatedCommission || sale.estimatedShipping) && <p>Mercado Libre todavía no confirma todo lo que cobró por esta venta.</p>}
        <label>Lo que costó la mercancía<InputNumber prefix="$" min={1} precision={0} value={purchase} onChange={setPurchase}/></label>
        <label>Preparación, como bolsa o caja<InputNumber prefix="$" min={0} precision={0} value={operating} onChange={setOperating}/></label>
        {sale && projected != null && <p aria-live="polite">{projected < 0 ? 'Con estos costos perdiste ' : 'Con estos costos ganaste '}<b>{money(Math.abs(projected))}</b>
          {!!sale.gross && `, el ${percent(Math.abs(projected) * 100 / sale.gross)} de lo vendido`}.</p>}
        <Button type="primary" loading={busy} disabled={!sale || !purchase || operating==null} onClick={()=>act({action:'historical',id:orderId,purchaseCost:purchase,operatingCost:operating})}>Guardar lo que costó</Button>
      </section>
    </div>
    <section><h3>Unidades y cambios</h3>
      {failure && <Alert type="error" message={failure} action={<Button onClick={load}>Reintentar</Button>}/>}
      {!queue && !failure && <Spin/>}
      {queue && <p>{[queue.pending > 0 && `${queue.pending} por enviar`, queue.failed.length > 0 && `${queue.failed.length} sin llegar`, queue.guards.length > 0 && `${queue.guards.length} publicaciones por comprobar`].filter(Boolean).join(', ') || 'Todo lo enviado llegó a Mercado Libre.'}</p>}
      {queue?.failed.map(j=><div className="mc-line" key={j.id}><span>{j.lastError ?? 'No llegó a Mercado Libre'}<small>{j.attempts === 1 ? '1 intento' : `${j.attempts} intentos`}</small></span><Button disabled={busy} onClick={()=>act({action:'retry',id:j.id})}>Reintentar</Button></div>)}
      {queue?.guards.map(g=><p key={g.key}>Comprueba en Corregir una publicación que quedó a medias{g.remoteId && `: ${g.remoteId}`}.</p>)}
      {behind > 0 && <div className="mc-line"><span>{plural(behind, 'publicación', 'publicaciones')} con cambios por enviar</span><Button onClick={changes}>{behind === 1 ? 'Verla' : 'Verlas'}</Button></div>}
      {alerts.map(p=><div className="mc-line" key={p.productId}><span>{readableName(p.productName)}</span><b>{!p.stock?'Agotado en tu tienda':'Publicado, pero sin marcar para venderse allá'}</b></div>)}
      {reviews.map(o=><div className="mc-line" key={o.meliOrderId}>
        <span>Venta {o.meliOrderId}<small>{stockLabels[o.stockState!]}</small></span>
        {o.stockState !== 'review_return' && <div className="mc-actions">
          {o.stockState !== 'historical' && <Popconfirm title="¿Ya corregiste el repuesto y sus unidades?"
            description="Se descuentan las unidades que faltan de esta venta, si las hay." okText="Descontar" cancelText="Cancelar"
            onConfirm={()=>act({action:'recheck',id:o.meliOrderId})}><Button disabled={busy}>Descontar las unidades</Button></Popconfirm>}
          <Popconfirm title="¿Ya descontaste a mano las unidades de esta venta?" description="El aviso se cierra sin descontar nada."
            okText="Cerrar el aviso" cancelText="Cancelar" onConfirm={()=>act({action:'counted',id:o.meliOrderId})}>
            <Button disabled={busy}>Ya las desconté</Button></Popconfirm>
        </div>}
        {o.stockState === 'review_return' && <Button disabled={busy} onClick={()=>inspect(o.meliOrderId)}>Revisar la devolución</Button>}
      </div>)}
    </section>
  </div>;
}
