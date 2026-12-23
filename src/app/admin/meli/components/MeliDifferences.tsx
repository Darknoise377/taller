'use client';

import { useState } from 'react';
import { Alert,Button,Checkbox,Input,InputNumber,Modal,Select,Tag,message } from 'antd';
import { DownloadOutlined,PlusOutlined,ReloadOutlined } from '@ant-design/icons';
import { currency,hundredths,type SettlementRow } from '@/lib/meli/settlements';
import { currentEvidence,differenceRows,differenceTotals,eventLabel,evidenceKeys,fitsDifference,
  reasons,reasonKeys,reportFields,stages,sumReasons,type Difference,type Reason } from '@/lib/meli/differences';
import { channel,dateLabel } from './channelTools';
import { downloadDifferences } from './differenceWorkbook';

const api='/api/admin/meli/settlements';
const colors={open:'gold',partial:'blue',resolved:'green',blocked:'default',changed:'orange'};
const amount=(n:number|null)=>n===null?'—':currency(n);

export function SettlementHistory({row}:{row:SettlementRow}) {
  if (!row.history.length) return null;
  return <details className="mr-history"><summary>Historial ({row.version})</summary>
    {[...row.history].reverse().map((e,i)=><div key={i}>
      <b>{dateLabel(e.at)} · {e.actor} · {eventLabel(e)}</b>
      <div>{e.credit?e.credit.reference+' · '+e.credit.credited+' · '+currency(e.credit.amount):'Registro anulado'} · Neto al registrar {currency(e.expected)}</div>
      {e.evidence && <div>Reporte original · {evidenceKeys.filter(k=>e.evidence?.[k]!==undefined)
        .map(k=>reportFields[k]+' '+currency(e.evidence![k]!)).join(' · ')}</div>}
      {e.explanation?.lines.map(l=><div key={l.reason}>{reasons[l.reason]} · {currency(l.amount)}</div>)}
      <div>{e.note}</div>
    </div>)}
  </details>;
}

function ReportCharges({row}:{row:SettlementRow}) {
  const evidence=currentEvidence(row);
  if (!evidence) return null;
  return <div className="mx-source"><strong>Datos de Mercado Pago</strong>
    <div>{evidenceKeys.filter(k=>evidence[k]!==undefined).map(k=>
      <span key={k}>{reportFields[k]} <b>{currency(evidence[k]!)}</b></span>)}</div>
    <small>Valores del archivo original. Verifica qué parte ya está incluida en la comisión o el flete.</small>
  </div>;
}

