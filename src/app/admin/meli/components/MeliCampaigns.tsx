'use client';

import { useState } from 'react';
import { Button, Select, Tag } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import type { Campaign, Promotion } from '@/lib/meli/client';
import { campaignFigures } from '@/lib/meli/editorial';
import { daysName, sentences } from '@/lib/panel/period';
import { plural } from '../../ui/charts';
import { formatCurrency } from '@/utils/formatCurrency';
import { percent } from './MeliPerformance';
import { dateLabel, Pager, useChannel } from './channelTools';

type Ads = {
  advertisers:{advertiser_id:number; advertiser_name?:string}[]; advertiser:number;
  results:Campaign[]; total?:number; from:string; to:string;
};
type Offers = { results:Promotion[]; paging?:{total?:number} };
const names:Record<string,string> = { active:'Activa',started:'En curso',pending:'Por empezar',paused:'Pausada',
  finished:'Terminó', candidate:'Puedes entrar', programmed:'Programada', inactive:'Apagada',ready:'Lista' };
const label = (status:string)=>names[status?.toLowerCase()];
const kinds:Record<string,string> = { DEAL:'Campaña tradicional',MARKETPLACE_CAMPAIGN:'Con aporte de Mercado Libre',DOD:'Oferta del día',
  LIGHTNING:'Oferta relámpago',VOLUME:'Descuento por cantidad',PRICE_DISCOUNT:'Descuento individual',PRE_NEGOTIATED:'Descuento acordado',
  SELLER_CAMPAIGN:'Campaña tuya',SELLER_COUPON_CAMPAIGN:'Cupones' };
const noon = (day:string)=>Date.parse(day+'T12:00:00Z');
const count = (value:number|null|undefined,one:string,more:string)=>value==null?'—':plural(value,one,more);

function AdsPanel() {
  const [days,setDays] = useState(30);
  const [advertiser,setAdvertiser] = useState<number>();
  const [offset,page] = useState(0);
  const {data,refresh,status,loading} = useChannel<Ads>({action:'ads',advertiser,days,offset});
  return <section>
    <div className="mc-heading"><h2>Anuncios</h2>
      <div className="mc-actions">
        <Select aria-label="Días de publicidad" options={[7,30].map(value=>({value,label:'Últimos '+value+' días'}))}
          value={days} onChange={value=>{setDays(value);page(0);}}/>
        <Button loading={loading} icon={<ReloadOutlined/>} onClick={refresh}>Actualizar</Button>
      </div>
    </div>
    <p>Lo que pagas por mostrar tus publicaciones primero. Lo que vendiste por los anuncios ya está contado en tus ventas.</p>
    {status}
    {data && <>
      <div className="mc-actions">
        {data.advertisers.length>1 && <Select aria-label="Cuenta de anuncios" value={data.advertiser} options={data.advertisers.map(a=>({
          value:a.advertiser_id,label:a.advertiser_name || 'Cuenta '+a.advertiser_id}))}
          onChange={value=>{setAdvertiser(value);page(0);}}/>}
        <small>{daysName(noon(data.from),noon(data.to))}</small>
      </div>
      {!data.results.length && <div className="mc-empty">No tienes anuncios en estos días.</div>}
      {data.results.map(c=>{
        const m = campaignFigures(c);
        const money = (n?:number|null)=>n==null?'—':c.currency_id && c.currency_id!=='COP'? n.toLocaleString('es-CO')+' '+c.currency_id : formatCurrency(n);
        return <article key={c.id} className="mg-question">
          <div className="mc-heading"><h3>{c.name}</h3>{label(c.status) && <Tag>{label(c.status)}</Tag>}</div>
          <div className="mg-facts">
            <div><small>Invertiste</small><b>{money(c.metrics?.cost)}</b></div>
            <div><small>Vendiste por los anuncios</small><b>{money(c.metrics?.total_amount)}</b></div>
            <div><small>Por cada peso invertido</small><b>{m.roas==null?'—':'$ '+m.roas.toLocaleString('es-CO',{maximumFractionDigits:1})}</b><small>vendidos</small></div>
            <div><small>Los anuncios costaron</small><b>{percent(m.acos)}</b><small>de esas ventas</small></div>
          </div>
          <p>Se vieron {count(c.metrics?.prints,'vez','veces')} y recibieron {count(c.metrics?.clicks,'clic','clics')}. {m.cpc!=null && 'Cada clic costó '+money(m.cpc)+'. '}{c.daily_budget!=null && 'El presupuesto es de '+money(c.daily_budget)+' al día.'}</p>
          {c.metrics?.cost && c.metrics.cost>0 && c.metrics.total_amount===0 ?
            <b className="mc-negative">Costó dinero y no trajo ventas. Revisa sus publicaciones.</b> : null}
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
    <div className="mc-heading"><h2>Promociones</h2>
      <Button onClick={refresh} loading={loading} icon={<ReloadOutlined/>}>Actualizar</Button>
    </div>
    <p>Las que tienes y las que Mercado Libre te ofrece. Antes de entrar en una, calcula en Control cuánto te queda con el descuento. Se entra desde Mercado Libre.</p>
    {status}
    {data && !data.results.length && <div className="mc-empty">No hay promociones por ahora.</div>}
    {data?.results.map(p=><article className="mg-question" key={p.id+'-'+p.type}>
      <div className="mc-heading"><b>{p.name || kinds[p.type] || 'Promoción'}</b>{label(p.status) && <Tag>{label(p.status)}</Tag>}</div>
      {p.name && kinds[p.type] && <small>{kinds[p.type]}</small>}
      {p.benefits?.seller_percent!=null && <p>Tú pones <b>{percent(p.benefits.seller_percent)}</b> del descuento{p.benefits.meli_percent!=null && <> y Mercado Libre <b>{percent(p.benefits.meli_percent)}</b></>}.</p>}
      <small>{sentences([...(p.deadline_date ? ['Puedes entrar hasta '+dateLabel(p.deadline_date)] : []),...(p.finish_date ? ['Termina '+dateLabel(p.finish_date)] : [])])}</small>
    </article>)}
    {data && <Pager count={data.results.length} total={data.paging?.total} offset={offset} onChange={page}/>}
  </section>;
}

export default function MeliCampaigns() {
  return <div className="meli-control mg-area"><AdsPanel/><PromotionsPanel/></div>;
}
