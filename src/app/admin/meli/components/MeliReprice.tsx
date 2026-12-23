'use client';

import { useState } from 'react';
import { Alert, Button, InputNumber, Popconfirm, Select, Tag, message } from 'antd';
import { LockOutlined } from '@ant-design/icons';
import type { Offer } from '@/lib/meli/planning';
import type { PriceProposal } from '@/lib/meli/priceReview';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { percent } from './MeliPerformance';
import { channel, dateLabel } from './channelTools';

type Review = {id:string; status:string; itemId:string; proposal:PriceProposal; updatedAt:string};
export type ReviewData = {reviews:Review[]; offers:Offer[]; guards?:Pick<Review,'id'|'status'>[]};
type Quote = {id?:string;expiresAt?:number;proposal:PriceProposal;blocked?:string};
const statuses:Record<string,string> = {
  applied:'Aplicado',checking:'Por verificar',rejected:'Rechazado',unchanged:'Sin cambio',
  released:'Protección retirada',external:'Precio externo',
};
const request = <T,>(payload:Record<string,unknown>) => channel<T>(payload,undefined,'/api/admin/meli/plan');

export default function MeliReprice({canQuote,data,selected,select,refresh}:{canQuote:boolean;data:ReviewData;selected?:string;
  select:(itemId:string)=>void;refresh:()=>void}) {
  const [target,setTarget] = useState(10);
  const [limit,setLimit] = useState(15);
  const [busy,work] = useState('');
  const [quote,setQuote] = useState<Quote>();
  const [error,fail] = useState('');
  const row = data.offers.find(o=>o.itemId===selected);
  const guard = row?.guard;
  const guarded = data.offers.filter(o=>o.guard);
  const previous = (data.guards ?? data.reviews).find(r=>r.id===guard);
  const change = (id:string)=>{setQuote(undefined);fail('');select(id);};
  async function act(action:'propose'|'apply'|'verify'|'release') {
    if (busy || !row || (!canQuote && (action==='apply' || action==='propose'))) return;
    work(action);fail('');
    try {
      if (action==='propose') {
        setQuote(undefined);
        setQuote(await request<Quote>({action,itemId:row.itemId,target,maxChange:limit}));
      } else {
        const result = await request<{status:string}>({action,itemId:row.itemId,id:action==='apply'?quote?.id:guard,confirm:true});
        setQuote(undefined);
        message.success(statuses[result.status] ?? 'Actualizado');
        refresh();
      }
    } catch(e) {
      const detail = (e as Error).message;
      setQuote(undefined);
      if (action==='apply') {message.error(detail,8);refresh();}
      else fail(detail);
    } finally {work('');}
  }
  const q = quote?.proposal;
  return <>
    <section className="mp-price">
      <div className="mc-heading"><h3>Ajuste de precio protegido</h3><Tag icon={<LockOutlined/>}>{guarded.length} con protección</Tag></div>
      <p>Calcula un precio que cubra la compra, el ingreso base y el margen mínimo. Cada cambio requiere aprobación individual y se vuelve a cotizar antes del envío.</p>
      <div className="mp-price-fields">
        <label>Publicación<Select aria-label="Publicación a cotizar" showSearch optionFilterProp="label" disabled={!!busy}
          placeholder="Buscar repuesto o combo" value={selected} onChange={change} options={data.offers.map(o=>({
            value:o.itemId,label:o.name+' · '+o.itemId+(o.guard?' · Protegido':'')}))}/></label>
        <label>Margen mínimo<InputNumber aria-label="Margen mínimo" disabled={!!busy} min={0} max={60} precision={1} suffix="%" value={target}
          onChange={v=>{setQuote(undefined);setTarget(v??0);}}/></label>
        <label>Variación máxima<InputNumber aria-label="Variación máxima" disabled={!!busy} min={1} max={30} precision={1} suffix="%" value={limit}
          onChange={v=>{setQuote(undefined);setLimit(v??1);}}/></label>
        <Button type="primary" disabled={!canQuote || !!busy || !row?.cost || row.stock<=0 || previous?.status==='checking'} loading={busy==='propose'} onClick={()=>act('propose')}>Cotizar precio</Button>
      </div>
      {row && <p>Precio registrado {money(row.price)} · Costo {row.cost?money(row.cost):'pendiente'} · {row.stock} unidades disponibles</p>}
      {row && (!row.cost || !row.stock) && <Alert type="warning" message="Revisa el stock y el costo de compra de todos los componentes antes de cotizar."/>}
      {guard && <div className="mg-callout">
        <b>La sincronización habitual conserva el precio protegido.</b>
        <div className="mc-actions">
          {previous?.status!=='applied' && <Button disabled={!!busy} onClick={()=>act('verify')}>Verificar precio</Button>}
          {previous?.status!=='checking' && <Popconfirm title="¿Retirar la protección?" description="El siguiente envío comercial podrá modificar este precio. El valor actual se conserva hasta entonces."
            onConfirm={()=>act('release')} okText="Retirar protección" cancelText="Cancelar">
            <Button disabled={!!busy}>Retirar protección</Button>
          </Popconfirm>}
        </div>
      </div>}
      {error && <Alert type="error" message={error} showIcon/>}
      {canQuote && q && quote && q.itemId===selected && <div className="mp-review" aria-live="polite">
        <div className="mg-facts">
          <div><small>Precio en MeLi</small><b>{money(q.current)}</b><small>Contribución estimada {money(q.currentContribution)}</small></div>
          <div><small>Precio sugerido</small><b>{money(q.price)}</b><small>Variación {percent(q.change)}</small></div>
          <div><small>Contribución estimada</small><b>{money(q.contribution)}</b><small>Por unidad</small></div>
          <div><small>Margen previsto</small><b>{percent(q.margin)}</b><small>Mínimo {percent(q.target)}</small></div>
        </div>
        <p>Comisión {money(q.fee)} · Flete {q.source} {money(q.shipping)} · Preparación {money(q.operating)} · Compra {money(q.cost)}</p>
        {q.source==='estimado' && <Alert type="warning" showIcon message="El flete usa la previsión de Ajustes. El margen real depende del cargo de envío."/>}
        {quote.blocked ? <Alert type="info" message={quote.blocked}/> : quote.id && <div className="mc-heading">
          <small>Válido hasta {dateLabel(new Date(quote.expiresAt!).toISOString())} · Bogotá</small>
          <Popconfirm title={'¿Cambiar '+q.itemId+' de '+money(q.current)+' a '+money(q.price)+'?'}
            description="Se actualizará el precio en Mercado Libre y se bloquearán los cambios de precio desde la sincronización habitual."
            okText="Aplicar y proteger" cancelText="Cancelar" onConfirm={()=>act('apply')}>
            <Button disabled={!!busy} loading={busy==='apply'} type="primary">Aplicar y proteger precio</Button>
          </Popconfirm>
        </div>}
      </div>}
    </section>
    {!!guarded.length && <section><h3>Precios protegidos o por verificar</h3>
      {guarded.map(o=><div className="mc-line" key={o.itemId}><span>{o.name}<small>{o.itemId} · {money(o.price)}</small></span>
        <Button disabled={!!busy} onClick={()=>{change(o.itemId);document.querySelector('.mp-price')?.scrollIntoView({block:'center'});}}>Revisar</Button></div>)}
    </section>}
    <section><h3>Últimos ajustes</h3>
      {!data.reviews.length && <p>Aquí aparecerán los cambios solicitados y su resultado.</p>}
      {data.reviews.map(r=><div className="mc-line" key={r.id}><span>{r.proposal.name} · {r.itemId}
        <small>{dateLabel(r.updatedAt)} · {money(r.proposal.current)} → {money(r.proposal.price)}</small></span>
        <Tag color={r.status==='checking'?'orange':r.status==='applied'?'green':undefined}>{statuses[r.status]??r.status}</Tag></div>)}
    </section>
  </>;
}
