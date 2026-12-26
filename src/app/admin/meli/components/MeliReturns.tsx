'use client';

import { useState } from 'react';
import { Alert, Button, Checkbox, Input, InputNumber, Modal, Tag } from 'antd';
import { ReloadOutlined, InboxOutlined } from '@ant-design/icons';
import type { ReceiptLine, ReturnBoard, ReturnCase } from '@/lib/meli/returns';
import { channel, lineDate, useChannel } from './channelTools';
import { message } from './notify';
import { readableName } from '@/lib/catalog/partName';
import { plural } from '../../ui/charts';

const api='/api/admin/meli/returns';
const fields=[['accepted','Buenas'],['damaged','Dañadas'],['missing','No vuelven']] as const;
const units=(count:number)=>plural(count,'unidad','unidades');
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
    } catch(e) {fail((e as Error).message+' Cierra y actualiza antes de repetir.');}
    finally {work(false);}
  }
  return <Modal open title="Anotar lo que volvió" width={780} className="mr-inspect"
    maskClosable={false} keyboard={!busy} closable={!busy} onCancel={close} onOk={save} confirmLoading={busy}
    cancelButtonProps={{disabled:busy}} okButtonProps={{disabled:!valid}} okText="Guardar" cancelText="Cancelar">
    <p>Escribe solo lo que ya revisaste. Deja en 0 lo que todavía no llega.</p>
    <div className="mr-scroll">
      {parts.map((part,i)=><div className="mr-inputs" key={part.id}>
        <div><b>{readableName(part.name)}</b><small>Por recibir {part.pending}</small>
          {!part.available && <small>Ese repuesto ya no está en la tienda</small>}</div>
        {fields.map(([key,label])=><label key={key}>{label}
          <InputNumber aria-label={label+' de '+readableName(part.name)} value={values[i][key]} min={0} step={1} changeOnBlur={false}
            disabled={busy || key==='accepted' && !part.available} status={sum(values[i])>part.pending?'error':undefined}
            onChange={value=>{confirm(false);setValues(current=>current.map((l,n)=>n===i?{...l,[key]:value??0}:l));}}/>
        </label>)}
      </div>)}
    </div>
    {invalid?<Alert type="error" showIcon message="No puede volver más de lo que salió de cada repuesto."/>:
      <div className="mr-preview" aria-live="polite">
        <span><b>{units(accepted)}</b> {accepted===1?'vuelve':'vuelven'} a la tienda</span><span>{damaged+missing} dañadas o perdidas</span>
        <span>{pending(row)-total} por recibir</span>
      </div>}
    <p>Las dañadas y las que no vuelven no se suman a la tienda. Usa «No vuelven» solo cuando ya sea seguro.</p>
    {!!row.kitCount && <p>Un combo vuelve a sumarse solo si todas sus piezas llegaron buenas.</p>}
    <label>Qué encontraste
      <Input.TextArea rows={2} maxLength={320} value={note} disabled={busy} placeholder="Por ejemplo: una pieza rota y dos buenas"
        onChange={e=>{describe(e.target.value);confirm(false);}}/>
    </label>
    <Checkbox checked={confirmed} disabled={busy} onChange={e=>confirm(e.target.checked)}>Conté las unidades y son las que escribí.</Checkbox>
    {error && <Alert type="error" message={error}/>}
  </Modal>;
}

