'use client';

import { useState } from 'react';
import { Button, Input, InputNumber, Select, Tag } from 'antd';
import { portfolioGroups, type Goals, type Group, type portfolio } from '@/lib/meli/portfolio';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { percent } from './MeliPerformance';

type Props = {initialItem?:string;rows:ReturnType<typeof portfolio>;goals:Goals;update:(g:Goals)=>void;linked:Set<string>;
  inspect:(itemId:string)=>void;setAverage:(key:string,v:number|null)=>void;price:(id:string)=>void;costs:()=>void};
const colors:Record<Group,string>={grow:'green',improve:'volcano',explore:'blue',limit:'gold',partial:'purple',idle:'default',stock:'purple'};

export default function MeliPortfolio({initialItem,rows,goals,update,linked,price,costs,setAverage,inspect}:Props) {
  const [group,select]=useState<Group>();
  const [editing,focus]=useState<string>();
  const [query,search]=useState(initialItem??'');
  const [limit,show]=useState(12);
  const rotation=goals.mode==='rotation';
  const filtered=rows.filter(r=>(!group || r.group===group || editing===r.key) &&
    (r.itemId+' '+r.name).toLowerCase().includes(query.trim().toLowerCase()));
  return <section>
    <div className="mc-heading"><h3>Margen y rotación</h3>
      <div className="mf-goals">
        <label>Comparar con <Select aria-label="Base de clasificación" value={goals.mode}
          options={[{value:'pace',label:'Ritmo de venta'},{value:'rotation',label:'Rotación de inventario'}]}
          onChange={mode=>{update({...goals,mode});select(undefined);show(12);}}/></label>
        <label>Margen mínimo <InputNumber aria-label="Margen mínimo de cartera" min={0} max={100} precision={1} suffix="%" value={goals.margin}
          onChange={v=>{if(v!=null && v>=0 && v<=100)update({...goals,margin:v});}}/></label>
        {rotation?<label>Rotación mínima <InputNumber aria-label="Rotación mínima" min={0.01} max={100000} precision={2} suffix="×" value={goals.turns}
          onChange={v=>{if(v!=null && v>0 && v<=100000)update({...goals,turns:v});}}/></label>:<label>Unidades por 30 días <InputNumber aria-label="Ritmo mínimo mensual" min={1} max={100000} precision={0} value={goals.pace}
          onChange={v=>{if(v!=null && v>0 && v<=100000)update({...goals,pace:v});}}/></label>}
      </div>
    </div>
    <p>{rotation?'Rotación = unidades vendidas ÷ inventario promedio del período. Se usa el historial completo de cada publicación. Si faltan datos, puedes ingresar un promedio manual para estas fechas en este navegador.':'El ritmo equivale a las unidades vendidas en 30 días al promedio del período.'} Solo se clasifica el margen cuando todas las órdenes tienen contribución confirmada y corresponden a una sola publicación.</p>
    <div className="mf-matrix" data-rotation={rotation} role="group" aria-label="Filtrar por oportunidad">
      {(Object.keys(portfolioGroups) as Group[]).filter(id=>rotation || id!=='stock').map(id=>{
        const members=rows.filter(r=>r.group===id);
        return <button key={id} data-group={id} type="button" aria-pressed={group===id} onClick={()=>{select(group===id?undefined:id);show(12);}}>
          <span>{portfolioGroups[id].label}</span><b>{members.length}</b>
          <small>{id==='stock'?'Falta promedio o es cero':id==='partial'?'Margen incompleto':id==='idle'?'Sin unidades en el período':
            (id==='grow'||id==='improve'?(rotation?'Rotación alta':'Ritmo alto'):(rotation?'Rotación baja':'Ritmo bajo'))+' · '+(id==='grow'||id==='explore'?'Margen en meta':'Margen bajo')}</small>
        </button>;
      })}
    </div>
    <div className="mc-actions mc-tools">
      <Input placeholder="Buscar por publicación" aria-label="Buscar en rentabilidad" allowClear value={query}
        onChange={e=>{search(e.target.value);show(12);}}/>
      <Button onClick={()=>{search('');select(undefined);show(12);}}>Ver todas</Button>
      <small>{filtered.length} de {rows.length}</small>
    </div>
    {!filtered.length && <div className="mc-empty">Sin publicaciones para este filtro.</div>}
    {filtered.slice(0,limit).map(r=><div className="mf-change" key={r.itemId}>
      <div><b>{r.name}</b><small>{r.itemId} · {r.confirmed}/{r.orders} con margen</small>
        <Tag color={colors[r.group]}>{r.label}</Tag></div>
      {rotation?<div><small>Inventario promedio</small>
        {r.source==='Automático'?<b>{r.average?.toLocaleString('es-CO',{maximumFractionDigits:3})} uds.</b>:
        <InputNumber aria-label={'Promedio '+r.itemId} min={0.01} max={100000000} precision={2} placeholder="Unidades" value={r.average}
          onFocus={()=>focus(r.key)} onBlur={()=>focus(undefined)}
          onChange={v=>{if (v==null || v>0 && v<=100000000) setAverage(r.key,v);}}/>}
        <small>{r.source} · {r.history?.observed??0} lecturas</small>
        <small>{r.units} vendidas · {r.rotation==null?(r.average===0?'Promedio cero':'Sin calcular'):r.rotation.toLocaleString('es-CO',{maximumFractionDigits:2})+' ×'}</small></div>:
        <div><small>Uds. / 30 días</small>{r.pace.toLocaleString('es-CO',{maximumFractionDigits:1})}</div>}
      <div><small>Contribución · Margen</small>{r.margin==null?'—':money(r.contribution)+' · '+percent(r.margin)}</div>
      <div><small>{r.action}</small>
        {rotation && <Button size="small" onClick={()=>inspect(r.itemId)}>Historial</Button>}
        {r.group==='partial'?<Button size="small" onClick={costs}>Ver costos</Button>:
          r.group!=='stock' && linked.has(r.itemId) && <Button size="small" onClick={()=>price(r.itemId)}>Cotizar</Button>}
      </div>
    </div>)}
    {filtered.length>limit && <Button onClick={()=>show(limit+20)}>Mostrar más</Button>}
  </section>;
}
