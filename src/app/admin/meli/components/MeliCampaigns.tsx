'use client';

import { useState } from 'react';
import { Button, Select, Tag } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import type { Campaign, Promotion } from '@/lib/meli/client';
import { campaignFigures } from '@/lib/meli/editorial';
import { formatCurrency } from '@/utils/formatCurrency';
import { percent } from './MeliPerformance';
import { dateLabel, Pager, useChannel } from './channelTools';

type Ads = {
  advertisers:{advertiser_id:number; advertiser_name?:string}[]; advertiser:number;
  results:Campaign[]; total?:number; from:string; to:string;
};
type Offers = { results:Promotion[]; paging?:{total?:number} };
const names:Record<string,string> = { active:'Activa',started:'En curso',pending:'Pendiente',paused:'Pausada',
  finished:'Finalizada', candidate:'Disponible', programmed:'Programada', inactive:'Inactiva',ready:'Lista' };
const label = (status:string)=>names[status?.toLowerCase()] ?? status;

function AdsPanel() {
  const [days,setDays] = useState(30);
  const [advertiser,setAdvertiser] = useState<number>();
  const [offset,page] = useState(0);
  const {data,refresh,status,loading} = useChannel<Ads>({action:'ads',advertiser,days,offset});
  return <section>
    <div className="mc-heading"><h2>Product Ads</h2>
      <div className="mc-actions">
        <Select aria-label="Días de publicidad" options={[7,30].map(value=>({value,label:value+' días'}))}
          value={days} onChange={value=>{setDays(value);page(0);}}/>
        <Button loading={loading} icon={<ReloadOutlined/>} onClick={refresh}>Actualizar</Button>
      </div>
    </div>
    <p>Solo consulta. Los ingresos atribuidos a la publicidad no se suman de nuevo a las ventas del canal.</p>
    {status}
    {data && <>
      <div className="mc-actions">
        <Select aria-label="Anunciante" value={data.advertiser} options={data.advertisers.map(a=>({
          value:a.advertiser_id,label:a.advertiser_name || 'Anunciante '+a.advertiser_id}))}
          onChange={value=>{setAdvertiser(value);page(0);}}/>
        <small>{data.from} – {data.to} · Colombia</small>
      </div>
      {!data.results.length && <div className="mc-empty">No se recibieron campañas para este anunciante.</div>}
      {data.results.map(c=>{
        const m = campaignFigures(c);
        const money = (n?:number|null)=>n==null?'—':c.currency_id && c.currency_id!=='COP'? n.toLocaleString('es-CO')+' '+c.currency_id : formatCurrency(n);
        return <article key={c.id} className="mg-question">
          <div className="mc-heading"><h3>{c.name}</h3><Tag>{label(c.status)}</Tag></div>
          <div className="mg-facts">
            <div><small>Inversión</small><b>{money(c.metrics?.cost)}</b></div>
            <div><small>Venta atribuida</small><b>{money(c.metrics?.total_amount)}</b></div>
            <div><small>Retorno · ROAS</small><b>{m.roas==null?'—':m.roas.toLocaleString('es-CO',{maximumFractionDigits:2})+' ×'}</b></div>
            <div><small>Costo sobre ventas</small><b>{percent(m.acos)}</b></div>
          </div>
          <p>{c.metrics?.prints ?? '—'} impresiones · {c.metrics?.clicks ?? '—'} clics · CTR {percent(m.ctr)} · Costo por clic {money(m.cpc)} · Presupuesto diario {money(c.daily_budget)}</p>
          {c.metrics?.cost && c.metrics.cost>0 && c.metrics.total_amount===0 ?
            <b className="mc-negative">Inversión sin ventas atribuidas. Revisa las publicaciones de esta campaña.</b> : null}
        </article>;
      })}
      <Pager offset={offset} count={data.results.length} total={data.total} onChange={page}/>
    </>}
  </section>;
}

function PromotionsPanel() {
  const [offset,page] = useState(0);
  const {data,refresh,status,loading} = useChannel<Offers>({action:'promotions',offset});
  return <section>
    <div className="mc-heading"><h2>Promociones del vendedor</h2>
      <Button onClick={refresh} loading={loading} icon={<ReloadOutlined/>}>Actualizar</Button>
    </div>
    <p>Los aportes se muestran cuando MeLi los informa. Simula tu parte del descuento en Control antes de participar. Esta vista no inscribe productos.</p>
    {status}
    {data && !data.results.length && <div className="mc-empty">Sin promociones disponibles en esta página.</div>}
    {data?.results.map(p=><article className="mg-question" key={p.id+'-'+p.type}>
      <div className="mc-heading"><b>{p.name || p.type}</b><Tag>{label(p.status)}</Tag></div>
      <small>{p.id} · {p.type}</small>
      <p>Tu aporte <b>{percent(p.benefits?.seller_percent ?? null)}</b> · Aporte MeLi <b>{percent(p.benefits?.meli_percent ?? null)}</b></p>
      <small>Plazo de inscripción {dateLabel(p.deadline_date)} · Finalización {dateLabel(p.finish_date)}</small>
    </article>)}
    {data && <Pager count={data.results.length} total={data.paging?.total} offset={offset} onChange={page}/>}
  </section>;
}

export default function MeliCampaigns() {
  return <div className="meli-control mg-area"><AdsPanel/><PromotionsPanel/></div>;
}