function History({row}:{row:ReturnCase}) {
  return <details className="mr-history">
    <summary>Lo que ya se anotó ({row.history.length})</summary>
    {[...row.history].reverse().map(e=><div key={e.sequence}>
      <strong>{lineDate(e.createdAt)}</strong>
      <p>{e.note}</p>
      {e.lines.map(l=><div key={l.id}>
        {readableName(row.parts.find(p=>p.id===l.id)?.name || 'Un repuesto que ya no está')}: {l.accepted} buenas, {l.damaged} dañadas y {l.missing} que no vuelven
      </div>)}
      {!!e.kits.length && <small>{e.kits.length===1?'Un combo volvió a sumarse':e.kits.length+' combos volvieron a sumarse'}</small>}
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
  const tabs=[['open','Por recibir'],['new','Sin revisar'],['partial','Falta una parte'],['closed','Terminadas'],['all','Todas']];
  const match=(row:ReturnCase,key:string)=>key==='all' || (key==='open'?row.open:stage(row)===key);
  const visible=data.orders.filter(o=>match(o,filter) && [o.id,o.shipmentId,...o.parts.flatMap(p=>[p.name,p.sku,p.id])]
    .join(' ').toLowerCase().includes(search.trim().toLowerCase().replace(/^#/,'')));
  function reload() {inspect(undefined);board.refresh();}
  function saved(result:Result) {
    message.success((result.restocked?units(result.restocked)+(result.restocked===1?' volvió':' volvieron')+' a la tienda.':'Guardado. Ninguna unidad volvió a la tienda.')+
      (result.pending?' Faltan '+result.pending+' por recibir.':''));
    if (result.reviewKits) message.warning('Hay combos que no volvieron a sumarse. Revisa sus unidades en Combos.',8);
    select(result.pending?'partial':'closed');
    more(10);
    reload();
    void refreshStock();
  }
  return <div className="meli-control mr-returns">
    <div className="mc-heading">
      <div><h2>Devoluciones</h2><small>Ventas que se cancelaron después de descontar las unidades. Anota lo que volvió.</small></div>
      <Button icon={<ReloadOutlined/>} onClick={reload}>Actualizar</Button>
    </div>
    <div className="md-stats mr-filters" role="group" aria-label="Qué devoluciones ver">
      {tabs.map(([key,label])=><button key={key} type="button" data-stage={key} aria-pressed={filter===key}
        onClick={()=>{select(key);more(10);}}><small>{label}</small><b>{data.orders.filter(o=>match(o,key)).length}</b></button>)}
    </div>
    {!!data.omitted && <Alert showIcon type="warning" message="Hay ventas que no se pudieron leer de esta cuenta."/>}
    <div className="mc-heading"><Input allowClear aria-label="Buscar devoluciones" placeholder="Repuesto, venta o envío" value={search}
      onChange={e=>{query(e.target.value);more(10);}}/>{!!visible.length && <small>{plural(visible.length,'devolución','devoluciones')}</small>}</div>
    {visible.slice(0,limit).map(row=><section className="mr-card" key={row.id}>
      <div className="mc-heading">
        <div><div className="mc-actions"><h3>{row.parts.map(p=>readableName(p.name)).join(', ') || 'Venta '+row.id}</h3>
          <Tag color={!row.open?'green':row.history.length?'blue':'gold'}>{!row.open?'Terminada':row.history.length?'Falta una parte':'Sin revisar'}</Tag></div>
          <small>{row.status==='cancelled'?'Venta cancelada':row.status==='refunded'?'Se devolvió el dinero':'Venta'}, número {row.id}
            {row.kitCount?', iba en '+plural(row.kitCount,'combo','combos'):''}</small></div>
        <div className="mc-actions"><Button onClick={()=>open(row.id)}>Ver la venta</Button>
          {row.open && !row.blocked && <Button type="primary" icon={<InboxOutlined/>} onClick={()=>inspect(row)}>Anotar lo que volvió</Button>}</div>
      </div>
      {row.blocked && <Alert type="warning" message={row.blocked} showIcon/>}
      {row.parts.map(p=><div key={p.id} className="mr-part">
        <div><b>{readableName(p.name)}</b><small>{p.quantity===1?'Salió':'Salieron'} {units(p.quantity)}</small></div>
        <span><small>Buenas</small><b className="mc-positive">{p.accepted}</b></span>
        <span><small>Dañadas</small><b>{p.damaged}</b></span>
        <span><small>No vuelven</small><b>{p.missing}</b></span>
        <span><small>Por recibir</small><b>{p.pending}</b></span>
      </div>)}
      {!!row.unrestoredKits &&
        <Alert type="warning" showIcon message={plural(row.unrestoredKits,'combo no volvió','combos no volvieron')+' a sumarse. Revisa sus unidades en Combos.'}/>}
      {!!row.history.length && <History row={row}/>}
    </section>)}
    {!visible.length && <div className="mc-empty">{data.orders.length?'No hay devoluciones aquí.':'No hay devoluciones. Si se cancela una venta que ya descontó unidades, sale aquí para que anotes lo que vuelva.'}</div>}
    {visible.length>limit && <Button onClick={()=>more(limit+10)}>Mostrar más, van {limit} de {visible.length}</Button>}
    {selected && <Inspection row={selected} sellerId={data.sellerId} close={()=>inspect(undefined)} saved={saved}/>}
  </div>;
}
