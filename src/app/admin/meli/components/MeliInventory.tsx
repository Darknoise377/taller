'use client';

import { useState } from 'react';
import { Alert, Button, Select, Tag } from 'antd';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { DAY } from '@/lib/meli/analytics';
import type { Plan } from '@/lib/meli/planning';
import type { StockHistory, StockSummary } from '@/lib/meli/stockHistory';
import { readableName } from '@/lib/catalog/partName';
import { dayName, daysName } from '@/lib/panel/period';
import { plural } from '../../ui/charts';
import { channel, dateLabel } from './channelTools';
import { message } from './notify';

type Props = {
  plan:Plan; rows:Map<string,StockSummary>; history:StockHistory; selected?:string;
  select:(id:string)=>void; reload:()=>void; openRotation:(id?:string)=>void;
};
const number = (n:number)=>n.toLocaleString('es-CO',{maximumFractionDigits:1});
const units = (n:number)=>number(n)+(n===1?' unidad':' unidades');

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
    {id:'all',name:'Todas',items:entries},
    {id:'auto',name:'Con todas las horas anotadas',items:complete},
    {id:'missing',name:'Con horas sin anotar',items:missing},
    {id:'zero',name:'Estuvieron agotadas',items:outages},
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
      message.success(count?'Anotamos las unidades de '+plural(count,'publicación','publicaciones')+'.':'Esta hora ya estaba anotada.');
      reload();
    } catch(e) {fail((e as Error).message);}
    finally {work(false);}
  }
  return <section className="mi-history">
    <div className="mc-heading">
      <div><h3>Unidades por día</h3>
        <small>{history.latest?'Se anotaron por última vez '+dateLabel(history.latest):'Todavía no se anota nada en estos días'}</small>
      </div>
      <div className="mc-actions">
        <Button loading={busy} onClick={capture}>Anotar ahora</Button>
        <Button type="primary" onClick={()=>openRotation(item?.itemId)}>Ver qué deja más</Button>
      </div>
    </div>
    {error && <Alert type="error" showIcon message={error}/>}
    <p>Cada hora se anota cuántas unidades hay, para saber cuántas sueles tener y qué días estuvo agotado. Los combos se cuentan completos.</p>
    <div className="mi-filters" role="group" aria-label="Qué publicaciones ver">
      {filters.map(f=><button type="button" key={f.id} aria-pressed={filter===f.id}
        onClick={()=>{filterBy(f.id);change(f.items[0]?.itemId);}}>
        <small>{f.name}</small><b>{f.items.length}</b>
      </button>)}
    </div>
    {!item?<div className="mc-empty">No hay publicaciones aquí.</div>:<>
      <div className="mi-picker">
        <Select aria-label="Publicación" showSearch optionFilterProp="label"
          value={item.itemId} onChange={change} options={list.map(r=>({value:r.itemId,label:readableName(r.name)+', '+r.itemId}))}/>
        <Tag color={average!=null?'green':'gold'}>{stats?.changed?'Cambió lo que trae':average!=null?'Todas las horas anotadas':'Faltan horas por anotar'}</Tag>
      </div>
      <div className="mi-summary">
        <div><small>Sueles tener</small><b>{average==null?'—':units(average)}</b></div>
        <div><small>Horas anotadas</small><b>{stats?.observed??0} de {days*24}</b></div>
        <div><small>Días completos</small><b>{stats?.completeDays??0} de {days}</b></div>
        <div><small>Horas agotado</small><b>{stats?.zeros??'—'}</b></div>
      </div>
      {stats?.changed && <Alert type="warning" message="En estos días cambió el repuesto o lo que trae el combo. Revísalo antes de escribir un promedio."/>}
      {average===0 && <Alert type="info" message="Estuvo agotado todos estos días."/>}
      {!stats ? <Alert type="info" showIcon message="Todavía no se anotan unidades en estos días."
        description="Para saber cuántas sueles tener hace falta anotar todas las horas de estos días."/>:<>
        <div className="mc-heading">
          <b>{daysName(from,to-DAY)}</b>
          {days>30 && <div className="mc-actions">
            <Button icon={<LeftOutlined/>} disabled={from===start} onClick={()=>{move(offset+1);highlight(undefined);}}>Anteriores</Button>
            <Button disabled={to===end} onClick={()=>{move(offset-1);highlight(undefined);}}>Siguientes <RightOutlined/></Button>
          </div>}
        </div>
        <div className="mi-chart" data-week={days===7} role="group" aria-label="Unidades en promedio cada día">
          {dates.map(time=>{
            const d=series.get(time);
            const state=!d?'absent':d.zeros?'zero':d.count<24?'gap':'ok';
            const label=dayName(time)+(d?', '+units(d.sum/d.count)+' en promedio, '+plural(d.count,'hora anotada','horas anotadas'):', sin anotar');
            return <button key={time} type="button" aria-label={label} title={label} aria-pressed={time===day}
              data-state={state} onClick={()=>highlight(time)}>
              <span>{new Date(time).getUTCDate()}</span>
              <span className="mi-track"><i style={{height:d?Math.max(5,d.sum/d.count/peak*100)+'%':'0%'}}/></span>
            </button>;
          })}
        </div>
        <div className="mi-legend"><small>Completo</small><small>Faltan horas</small><small>Estuvo agotado</small><small>Sin anotar</small></div>
        <div className="mi-detail" aria-live="polite"><b>{dayName(day)}</b>
          {active?<><span>En promedio <b>{units(active.sum/active.count)}</b></span><span>{active.min===active.max?'Sin cambios en el día':'Entre '+active.min+' y '+active.max}</span>
            <span>{active.count} de 24 horas anotadas{active.zeros>0 && ', '+active.zeros+' agotado'}</span></>:<span>No se anotó nada este día</span>}
        </div>
        <small>Toca un día para ver sus datos. El promedio cuenta también las horas en que estuvo agotado.</small>
      </>}
    </>}
  </section>;
}
