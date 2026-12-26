'use client';

import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Checkbox, Input, Select, Tag } from 'antd';
import { DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import { dispatchBatch, dispatchLabels, dispatchRows, type DispatchData } from '@/lib/meli/dispatch';
import { hourWords, wholeDay } from '@/lib/panel/period';
import { channel, dateLabel, useChannel } from './channelTools';
import { LabelButton } from './LabelButton';
import { message } from './notify';
import { readableName } from '@/lib/catalog/partName';
import { plural } from '../../ui/charts';

const endpoint='/api/admin/meli/dispatch';
/** With its day: the list is printed, and tomorrow «hoy» would be another one. */
const written=(value:number)=>wholeDay(value)+', '+hourWords(value);
/** «40 min», «3 h 20 min» or «4 días». */
function lasts(ms:number) {
  const minutes=Math.ceil(ms/60000);
  return minutes<60?minutes+' min':minutes<2880?Math.floor(minutes/60)+' h '+minutes%60+' min':Math.floor(minutes/1440)+' días';
}
type Row=ReturnType<typeof dispatchRows>[number];
const colors={prepare:'gold',issues:'red',transit:'blue',delivered:'green',full:'purple',unknown:'default'};

function due(row:Row,now:number) {
  if (row.deadline==null) return 'Sin hora límite todavía';
  const left=lasts(Math.abs(row.deadline-now));
  return row.late?'Se pasó hace '+left:row.today?'Entrégalo hoy, quedan '+left:'Tienes '+left;
}

async function exportPickList(rows:Row[]) {
  const {default:ExcelJS}=await import('exceljs');
  const book=new ExcelJS.Workbook();
  const sheet=book.addWorksheet('Lista de empaque',{views:[{state:'frozen',ySplit:1}]});
  const headers=['Repuesto','Unidades','Entregar antes de','Estado','Venta','Envío','Publicación','Consultado'];
  sheet.addRow(headers);
  for (const r of rows) for (const o of r.orders) for (const line of o.lines)
    sheet.addRow([readableName(line.title)+(line.variationId?', variante '+line.variationId:''),line.quantity,
      r.deadline==null?'Sin hora límite':written(r.deadline),r.reason,o.id,r.shipmentId,line.itemId,r.reading?.checkedAt?written(r.reading.checkedAt):'Sin consultar']);
  sheet.autoFilter='A1:H1';
  [52,12,28,32,24,22,20,28].forEach((width,i)=>{sheet.getColumn(i+1).width=width;});
  const head=sheet.getRow(1);
  head.height=26;
  head.font={bold:true,color:{argb:'FFFFFFFF'}};
  head.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF183D52'}};
  sheet.eachRow(row=>{row.alignment={vertical:'middle',wrapText:true};});
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  link.download='lista-de-empaque.xlsx';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

type Props={inspect:(id:string)=>void;open:(id:string)=>void;sync:()=>Promise<void>;syncing:boolean;control:()=>void};
export default function MeliDispatch({inspect,open,sync,syncing,control}:Props) {
  const board=useChannel<DispatchData>({action:'board'},endpoint);
  const [now,tick]=useState(()=>Date.now());
  const [filter,select]=useState('all');
  const [query,search]=useState('');
  const [limit,more]=useState(12);
  const [selected,choose]=useState<string[]>([]);
  const [busy,work]=useState('');
  const [error,fail]=useState('');
  useEffect(()=>{
    const timer=setInterval(()=>tick(Date.now()),30000);
    return ()=>clearInterval(timer);
  },[]);
  const data=board.data;
  const rows=useMemo(()=>data?dispatchRows(data.orders,data.readings,now):[],[data,now]);
  if (!data) return board.status;
  const tabs=[
    {key:'all',name:'Todos',count:rows.length},
    {key:'late',name:'Atrasados',count:rows.filter(r=>r.late).length},
    {key:'today',name:'Para hoy',count:rows.filter(r=>r.today).length},
    {key:'prepare',name:'Por despachar',count:rows.filter(r=>r.stage==='prepare').length},
    {key:'issues',name:'Por revisar',count:rows.filter(r=>r.stage==='issues').length},
    {key:'unknown',name:'Sin consultar',count:rows.filter(r=>r.stage==='unknown').length},
  ];
  const reset=()=>{more(12);choose([]);};
  const filterBy=(value:string)=>{select(value);reset();};
  const visible=rows.filter(r=>(filter==='all'||filter===r.stage||filter==='late' && r.late||filter==='today' && r.today) &&
    [r.shipmentId,r.reading?.tracking,...r.orders.flatMap(o=>[o.id,...o.lines.flatMap(l=>[l.itemId,l.title,l.variationId])])]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const toPrint=visible.filter(r=>r.canPrint && selected.includes(r.key)).map(r=>r.key);
  const pending=visible.filter(r=>r.stage==='prepare');
  const next=visible.filter(r=>r.shipmentId && !['delivered','issues'].includes(r.stage))
    .sort((a,b)=>(a.reading?.attempted??0)-(b.reading?.attempted??0)).slice(0,dispatchBatch).map(r=>r.key);
  async function refresh(ids:string[]) {
    if (busy || !ids.length) return;
    work('refresh');fail('');choose([]);
    try {
      const result=await channel<{checked:number;failed:number}>({action:'refresh',ids},undefined,endpoint);
      if (result.failed) fail('No pudimos consultar '+plural(result.failed,'envío','envíos')+'. Intenta otra vez en un momento.');
      else message.success('Consultamos '+plural(result.checked,'envío','envíos')+'.');
      tick(Date.now());board.refresh();
    } catch(e) {fail((e as Error).message);}
    finally {work('');}
  }
  return <div className="meli-control mg-area md-dispatch">
    <div className="mc-heading">
      <div><h2>Despachos</h2><small>Cada paquete, lo que lleva y hasta cuándo puedes entregarlo.</small></div>
      <div className="mc-actions">
        <Button onClick={async()=>{reset();await sync();board.refresh();}} disabled={!!busy} loading={syncing}>Traer las ventas nuevas</Button>
        <Button type="primary" icon={<ReloadOutlined/>} disabled={!next.length || !!busy || syncing}
          loading={busy==='refresh'} onClick={()=>refresh(next)}>{next.length?'Consultar '+plural(next.length,'envío','envíos'):'Consultar envíos'}</Button>
      </div>
    </div>
    <div className="md-stats" role="group" aria-label="Qué paquetes ver">
      {tabs.map(t=><button type="button" key={t.key} aria-pressed={filter===t.key} data-stage={t.key}
        onClick={()=>filterBy(t.key)}><small>{t.name}</small><b>{t.count}</b></button>)}
    </div>
    {!!data.omitted && <Alert type="warning" showIcon message={plural(data.omitted,'venta no tiene','ventas no tienen')+' datos de envío. Trae las ventas nuevas para completarlos.'}/>}
    {error && <Alert type="warning" message={error} showIcon/>}
    <section>
      <div className="mc-heading">
        <div className="mc-actions mc-tools">
          <Input allowClear aria-label="Buscar despachos" placeholder="Repuesto, venta, envío o guía" value={query}
            onChange={e=>{search(e.target.value);reset();}}/>
          <Select aria-label="Estado del envío" value={filter} onChange={filterBy}
            options={[...tabs.map(t=>({value:t.key,label:t.name})),...['transit','delivered','full'].map(v=>({value:v,label:dispatchLabels[v as Row['stage']]}))]}/>
        </div>
        <div className="mc-actions">
          <Button icon={<DownloadOutlined/>} loading={busy==='excel'} disabled={!!busy || !pending.length} onClick={async()=>{
            work('excel');
            try {await exportPickList(pending);} catch {message.error('No se pudo preparar la lista. Intenta otra vez.');}
            finally {work('');}
          }}>Lista de empaque</Button>
          {!!toPrint.length && <LabelButton ids={toPrint} disabled={!!busy}/>}
        </div>
      </div>
      {rows.length>0 && <small>Se consultan {dispatchBatch} envíos cada vez, primero los que llevan más tiempo sin mirar. Marca hasta {dispatchBatch} paquetes para imprimir sus etiquetas juntas.</small>}
      {visible.slice(0,limit).map(row=><article key={row.key} className="md-shipment" data-late={row.late}>
        <div className="md-heading">
          <div className="mc-actions">
            {row.canPrint && <Checkbox aria-label={'Marcar el paquete con '+row.orders.flatMap(o=>o.lines.map(l=>readableName(l.title))).join(', ')} checked={toPrint.includes(row.key)}
              disabled={!!busy || toPrint.length>=dispatchBatch && !toPrint.includes(row.key)}
              onChange={e=>choose(e.target.checked?[...toPrint,row.key]:toPrint.filter(id=>id!==row.key))}/>}
            <Tag color={colors[row.stage]}>{row.stage==='delivered'?'Entregado':row.stage==='full'?'Lo envía Mercado Libre':dispatchLabels[row.stage]}</Tag>
            {row.stage==='prepare' && <b className={row.late?'mc-negative':''}>{due(row,now)}</b>}
          </div>
          {row.reading?.checkedAt && <small>Consultado {dateLabel(row.reading.checkedAt)}</small>}
        </div>
        <div className="md-body">
          <div className="md-items">
            {row.orders.map(o=><div key={o.id}>
              {o.lines.map((l,i)=><div key={i}><b>{l.quantity??'?'} × {readableName(l.title)}</b>{l.variationId && <small>Variante {l.variationId}</small>}</div>)}
              <button type="button" onClick={()=>open(o.id)}>Ver la venta {o.id}</button>
            </div>)}
          </div>
          <div className="md-status">
            <span>{row.reason}</span>
            {row.stage==='prepare' && row.deadline!=null && <small>Hasta {dateLabel(row.deadline)}</small>}
            {row.reading?.tracking && <small>Guía {row.reading.tracking}</small>}
            {row.reading?.logistic==='fulfillment' && row.stage!=='full' && <small>Lo envía Mercado Libre</small>}
          </div>
          <div className="md-actions">
            {row.canPrint && <LabelButton ids={[row.key]} disabled={!!busy}/>}
            {row.shipmentId && <Button disabled={!!busy || syncing} onClick={()=>refresh([row.key])}>Consultar</Button>}
            {row.orders.filter(o=>o.stockState==='review_return').map(o=>
              <Button key={o.id} onClick={()=>inspect(o.id)}>Recibir la devolución</Button>)}
            {row.orders.some(o=>['shortage','unmapped'].includes(o.stockState)) &&
              <Button onClick={control}>Revisar sus unidades</Button>}
          </div>
        </div>
      </article>)}
      {!visible.length && <div className="mc-empty">{rows.length?'No hay paquetes aquí.':'Trae las ventas nuevas para ver los despachos.'}</div>}
      {visible.length>limit && <Button onClick={()=>more(limit+12)}>Mostrar más, van {limit} de {visible.length}</Button>}
    </section>
  </div>;
}