type Draft={reason?:Reason;sign:number;value:number|null};
type Selection={item:Difference;reopen:boolean};
function Explain({item,reopen,sellerId,close,saved}:Selection & {sellerId:string;close:()=>void;saved:()=>void}) {
  const {row,delta}=item;
  const sign=delta!==null && delta<0?-1:1;
  const [parts,setParts]=useState<Draft[]>(()=>item.lines.length?item.lines.map(l=>({reason:l.reason,sign:Math.sign(l.amount),value:Math.abs(l.amount)/100})):
    [{sign,value:null}]);
  const [note,setNote]=useState('');
  const [confirmed,confirm]=useState(false);
  const [busy,work]=useState(false);
  const [error,fail]=useState('');
  const lines=reopen?[]:parts.flatMap(p=>p.reason?[{reason:p.reason,amount:(hundredths(p.value)??0)*p.sign}]:[]);
  const explained=sumReasons(lines);
  const unchanged=lines.length===item.lines.length && lines.every(l=>item.lines.some(n=>n.reason===l.reason && n.amount===l.amount));
  const invalid=parts.some(p=>!p.reason || p.value===null || p.value<=0 || hundredths(p.value)===null);
  const valid=delta!==null && (reopen || (!invalid && !unchanged && fitsDifference(delta,lines)));
  const ready=valid && confirmed && note.trim().length>=4 && !error;
  function update(next:Draft[]) {setParts(next);confirm(false);}
  function patch(index:number,change:Partial<Draft>) {update(parts.map((p,i)=>i===index?{...p,...change}:p));}
  async function submit() {
    if (!ready || busy || !row.credit) return;
    work(true);
    try {
      await channel({action:'explain',sellerId,id:row.id,version:row.version,confirm:true,
        intent:reopen?'reopen':'explain',expected:row.expected,received:row.credit.amount,
        basis:{gross:row.gross,fee:row.fee,freight:row.freight},lines,note},undefined,api);
      message.success(reopen?'Diferencia reabierta':explained===delta?'Diferencia explicada':'Explicación parcial guardada');
      saved();
    } catch(e) {fail((e as Error).message+' Cierra y actualiza el historial antes de repetir.');}
    finally {work(false);}
  }
  return <Modal open width={740} className="mr-inspect mx-dialog" title={(reopen?'Reabrir diferencia':'Explicar diferencia')+' #'+row.id}
    maskClosable={false} keyboard={!busy} closable={!busy} onCancel={close} onOk={submit}
    cancelText="Cancelar" cancelButtonProps={{disabled:busy}} okText={reopen?'Reabrir':'Guardar explicación'}
    okButtonProps={{disabled:!ready,danger:reopen}} confirmLoading={busy}>
    <div className="mx-balances">
      <span>Esperado<b>{amount(row.expected)}</b></span><span>Recibido<b>{currency(row.credit!.amount)}</b></span>
      <span>Diferencia<b>{amount(delta)}</b></span>
    </div>
    {reopen?<Alert showIcon type="warning" message="Todo el importe volverá a quedar pendiente. El historial conservará el desglose anterior."/>:<>
      <ReportCharges row={row}/>
      <p>Registra solo los ajustes comprobados. Cada revisión reemplaza el desglose vigente de esta orden.</p>
      <div className="mx-edit">
        {parts.map((part,i)=><div className="mx-inputs" key={i}>
          <label>Concepto<Select placeholder="Elige el concepto" value={part.reason} disabled={busy}
            options={reasonKeys.map(value=>({value,label:reasons[value],disabled:parts.some((p,n)=>n!==i && p.reason===value)}))}
            onChange={reason=>patch(i,{reason})}/></label>
          <label>Efecto<Select value={part.sign} disabled={busy} options={[{value:-1,label:'Resta'},{value:1,label:'Suma'}]}
            onChange={sign=>patch(i,{sign})}/></label>
          <label>Importe COP<InputNumber value={part.value} min={0} disabled={busy} changeOnBlur={false}
            controls={false} placeholder="0,00" onChange={value=>patch(i,{value})}/></label>
          {parts.length>1 && <Button type="text" danger disabled={busy} onClick={()=>update(parts.filter((_,n)=>n!==i))}>Quitar</Button>}
        </div>)}
      </div>
      {parts.length<reasonKeys.length && <Button type="dashed" icon={<PlusOutlined/>} disabled={busy}
        onClick={()=>update([...parts,{value:null,sign}])}>Añadir concepto</Button>}
      <div className="mr-preview" aria-live="polite"><span>Explicado · {invalid?'—':currency(explained)}</span>
        <strong>Pendiente · {invalid?'—':currency(delta!-explained)}</strong></div>
      {invalid?<small>Elige cada concepto e ingresa un importe positivo de hasta dos decimales. El efecto indica si suma o resta.</small>:
        !fitsDifference(delta!,lines)?<Alert type="warning" message="La suma debe explicar parte o toda la diferencia, con el mismo signo y sin superarla."/>:
        unchanged?<small>Modifica el desglose para guardar otra revisión.</small>:null}
    </>}
    <label>Motivo y soporte<Input.TextArea value={note} rows={2} maxLength={240} disabled={busy}
      placeholder="Ej. Extracto del 18 de diciembre, movimiento 4021" onChange={e=>{setNote(e.target.value);confirm(false);}}/></label>
    <Checkbox checked={confirmed} disabled={busy} onChange={e=>confirm(e.target.checked)}>Confirmo la revisión. El cobro y la venta conservan sus valores.</Checkbox>
    {error && <Alert type="error" showIcon message={error}/>}
  </Modal>;
}

