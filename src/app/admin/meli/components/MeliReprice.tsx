'use client';

import { useState } from 'react';
import { Alert, Button, InputNumber, Popconfirm, Select, Tag } from 'antd';
import { LockOutlined } from '@ant-design/icons';
import type { Offer } from '@/lib/meli/planning';
import type { PriceProposal } from '@/lib/meli/priceReview';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { readableName } from '@/lib/catalog/partName';
import { percent } from './MeliPerformance';
import { channel, dateLabel } from './channelTools';
import { message } from './notify';

type Review = {id:string; status:string; itemId:string; proposal:PriceProposal; updatedAt:string};
export type ReviewData = {reviews:Review[]; offers:Offer[]; guards?:Pick<Review,'id'|'status'>[]};
type Quote = {id?:string;expiresAt?:number;proposal:PriceProposal;blocked?:string};
const statuses:Record<string,string> = {
  applied:'Cambiado',checking:'Por comprobar',rejected:'Mercado Libre no lo aceptó',unchanged:'Quedó igual',
  released:'Dejó de ser fijo',external:'Lo cambiaron en Mercado Libre',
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
        message.success((action==='apply' && result.status==='applied'?'El precio cambió en Mercado Libre':statuses[result.status] ?? 'Listo')+'.');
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
      <div className="mc-heading"><h3>Cambiar un precio</h3>{guarded.length>0 && <Tag icon={<LockOutlined/>}>{guarded.length} con precio fijo</Tag>}</div>
      <p>Calcula el precio que te deja lo mismo que vender en la tienda y la ganancia que pidas, después de la comisión y el envío. Lo ves antes de aplicarlo.</p>
      <div className="mp-price-fields">
        <label>Publicación<Select aria-label="Publicación" showSearch optionFilterProp="label" disabled={!!busy}
          placeholder="Buscar repuesto o combo" value={selected} onChange={change} options={data.offers.map(o=>({
            value:o.itemId,label:readableName(o.name)+', '+o.itemId+(o.guard?', precio fijo':'')}))}/></label>
        <label>Ganancia mínima<InputNumber aria-label="Ganancia mínima sobre el precio" disabled={!!busy} min={0} max={60} precision={1} suffix="%" value={target}
          onChange={v=>{setQuote(undefined);setTarget(v??0);}}/></label>
        <label>Cambiar como máximo<InputNumber aria-label="Cuánto puede cambiar como máximo" disabled={!!busy} min={1} max={30} precision={1} suffix="%" value={limit}
          onChange={v=>{setQuote(undefined);setLimit(v??1);}}/></label>
        <Button type="primary" disabled={!canQuote || !!busy || !row?.cost || row.stock<=0 || previous?.status==='checking'} loading={busy==='propose'} onClick={()=>act('propose')}>Calcular el precio</Button>
      </div>
      {row && !!row.cost && row.stock>0 && <p>Hoy vale {money(row.price)}, te cuesta {money(row.cost)} y te {row.stock===1?'queda 1 unidad':'quedan '+row.stock+' unidades'}.</p>}
      {row && (!row.cost || !row.stock) && <Alert type="warning" message={!row.cost?'Falta el costo de compra'+(row.combo?' de algo que trae el combo':'')+'. Escríbelo en Costos por Excel o en la ficha del repuesto.':'Está agotado. El precio se cambia cuando tenga unidades.'}/>}
      {guard && <div className="mg-callout">
        <b>Este precio es fijo. No cambia cuando envías los demás datos.</b>
        <div className="mc-actions">
          {previous?.status!=='applied' && <Button disabled={!!busy} onClick={()=>act('verify')}>Comprobar el precio</Button>}
          {previous?.status!=='checking' && <Popconfirm title="¿Dejar de fijar este precio?" description="Queda como está hasta que envíes los cambios de la publicación."
            onConfirm={()=>act('release')} okText="Dejar de fijarlo" cancelText="Cancelar">
            <Button disabled={!!busy}>Dejar de fijarlo</Button>
          </Popconfirm>}
        </div>
      </div>}
      {error && <Alert type="error" message={error} showIcon/>}
      {canQuote && q && quote && q.itemId===selected && <div className="mp-review" aria-live="polite">
        <div className="mg-facts">
          <div><small>Precio de hoy</small><b>{money(q.current)}</b><small>{q.currentContribution<0?'Pierdes '+money(-q.currentContribution):'Te deja '+money(q.currentContribution)}</small></div>
          <div><small>Precio que conviene</small><b>{money(q.price)}</b><small>{q.change>0?'Sube '+percent(q.change):q.change<0?'Baja '+percent(-q.change):'Es el mismo'}</small></div>
          <div><small>Ganancia por unidad</small><b>{money(q.contribution)}</b><small>Con el precio nuevo</small></div>
          <div><small>Ganancia sobre el precio</small><b>{percent(q.margin)}</b><small>Pediste {percent(q.target)}</small></div>
        </div>
        <p>De ese precio salen {money(q.fee)} de comisión, {money(q.shipping)} de envío, {money(q.operating)} de preparación y {money(q.cost)} de la compra.</p>
        {q.source==='estimado' && <Alert type="warning" showIcon message="El envío es el que escribiste en Ajustes. Si Mercado Libre cobra otro valor, la ganancia cambia."/>}
        {quote.blocked ? <Alert type="info" message={quote.blocked}/> : quote.id && <div className="mc-heading">
          <small>Este cálculo vale hasta {dateLabel(quote.expiresAt)}</small>
          <Popconfirm title={'¿Cambiar el precio de '+money(q.current)+' a '+money(q.price)+'?'}
            description="Cambia en Mercado Libre y queda fijo: no se mueve cuando envías los demás datos."
            okText="Cambiar el precio" cancelText="Cancelar" onConfirm={()=>act('apply')}>
            <Button disabled={!!busy} loading={busy==='apply'} type="primary">Cambiar el precio</Button>
          </Popconfirm>
        </div>}
      </div>}
    </section>
    {!!guarded.length && <section><h3>Precios fijos</h3>
      {guarded.map(o=><div className="mc-line" key={o.itemId}><span>{readableName(o.name)}<small>{money(o.price)}</small></span>
        <Button disabled={!!busy} onClick={()=>{change(o.itemId);document.querySelector('.mp-price')?.scrollIntoView({block:'center'});}}>Revisar</Button></div>)}
    </section>}
    <section><h3>Últimos cambios de precio</h3>
      {!data.reviews.length && <p>Todavía no has cambiado ningún precio desde aquí.</p>}
      {data.reviews.map(r=><div className="mc-line" key={r.id}><span>{readableName(r.proposal.name)}
        <small>De {money(r.proposal.current)} a {money(r.proposal.price)}, {dateLabel(r.updatedAt)}</small></span>
        <Tag color={r.status==='checking'?'orange':r.status==='applied'?'green':undefined}>{statuses[r.status]??r.status}</Tag></div>)}
    </section>
  </>;
}
