'use client';

import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Checkbox, Input, Select, Tag, message } from 'antd';
import { DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import { dispatchBatch, dispatchLabels, dispatchRows, type DispatchData } from '@/lib/meli/dispatch';
import { channel, dateLabel, useChannel } from './channelTools';
import { LabelButton } from './LabelButton';

const endpoint='/api/admin/meli/dispatch';
const time=(value:number|null|undefined)=>value==null?'Sin consultar':dateLabel(new Date(value).toISOString());
type Row=ReturnType<typeof dispatchRows>[number];
const colors={prepare:'cyan',issues:'red',transit:'blue',delivered:'green',full:'purple',unknown:'default'};

function due(row:Row,now:number) {
  if (row.deadline==null) return 'Plazo sin confirmar';
  const minutes=Math.ceil(Math.abs(row.deadline-now)/60000);
  const duration=minutes<60?minutes+' min':Math.floor(minutes/60)+' h '+minutes%60+' min';
  return row.late?'Vencido hace '+duration:row.today?'Hoy · Faltan '+duration:'Próximo despacho';
}

async function exportPickList(rows:Row[]) {
  const {default:ExcelJS}=await import('exceljs');
  const book=new ExcelJS.Workbook();
  const sheet=book.addWorksheet('Preparación',{views:[{state:'frozen',ySplit:1}]});
  const headers=['Envío','Límite Bogotá','Orden','Publicación','Artículo','Unidades','Estado','Consulta Bogotá'];
  sheet.addRow(headers);
  for (const r of rows) for (const o of r.orders) for (const line of o.lines)
    sheet.addRow([r.shipmentId,r.deadline==null?'Sin confirmar':time(r.deadline),o.id,line.itemId,
      (line.variationId?line.title+' · Variante '+line.variationId:line.title),line.quantity,r.reason,time(r.reading?.checkedAt)]);
  sheet.autoFilter='A1:H1';
  [22,30,25,20,48,14,26,30].forEach((width,i)=>{sheet.getColumn(i+1).width=width;});
  const head=sheet.getRow(1);
  head.height=26;
  head.font={bold:true,color:{argb:'FFFFFFFF'}};
  head.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF183D52'}};
  sheet.eachRow(row=>{row.alignment={vertical:'middle',wrapText:true};});
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  link.download='preparacion_meli.xlsx';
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
    {key:'late',name:'Vencidos',count:rows.filter(r=>r.late).length},
    {key:'today',name:'Vencen hoy',count:rows.filter(r=>r.today).length},
    {key:'prepare',name:'Por despachar',count:rows.filter(r=>r.stage==='prepare').length},
    {key:'issues',name:'Por revisar',count:rows.filter(r=>r.stage==='issues').length},
    {key:'unknown',name:'Sin verificar',count:rows.filter(r=>r.stage==='unknown').length},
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
      if (result.failed) fail(result.failed+' envíos sin verificar. Revisa la conexión y vuelve a consultar.');
      else message.success('Envíos consultados · '+result.checked);
      tick(Date.now());board.refresh();
    } catch(e) {fail((e as Error).message);}
    finally {work('');}
  }
  return <div className="meli-control mg-area md-dispatch">
    <div className="mc-heading">
      <div><h2>Despachos y seguimiento</h2><small>Una fila por envío · Horarios de Bogotá · {data.orders.length} órdenes importadas</small></div>
      <div className="mc-actions">
        <Button onClick={async()=>{reset();await sync();board.refresh();}} disabled={!!busy} loading={syncing}>Importar órdenes</Button>
        <Button type="primary" icon={<ReloadOutlined/>} disabled={!next.length || !!busy || syncing}
          loading={busy==='refresh'} onClick={()=>refresh(next)}>Actualizar envíos ({next.length})</Button>
      </div>
    </div>
    <div className="md-stats" role="group" aria-label="Filtrar despachos por prioridad">
      {tabs.map(t=><button type="button" key={t.key} aria-pressed={filter===t.key} data-stage={t.key}
        onClick={()=>filterBy(t.key)}><small>{t.name}</small><b>{t.count}</b></button>)}
    </div>
    {!!data.omitted && <Alert type="warning" showIcon message={data.omitted+' órdenes sin cuenta, moneda o envío verificable. Importa las órdenes para revisar los datos.'}/>}
    {error && <Alert type="warning" message={error} showIcon/>}
    <section>
      <div className="mc-heading">
        <div className="mc-actions mc-tools">
          <Input allowClear aria-label="Buscar despachos" placeholder="Orden, envío, guía o artículo" value={query}
            onChange={e=>{search(e.target.value);reset();}}/>
          <Select aria-label="Estado del envío" value={filter} onChange={filterBy}
            options={[...tabs.map(t=>({value:t.key,label:t.name})),...['transit','delivered','full'].map(v=>({value:v,label:dispatchLabels[v as Row['stage']]}))]}/>
        </div>
        <div className="mc-actions">
          <Button icon={<DownloadOutlined/>} loading={busy==='excel'} disabled={!!busy || !pending.length} onClick={async()=>{
            work('excel');
            try {await exportPickList(pending);} catch {message.error('No se pudo exportar la lista de preparación.');}
            finally {work('');}
          }}>Preparación ({pending.length})</Button>
          {!!toPrint.length && <LabelButton ids={toPrint} disabled={!!busy}/>}
        </div>
      </div>
      <small>Se actualizan hasta {dispatchBatch} envíos por consulta, primero los menos recientes del filtro. El Excel reúne los paquetes por despachar de este filtro. Selecciona hasta {dispatchBatch} etiquetas para descargarlas juntas.</small>
      {visible.slice(0,limit).map(row=><article key={row.key} className="md-shipment" data-late={row.late}>
        <div className="md-heading">
          <div className="mc-actions">
            {row.canPrint && <Checkbox aria-label={'Seleccionar envío '+row.key} checked={toPrint.includes(row.key)}
              disabled={!!busy || toPrint.length>=dispatchBatch && !toPrint.includes(row.key)}
              onChange={e=>choose(e.target.checked?[...toPrint,row.key]:toPrint.filter(id=>id!==row.key))}/>}
            <b>{row.shipmentId?'Envío #'+row.shipmentId:'Orden #'+row.orders[0].id}</b>
            <Tag color={colors[row.stage]}>{dispatchLabels[row.stage]}</Tag>
          </div>
          <small>{row.reading?.checkedAt?'Última consulta válida · '+time(row.reading.checkedAt):row.reading?'Consulta fallida':'Sin consultar'}</small>
        </div>
        <div className="md-body">
          <div className="md-items">
            {row.orders.map(o=><div key={o.id}>
              <button type="button" onClick={()=>open(o.id)}>Ver orden #{o.id}</button>
              {o.lines.map((l,i)=><div key={i}><b>{l.quantity??'?'} × </b>{l.title}<small>{l.itemId}{l.variationId?' · Variante '+l.variationId:''}</small></div>)}
            </div>)}
          </div>
          <div className="md-status">
            {row.stage==='prepare' && <><b className={row.late?'mc-negative':''}>{due(row,now)}</b>
              {row.deadline!=null && <small>{time(row.deadline)}</small>}</>}
            <span>{row.reason}</span>
            {row.reading?.tracking && <small>Guía · {row.reading.tracking}</small>}
            {row.reading?.logistic==='fulfillment' && row.stage!=='full' && <small>Envío Full</small>}
          </div>
          <div className="md-actions">
            {row.canPrint && <LabelButton ids={[row.key]} disabled={!!busy}/>}
            {row.shipmentId && <Button disabled={!!busy || syncing} onClick={()=>refresh([row.key])}>Consultar envío</Button>}
            {row.orders.filter(o=>o.stockState==='review_return').map(o=>
              <Button key={o.id} onClick={()=>inspect(o.id)}>Devolución #{o.id}</Button>)}
            {row.orders.some(o=>['shortage','unmapped'].includes(o.stockState)) &&
              <Button onClick={control}>Revisar en Control</Button>}
          </div>
        </div>
      </article>)}
      {!visible.length && <div className="mc-empty">{rows.length?'Sin envíos para este filtro.':'Importa las órdenes para consultar los despachos.'}</div>}
      {visible.length>limit && <Button onClick={()=>more(limit+12)}>Mostrar más · {limit} de {visible.length}</Button>}
    </section>
  </div>;
}
