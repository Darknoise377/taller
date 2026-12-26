'use client';

import { useState } from 'react';
import { Button, Input, InputNumber, Select, Tag } from 'antd';
import { averageSources, portfolioGroups, type Goals, type Group, type portfolio } from '@/lib/meli/portfolio';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { readableName } from '@/lib/catalog/partName';
import { plural } from '../../ui/charts';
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
    <div className="mc-heading"><h3>Qué deja más</h3>
      <div className="mf-goals">
        <label>Comparar con <Select aria-label="Con qué comparar" value={goals.mode}
          options={[{value:'pace',label:'Unidades al mes'},{value:'rotation',label:'Rotación'}]}
          onChange={mode=>{update({...goals,mode});select(undefined);show(12);}}/></label>
        <label>Ganancia mínima <InputNumber aria-label="Ganancia mínima sobre lo vendido" min={0} max={100} precision={1} suffix="%" value={goals.margin}
          onChange={v=>{if(v!=null && v>=0 && v<=100)update({...goals,margin:v});}}/></label>
        {rotation?<label>Rotación mínima <InputNumber aria-label="Rotación mínima" min={0.01} max={100000} precision={2} suffix="veces" value={goals.turns}
          onChange={v=>{if(v!=null && v>0 && v<=100000)update({...goals,turns:v});}}/></label>:<label>Unidades al mes <InputNumber aria-label="Unidades al mes como mínimo" min={1} max={100000} precision={0} value={goals.pace}
          onChange={v=>{if(v!=null && v>0 && v<=100000)update({...goals,pace:v});}}/></label>}
      </div>
    </div>
    <p>{rotation?'La rotación dice cuántas veces vendiste lo que sueles tener guardado. Sale de las unidades que se anotan cada hora. Si faltan, escribe tú cuántas sueles tener.':'Las unidades al mes son lo vendido en estos días, llevado a 30.'} La ganancia solo se compara cuando todas las ventas tienen sus costos.</p>
    <div className="mf-matrix" data-rotation={rotation} role="group" aria-label="Qué grupo ver">
      {(Object.keys(portfolioGroups) as Group[]).filter(id=>rotation || id!=='stock').map(id=>{
        const members=rows.filter(r=>r.group===id);
        return <button key={id} data-group={id} type="button" aria-pressed={group===id} onClick={()=>{select(group===id?undefined:id);show(12);}}>
          <span>{portfolioGroups[id].label}</span><b>{members.length}</b>
          <small>{id==='stock'?'No se sabe cuántas sueles tener':id==='partial'?'Falta algún costo':id==='idle'?'Nada en estos días':
            (rotation?(id==='grow'||id==='improve'?'Rota '+goals.turns.toLocaleString('es-CO')+' veces o más':'Rota menos de '+goals.turns.toLocaleString('es-CO')+' veces')
              :(id==='grow'||id==='improve'?goals.pace+' o más al mes':'Menos de '+goals.pace+' al mes'))+
            (id==='grow'||id==='explore'?', deja ':', deja menos del ')+percent(goals.margin)+(id==='grow'||id==='explore'?' o más':'')}</small>
        </button>;
      })}
    </div>
    <div className="mc-actions mc-tools">
      <Input placeholder="Buscar por nombre o código" aria-label="Buscar una publicación" allowClear value={query}
        onChange={e=>{search(e.target.value);show(12);}}/>
      <Button onClick={()=>{search('');select(undefined);show(12);}}>Ver todas</Button>
      <small>{filtered.length} de {rows.length}</small>
    </div>
    {!filtered.length && <div className="mc-empty">Nada coincide con lo que elegiste.</div>}
    {filtered.slice(0,limit).map(r=><div className="mf-change" key={r.itemId}>
      <div><b>{readableName(r.name)}</b><small>{r.itemId}{r.orders>0 && ', '+r.confirmed+' de '+plural(r.orders,'venta','ventas')+' con costos'}</small>
        <Tag color={colors[r.group]}>{r.label}</Tag></div>
      {rotation?<div><small>Sueles tener</small>
        {r.source==='Automático'?<b>{r.average?.toLocaleString('es-CO',{maximumFractionDigits:1})} unidades</b>:
        <InputNumber aria-label={'Cuántas sueles tener de '+readableName(r.name)} min={0.01} max={100000000} precision={2} placeholder="Unidades" value={r.average}
          onFocus={()=>focus(r.key)} onBlur={()=>focus(undefined)}
          onChange={v=>{if (v==null || v>0 && v<=100000000) setAverage(r.key,v);}}/>}
        <small>{averageSources[r.source]}</small>
        <small>{plural(r.units,'vendida','vendidas')}{r.rotation!=null && ', rotó '+r.rotation.toLocaleString('es-CO',{maximumFractionDigits:1})+' veces'}</small></div>:
        <div><small>Unidades al mes</small>{r.pace.toLocaleString('es-CO',{maximumFractionDigits:1})}</div>}
      <div><small>Ganancia</small>{r.margin==null?'—':<>{money(r.contribution)}<small>{percent(r.margin)} de lo vendido</small></>}</div>
      <div><small>{r.action}</small>
        {rotation && <Button size="small" onClick={()=>inspect(r.itemId)}>Unidades por día</Button>}
        {r.group==='partial'?<Button size="small" onClick={costs}>Completar costos</Button>:
          r.group!=='stock' && linked.has(r.itemId) && <Button size="small" onClick={()=>price(r.itemId)}>Cambiar el precio</Button>}
      </div>
    </div>)}
    {filtered.length>limit && <Button onClick={()=>show(limit+20)}>Mostrar más</Button>}
  </section>;
}
