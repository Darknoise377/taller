'use client';

import { useState } from 'react';
import { Alert, Button, Checkbox, Input, InputNumber, Modal, Tag, message } from 'antd';
import { ReloadOutlined, InboxOutlined } from '@ant-design/icons';
import type { ReceiptLine, ReturnBoard, ReturnCase } from '@/lib/meli/returns';
import { channel, dateLabel, useChannel } from './channelTools';

const api='/api/admin/meli/returns';
const fields=[['accepted','Aptas'],['damaged','Dañadas'],['missing','Sin retorno']] as const;
const sum=(l:ReceiptLine)=>l.accepted+l.damaged+l.missing;
const pending=(row:ReturnCase)=>row.parts.reduce((n,p)=>n+p.pending,0);
type Result={pending:number;restocked:number;reviewKits:boolean};
type Props={initial?:string;open:(id:string)=>void;refreshStock:()=>Promise<void>};

function Inspection({row,sellerId,close,saved}:{row:ReturnCase;sellerId:string;close:()=>void;saved:(result:Result)=>void}) {
  const parts=row.parts.filter(p=>p.pending>0);
  const [values,setValues]=useState<ReceiptLine[]>(()=>parts.map(p=>({id:p.id,accepted:0,damaged:0,missing:0})));
  const [note,describe]=useState('');
  const [confirmed,confirm]=useState(false);
  const [busy,work]=useState(false);
  const [error,fail]=useState('');
  const accepted=values.reduce((n,l)=>n+l.accepted,0);
  const damaged=values.reduce((n,l)=>n+l.damaged,0);
  const missing=values.reduce((n,l)=>n+l.missing,0);
  const total=accepted+damaged+missing;
  const invalid=values.some((l,i)=>sum(l)>parts[i].pending || fields.some(([key])=>!Number.isSafeInteger(l[key]) || l[key]<0));
  const valid=!invalid && total>0 && confirmed && note.trim().length>=4 && !error;
  async function save() {
    if (!valid || busy) return;
    work(true);
    try {
      const result=await channel<Result>({action:'receive',sellerId,orderId:row.id,version:row.history.length,
        lines:values.filter(l=>sum(l)>0),note:note.trim(),confirm:true},undefined,api);
      saved(result);
    } catch(e) {fail((e as Error).message+' Cierra y actualiza el historial antes de repetir.');}
    finally {work(false);}
  }
  return <Modal open title={'Inspeccionar devolución #'+row.id} width={780} className="mr-inspect"
    maskClosable={false} keyboard={!busy} closable={!busy} onCancel={close} onOk={save} confirmLoading={busy}
    cancelButtonProps={{disabled:busy}} okButtonProps={{disabled:!valid}} okText="Guardar revisión" cancelText="Cancelar">
    <p>Registra solo lo que revisaste hoy. Deja en cero las piezas que esperas recibir más adelante.</p>
    <div className="mr-scroll">
      {parts.map((part,i)=><div className="mr-inputs" key={part.id}>
        <div><b>{part.name}</b><small>{part.sku || part.id} · Pendientes {part.pending}</small>
          {!part.available && <small>Referencia fuera del catálogo</small>}</div>
        {fields.map(([key,label])=><label key={key}>{label}
          <InputNumber aria-label={label+' de '+part.name} value={values[i][key]} min={0} step={1} changeOnBlur={false}
            disabled={busy || key==='accepted' && !part.available} status={sum(values[i])>part.pending?'error':undefined}
            onChange={value=>{confirm(false);setValues(current=>current.map((l,n)=>n===i?{...l,[key]:value??0}:l));}}/>
        </label>)}
      </div>)}
    </div>
    {invalid?<Alert type="error" showIcon message="Usa enteros positivos o cero sin superar el saldo de cada referencia."/>:
      <div className="mr-preview" aria-live="polite">
        <span><b>+{accepted}</b> al inventario</span><span>{damaged+missing} sin reponer</span>
        <span>{pending(row)-total} pendientes</span>
      </div>}
    <p>Las dañadas y las unidades sin retorno se cierran sin aumentar el stock. Usa «Sin retorno» solo si confirmaste que no volverán.</p>
    {!!row.kitCount && <p>Solo se reponen kits completos si todas las piezas de la orden son aptas y coincide la composición original.</p>}
    <label>Motivo y resultado de la revisión
      <Input.TextArea rows={2} maxLength={320} value={note} disabled={busy} placeholder="Ej. Una pieza rota y dos en buen estado"
        onChange={e=>{describe(e.target.value);confirm(false);}}/>
    </label>
    <Checkbox checked={confirmed} disabled={busy} onChange={e=>confirm(e.target.checked)}>Confirmo las cantidades y su efecto en inventario.</Checkbox>
    {error && <Alert type="error" message={error}/>}
  </Modal>;
}