type Props={omitted:number;rows:SettlementRow[];sellerId:string;refresh:()=>void;goToCredit:(id:string)=>void;initial?:string};
export default function MeliDifferences({rows,omitted,sellerId,refresh,goToCredit,initial}:Props) {
  const [query,search]=useState(initial??'');
  const [filter,select]=useState('all');
  const [limit,more]=useState(12);
  const [draft,edit]=useState<Selection>();
  const [busy,work]=useState(false);
  const differences=differenceRows(rows);
  const totals=differenceTotals(differences);
  const tabs=[
    ['short','Faltante pendiente',currency(totals.short)],
    ['extra','Excedente pendiente',currency(totals.extra)],
    ['resolved','Explicadas',String(totals.resolved)],
    ['blocked','Sin base',String(totals.blocked)],
  ];
  function choose(key:string) {select(key);more(12);}
  const visible=differences.filter(d=>(filter==='all' || d.stage===filter ||
    filter==='short' && (d.remaining??0)<0 || filter==='extra' && (d.remaining??0)>0) &&
    [d.row.id,d.row.credit?.reference,d.row.title,...d.lines.map(l=>reasons[l.reason])]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase().replace(/^#/,'')));
  async function download() {
    work(true);
    try {await downloadDifferences(visible);} catch {message.error('No se pudo generar el archivo de diferencias.');}
    finally {work(false);}
  }
  return <div className="meli-control mx-area">
    <div className="mc-heading">
      <div><h2>Diferencias de cobro</h2><small>Por fecha de venta · Bogotá · COP</small></div>
      <div className="mc-actions"><Button icon={<ReloadOutlined/>} onClick={refresh}>Actualizar</Button>
        <Button type="primary" icon={<DownloadOutlined/>} loading={busy} disabled={!visible.length} onClick={download}>Excel ({visible.length})</Button></div>
    </div>
    <div className="mc-metrics">{tabs.map(([key,title,value])=><button type="button" key={key} data-state={key}
      aria-pressed={filter===key} onClick={()=>choose(filter===key?'all':key)}><span>{title}</span><strong>{value}</strong></button>)}</div>
    <div className="mx-band"><div><small>Importe explicado</small><b>{currency(totals.explained)}</b></div>
      <span>El total suma los importes explicados de cada orden sin compensar faltantes con excedentes.</span>
      <strong>{totals.pending} por resolver</strong>
    </div>
    {!!omitted && <Alert type="warning" showIcon message="Se omitieron órdenes sin vendedor, estado, moneda o envío verificable."/>}
    <section>
      <div className="mc-heading">
        <Input allowClear aria-label="Buscar diferencias" placeholder="Orden, comprobante o concepto" value={query}
          onChange={e=>{search(e.target.value);more(12);}}/>
        <Select aria-label="Filtrar diferencias" value={filter} onChange={choose} options={[
          {value:'all',label:'Todas'},{value:'short',label:'Faltante pendiente'},{value:'extra',label:'Excedente pendiente'},
          ...Object.entries(stages).map(([value,label])=>({value,label}))]}/>
        <small>{visible.length} de {differences.length}</small>
      </div>
      {visible.slice(0,limit).map(d=>{
        const {row}=d;
        return <article key={row.id} className="mx-order">
          <div className="mc-heading">
            <div><b>Orden #{row.id}</b><small>{row.credit!.reference} · {row.title}</small></div>
            <Tag color={colors[d.stage]}>{stages[d.stage]}</Tag>
          </div>
          <div className="mx-balances">
            <span>Diferencia<b>{amount(d.delta)}</b></span>
            <span>Explicado<b>{d.delta===null?'—':currency(d.explained)}</b></span>
            <span>Pendiente<b className={d.remaining===0?'mc-positive':(d.remaining??0)<0?'mc-negative':''}>{amount(d.remaining)}</b></span>
          </div>
          {d.stage==='changed' && <Alert type="warning" message="Cambió el cobro o su base. Revisa el desglose anterior en el historial."/>}
          {d.stage==='blocked' && <Alert type="warning" message={row.reason || 'Verifica la venta antes de explicar el saldo.'}/>}
          {!!d.lines.length && <div className="mc-actions">{d.lines.map(l=><Tag key={l.reason}>{reasons[l.reason]} · {currency(l.amount)}</Tag>)}</div>}
          <ReportCharges row={row}/>
          <div className="mc-heading">
            <SettlementHistory row={row}/>
            <div className="mc-actions">
              <Button onClick={()=>goToCredit(row.id)}>Ver cobro</Button>
              {!!d.lines.length && <Button onClick={()=>edit({item:d,reopen:true})}>Reabrir</Button>}
              {d.delta!==null && <Button type="primary" onClick={()=>edit({item:d,reopen:false})}>{d.lines.length?'Editar desglose':'Explicar'}</Button>}
            </div>
          </div>
        </article>;
      })}
      {!visible.length && <div className="mc-empty">{differences.length?'No hay diferencias para este filtro.':'Este período no tiene diferencias ni cobros sin base. Puedes revisar los cobros pendientes en Cobros.'}</div>}
      {visible.length>limit && <Button onClick={()=>more(limit+12)}>Mostrar más · {limit} de {visible.length}</Button>}
    </section>
    {draft && <Explain {...draft} sellerId={sellerId} close={()=>edit(undefined)} saved={()=>{edit(undefined);choose('all');search('');refresh();}}/>}
  </div>;
}
