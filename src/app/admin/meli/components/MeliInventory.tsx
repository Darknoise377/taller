'use client';

import { useState } from 'react';
import { Alert, Button, Select, Tag, message } from 'antd';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { DAY } from '@/lib/meli/analytics';
import type { Plan } from '@/lib/meli/planning';
import type { StockHistory, StockSummary } from '@/lib/meli/stockHistory';
import { channel, dateLabel } from './channelTools';

type Props = {
  plan:Plan; rows:Map<string,StockSummary>; history:StockHistory; selected?:string;
  select:(id:string)=>void; reload:()=>void; openRotation:(id?:string)=>void;
};
const shortDate = (time:number)=>new Date(time).toLocaleDateString('es-CO',{day:'numeric',month:'short',timeZone:'America/Bogota'});
const number = (n:number)=>n.toLocaleString('es-CO',{maximumFractionDigits:3});

export default function MeliInventory({plan,rows,history,selected,select,reload,openRotation}:Props) {
  const [busy,work]=useState(false);
  const [error,fail]=useState('');
  const [filter,filterBy]=useState('all');
  const [offset,move]=useState(0);
  const [focus,highlight]=useState<number>();
  const {start,end}=plan.window;
  const days=(end-start)/DAY;
  const entries=plan.ranking.map(r=>({...r,info:rows.get(r.itemId)}));
  const complete=entries.filter(r=>r.info?.average!=null);
  const missing=entries.filter(r=>r.info?.average==null);
  const outages=entries.filter(r=>r.info?.zeros);
  const filters=[
    {id:'all',name:'Publicaciones',items:entries},
    {id:'auto',name:'Promedio automático',items:complete},
    {id:'missing',name:'Sin promedio automático',items:missing},
    {id:'zero',name:'Con agotamientos',items:outages},
  ];
  const list=filters.find(f=>f.id===filter)!.items;
  const item=list.find(r=>r.itemId===selected)??list[0];
  const stats=item?.info;
  const series=new Map(stats?.days.map(d=>[d.day,d]));
  const to=end-offset*30*DAY;
  const from=Math.max(start,to-30*DAY);
  const dates=Array.from({length:(to-from)/DAY},(_,i)=>from+i*DAY);
  const day=focus??dates.at(-1)!;
  const active=series.get(day);
  const change=(id?:string)=>{if (id) select(id);highlight(undefined);move(0);};
  const average=stats?.average;
  const peak=Math.max(1,...(stats?.days.map(d=>d.max)??[]));
  async function capture() {
    if (busy) return;
    work(true);fail('');
    try {
      const {count}=await channel<{count:number}>({action:'capture',confirm:true},undefined,'/api/admin/meli/plan');
      message.success(count?'Lecturas registradas · '+count:'Sin lecturas nuevas para esta hora.');
      reload();
    } catch(e) {fail((e as Error).message);}
    finally {work(false);}
  }
  return <section className="mi-history">
    <div className="mc-heading">
      <div><h3>Historial de inventario</h3>
        <small>{history.latest?'Última lectura · '+dateLabel(new Date(history.latest).toISOString())+' · Bogotá':'Sin lecturas en el intervalo consultado'} · {history.current} en la hora actual</small>
      </div>
      <div className="mc-actions">
        <Button loading={busy} onClick={capture}>Registrar lectura</Button>
        <Button type="primary" onClick={()=>openRotation(item?.itemId)}>Ver rotación</Button>
      </div>
    </div>
    {error && <Alert type="error" showIcon message={error}/>}
    <p>Se guarda una lectura por hora del stock local compartido. En combos se cuentan kits completos. Hoy se registra para el próximo corte. Las lecturas no modifican el inventario.</p>
    <div className="mi-filters" role="group" aria-label="Filtrar por cobertura de inventario">
      {filters.map(f=><button type="button" key={f.id} aria-pressed={filter===f.id}
        onClick={()=>{filterBy(f.id);change(f.items[0]?.itemId);}}>
        <small>{f.name}</small><b>{f.items.length}</b>
      </button>)}
    </div>
    {!item?<div className="mc-empty">Sin publicaciones en este grupo.</div>:<>
      <div className="mi-picker">
        <Select aria-label="Consultar inventario por publicación" showSearch optionFilterProp="label"
          value={item.itemId} onChange={change} options={list.map(r=>({value:r.itemId,label:r.name+' · '+r.itemId}))}/>
        <Tag color={average!=null?'green':'gold'}>{stats?.changed?'Composición modificada':average!=null?'Cobertura completa':'Promedio pendiente'}</Tag>
      </div>
      <div className="mi-summary">
        <div><small>Promedio automático</small><b>{average==null?'—':number(average)+' uds.'}</b></div>
        <div><small>Lecturas del período</small><b>{stats?.observed??0} / {days*24}</b></div>
        <div><small>Días completos</small><b>{stats?.completeDays??0} / {days}</b></div>
        <div><small>Lecturas sin stock</small><b>{stats?.zeros??'—'}</b></div>
      </div>
      {stats?.changed && <Alert type="warning" message="Se detectó un cambio de vínculo o de componentes. Revisa la composición antes de usar un promedio manual."/>}
      {average===0 && <Alert type="info" message="Todas las lecturas fueron cero. No se puede dividir la venta entre un inventario promedio de cero."/>}
      {!stats ? <Alert type="info" showIcon message="Todavía no hay lecturas para los días seleccionados."
        description="Verifica que la sincronización programada esté activa. Se requiere una lectura en cada hora del período para calcular el promedio automático."/>:<>
        <div className="mc-heading">
          <b>{shortDate(from)} – {shortDate(to-DAY)}</b>
          {days>30 && <div className="mc-actions">
            <Button icon={<LeftOutlined/>} disabled={from===start} onClick={()=>{move(offset+1);highlight(undefined);}}>Anteriores</Button>
            <Button disabled={to===end} onClick={()=>{move(offset-1);highlight(undefined);}}>Siguientes <RightOutlined/></Button>
          </div>}
        </div>
        <div className="mi-chart" data-week={days===7} role="group" aria-label="Existencias medias por día">
          {dates.map(time=>{
            const d=series.get(time);
            const state=!d?'absent':d.zeros?'zero':d.count<24?'gap':'ok';
            const label=shortDate(time)+(d?' · '+number(d.sum/d.count)+' unidades · '+d.count+' lecturas':' · Sin lecturas');
            return <button key={time} type="button" aria-label={label} title={label} aria-pressed={time===day}
              data-state={state} onClick={()=>highlight(time)}>
              <span>{new Date(time).getUTCDate()}</span>
              <span className="mi-track"><i style={{height:d?Math.max(5,d.sum/d.count/peak*100)+'%':'0%'}}/></span>
            </button>;
          })}
        </div>
        <div className="mi-legend"><small>Completo</small><small>Parcial</small><small>Con agotamiento</small><small>Sin lectura</small></div>
        <div className="mi-detail" aria-live="polite"><b>{shortDate(day)}</b>
          {active?<><span>Media <b>{number(active.sum/active.count)}</b></span><span>Mín. <b>{active.min}</b> · Máx. <b>{active.max}</b></span>
            <span>{active.count} de 24 lecturas · {active.zeros} sin stock</span></>:<span>Sin lecturas para este día</span>}
        </div>
        <small>Selecciona un día para ver sus datos. Las medias diarias incluyen los ceros registrados. Los días incompletos no generan un promedio automático del período.</small>
      </>}
    </>}
  </section>;
}