function History({row}:{row:ReturnCase}) {
  return <details className="mr-history">
    <summary>Historial de revisiones ({row.history.length})</summary>
    {[...row.history].reverse().map(e=><div key={e.sequence}>
      <strong>{dateLabel(e.createdAt)} · Usuario {e.actorId}</strong>
      <p>{e.note}</p>
      {e.lines.map(l=><div key={l.id}>
        {row.parts.find(p=>p.id===l.id)?.name || l.id} · {l.accepted} aptas · {l.damaged} dañadas · {l.missing} sin retorno
      </div>)}
      {!!e.kits.length && <small>Kits repuestos · {e.kits.join(', ')}</small>}
    </div>)}
  </details>;
}

export default function MeliReturns({initial,open,refreshStock}:Props) {
  const board=useChannel<ReturnBoard>({action:'board'},api);
  const [filter,select]=useState(initial?'all':'open');
  const [search,query]=useState(initial??'');
  const [limit,more]=useState(10);
  const [selected,inspect]=useState<ReturnCase>();
  const data=board.data;
  if (!data) return board.status;
  const stage=(row:ReturnCase)=>!row.open?'closed':row.history.length?'partial':'new';
  const tabs=[['open','Pendientes'],['new','Sin revisar'],['partial','Parciales'],['closed','Cerradas'],['all','Todas']];
  const match=(row:ReturnCase,key:string)=>key==='all' || (key==='open'?row.open:stage(row)===key);
  const visible=data.orders.filter(o=>match(o,filter) && [o.id,o.shipmentId,...o.parts.flatMap(p=>[p.name,p.sku,p.id])]
    .join(' ').toLowerCase().includes(search.trim().toLowerCase().replace(/^#/,'')));
  function reload() {inspect(undefined);board.refresh();}
  function saved(result:Result) {
    message.success('Revisión guardada · '+result.restocked+' unidades repuestas · '+result.pending+' pendientes');
    if (result.reviewKits) message.warning('Revisa los kits que no se repusieron en el historial de la orden.',8);
    select(result.pending?'partial':'closed');
    more(10);
    reload();
    void refreshStock();
  }
  return <div className="meli-control mr-returns">
    <div className="mc-heading">
      <div><h2>Devoluciones</h2><small>Recepción física de órdenes canceladas o reembolsadas con descuento de inventario.</small></div>
      <Button icon={<ReloadOutlined/>} onClick={reload}>Actualizar historial</Button>
    </div>
    <div className="md-stats mr-filters" role="group" aria-label="Estado de devolución">
      {tabs.map(([key,label])=><button key={key} type="button" data-stage={key} aria-pressed={filter===key}
        onClick={()=>{select(key);more(10);}}><small>{label}</small><b>{data.orders.filter(o=>match(o,key)).length}</b></button>)}
    </div>
    {!!data.omitted && <Alert showIcon type="warning" message="Hay órdenes que no se pudieron verificar para esta cuenta."/>}
    <div className="mc-heading"><Input allowClear aria-label="Buscar devoluciones" placeholder="Orden, envío, SKU o repuesto" value={search}
      onChange={e=>{query(e.target.value);more(10);}}/><small>{visible.length} órdenes · Solo las piezas aptas vuelven al stock</small></div>
    {visible.slice(0,limit).map(row=><section className="mr-card" key={row.id}>
      <div className="mc-heading">
        <div><div className="mc-actions"><h3>Orden #{row.id}</h3>
          <Tag color={!row.open?'green':row.history.length?'blue':'gold'}>{!row.open?'Cerrada':row.history.length?'Parcial':'Sin revisar'}</Tag></div>
          <small>{row.status==='cancelled'?'Cancelada':row.status==='refunded'?'Reembolsada':row.status}
            {row.shipmentId?' · Envío #'+row.shipmentId:''}{row.kitCount?' · Kits '+row.kitCount:''}</small></div>
        <div className="mc-actions"><Button onClick={()=>open(row.id)}>Ver orden</Button>
          {row.open && !row.blocked && <Button type="primary" icon={<InboxOutlined/>} onClick={()=>inspect(row)}>Inspeccionar</Button>}</div>
      </div>
      {row.blocked && <Alert type="warning" message={row.blocked} showIcon/>}
      {row.parts.map(p=><div key={p.id} className="mr-part">
        <div><b>{p.name}</b><small>{p.sku || p.id} · Salida original {p.quantity}</small></div>
        <span><small>Repuestas</small><b className="mc-positive">{p.accepted}</b></span>
        <span><small>Dañadas</small><b>{p.damaged}</b></span>
        <span><small>Sin retorno</small><b>{p.missing}</b></span>
        <span><small>Pendientes</small><b>{p.pending}</b></span>
      </div>)}
      {!!row.unrestoredKits &&
        <Alert type="warning" showIcon message={'Kits sin reponer · '+row.unrestoredKits+'. Comprueba la composición y las piezas disponibles.'}/>}
      {!!row.history.length && <History row={row}/>}
    </section>)}
    {!visible.length && <div className="mc-empty">No hay devoluciones para este filtro. Consulta los reembolsos de pago en Órdenes.</div>}
    {visible.length>limit && <Button onClick={()=>more(limit+10)}>Mostrar más · {limit} de {visible.length}</Button>}
    {selected && <Inspection row={selected} sellerId={data.sellerId} close={()=>inspect(undefined)} saved={saved}/>}
  </div>;
}
