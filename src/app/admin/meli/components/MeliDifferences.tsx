'use client';

import { useState } from 'react';
import { Alert,Button,Checkbox,Input,InputNumber,Modal,Select,Tag } from 'antd';
import { DownloadOutlined,PlusOutlined,ReloadOutlined } from '@ant-design/icons';
import { currency,hundredths,type SettlementRow } from '@/lib/meli/settlements';
import { currentEvidence,differenceRows,differenceTotals,eventLabel,evidenceKeys,fitsDifference,
  reasons,reasonKeys,reportFields,stages,sumReasons,type Difference,type Reason } from '@/lib/meli/differences';
import { readableName } from '@/lib/catalog/partName';
import { dayName } from '@/lib/panel/period';
import { plural } from '../../ui/charts';
import { channel,lineDate } from './channelTools';
import { downloadDifferences } from './differenceWorkbook';
import { message } from './notify';

const api='/api/admin/meli/settlements';
const colors={open:'gold',partial:'blue',resolved:'green',blocked:'default',changed:'orange'};
const amount=(n:number|null)=>n===null?'—':currency(n);

export function SettlementHistory({row}:{row:SettlementRow}) {
  if (!row.history.length) return null;
  return <details className="mr-history"><summary>Historial ({row.version})</summary>
    {[...row.history].reverse().map((e,i)=><div key={i}>
      <b>{lineDate(e.at)}, {e.actor}. {eventLabel(e)}</b>
      <div>{e.credit?'Pago '+e.credit.reference+' del '+dayName(Date.parse(e.credit.credited+'T12:00:00Z'))+', '+currency(e.credit.amount):'Pago quitado'}. Debías recibir {currency(e.expected)}.</div>
      {e.evidence && <div>Según el reporte: {evidenceKeys.filter(k=>e.evidence?.[k]!==undefined)
        .map(k=>reportFields[k]+' '+currency(e.evidence![k]!)).join(', ')}</div>}
      {e.explanation?.lines.map(l=><div key={l.reason}>{reasons[l.reason]} {currency(l.amount)}</div>)}
      <div>{e.note}</div>
    </div>)}
  </details>;
}

function ReportCharges({row}:{row:SettlementRow}) {
  const evidence=currentEvidence(row);
  if (!evidence) return null;
  return <div className="mx-source"><strong>Lo que dice Mercado Pago</strong>
    <div>{evidenceKeys.filter(k=>evidence[k]!==undefined).map(k=>
      <span key={k}>{reportFields[k]} <b>{currency(evidence[k]!)}</b></span>)}</div>
    <small>Son los valores del reporte original. Mira qué parte ya está en la comisión o en el envío.</small>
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
      message.success(reopen?'La diferencia quedó otra vez sin explicar.':explained===delta?'Diferencia explicada.':'Guardamos lo que llevas explicado.');
      saved();
    } catch(e) {fail((e as Error).message+' Cierra y actualiza antes de repetir.');}
    finally {work(false);}
  }
  return <Modal open width={740} className="mr-inspect mx-dialog" title={(reopen?'Borrar la explicación':'Explicar la diferencia')+' de la venta '+row.id}
    maskClosable={false} keyboard={!busy} closable={!busy} onCancel={close} onOk={submit}
    cancelText="Cancelar" cancelButtonProps={{disabled:busy}} okText={reopen?'Borrar la explicación':'Guardar'}
    okButtonProps={{disabled:!ready,danger:reopen}} confirmLoading={busy}>
    <div className="mx-balances">
      <span>Debías recibir<b>{amount(row.expected)}</b></span><span>Recibiste<b>{currency(row.credit!.amount)}</b></span>
      <span>Diferencia<b>{amount(delta)}</b></span>
    </div>
    {reopen?<Alert showIcon type="warning" message="Toda la diferencia queda otra vez sin explicar. Lo anterior se conserva en el historial."/>:<>
      <ReportCharges row={row}/>
      <p>Anota solo lo que puedas comprobar. Lo que guardes reemplaza la explicación anterior.</p>
      <div className="mx-edit">
        {parts.map((part,i)=><div className="mx-inputs" key={i}>
          <label>Qué fue<Select placeholder="Elige una" value={part.reason} disabled={busy}
            options={reasonKeys.map(value=>({value,label:reasons[value],disabled:parts.some((p,n)=>n!==i && p.reason===value)}))}
            onChange={reason=>patch(i,{reason})}/></label>
          <label>Suma o resta<Select value={part.sign} disabled={busy} options={[{value:-1,label:'Resta'},{value:1,label:'Suma'}]}
            onChange={sign=>patch(i,{sign})}/></label>
          <label>Cuánto<InputNumber prefix="$" value={part.value} min={0} disabled={busy} changeOnBlur={false}
            controls={false} placeholder="0" onChange={value=>patch(i,{value})}/></label>
          {parts.length>1 && <Button type="text" danger disabled={busy} onClick={()=>update(parts.filter((_,n)=>n!==i))}>Quitar</Button>}
        </div>)}
      </div>
      {parts.length<reasonKeys.length && <Button type="dashed" icon={<PlusOutlined/>} disabled={busy}
        onClick={()=>update([...parts,{value:null,sign}])}>Añadir otra</Button>}
      <div className="mr-preview" aria-live="polite"><span>Explicado {invalid?'—':currency(explained)}</span>
        <strong>Falta explicar {invalid?'—':currency(delta!-explained)}</strong></div>
      {invalid?<small>Elige qué fue y escribe un valor mayor que cero.</small>:
        !fitsDifference(delta!,lines)?<Alert type="warning" message="Lo que anotas no puede pasar de la diferencia ni ir en sentido contrario."/>:
        unchanged?<small>Cambia algo para poder guardar.</small>:null}
    </>}
    <label>Cómo lo sabes<Input.TextArea value={note} rows={2} maxLength={240} disabled={busy}
      placeholder="Ej. Extracto del 18 de diciembre, movimiento 4021" onChange={e=>{setNote(e.target.value);confirm(false);}}/></label>
    <Checkbox checked={confirmed} disabled={busy} onChange={e=>confirm(e.target.checked)}>Lo revisé. Ni el pago ni la venta cambian.</Checkbox>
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
    ['short','Te pagaron menos, sin explicar',currency(totals.short)],
    ['extra','Te pagaron de más, sin explicar',currency(totals.extra)],
    ['resolved','Explicadas',String(totals.resolved)],
    ['blocked','Falta un dato',String(totals.blocked)],
  ];
  function choose(key:string) {select(key);more(12);}
  const visible=differences.filter(d=>(filter==='all' || d.stage===filter ||
    filter==='short' && (d.remaining??0)<0 || filter==='extra' && (d.remaining??0)>0) &&
    [d.row.id,d.row.credit?.reference,d.row.title,...d.lines.map(l=>reasons[l.reason])]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase().replace(/^#/,'')));
  async function download() {
    work(true);
    try {await downloadDifferences(visible);} catch {message.error('No se pudo preparar el Excel. Intenta otra vez.');}
    finally {work(false);}
  }
  return <div className="meli-control mx-area">
    <div className="mc-heading">
      <div><h2>Diferencias en los pagos</h2><small>Por fecha de venta, {plural(differences.length,'diferencia','diferencias')}</small></div>
      <div className="mc-actions"><Button icon={<ReloadOutlined/>} onClick={refresh}>Actualizar</Button>
        <Button type="primary" icon={<DownloadOutlined/>} loading={busy} disabled={!visible.length} onClick={download}>Descargar en Excel</Button></div>
    </div>
    <div className="mc-metrics">{tabs.map(([key,title,value])=><button type="button" key={key} data-state={key}
      aria-pressed={filter===key} onClick={()=>choose(filter===key?'all':key)}><span>{title}</span><strong>{value}</strong></button>)}</div>
    <div className="mx-band"><div><small>Ya explicado</small><b>{currency(totals.explained)}</b></div>
      <span>Suma lo explicado en cada venta, sin restar lo que sobró en unas de lo que faltó en otras.</span>
      <strong>{totals.pending} por explicar</strong>
    </div>
    {!!omitted && <Alert type="warning" showIcon message="Hay ventas que no se pueden comparar porque les falta la cuenta, el estado o el envío."/>}
    <section>
      <div className="mc-heading">
        <Input allowClear aria-label="Buscar diferencias" placeholder="Venta, comprobante o motivo" value={query}
          onChange={e=>{search(e.target.value);more(12);}}/>
        <Select aria-label="Filtrar diferencias" value={filter} onChange={choose} options={[
          {value:'all',label:'Todas'},{value:'short',label:'Te pagaron menos'},{value:'extra',label:'Te pagaron de más'},
          ...Object.entries(stages).map(([value,label])=>({value,label}))]}/>
        <small>{visible.length} de {differences.length}</small>
      </div>
      {visible.slice(0,limit).map(d=>{
        const {row}=d;
        return <article key={row.id} className="mx-order">
          <div className="mc-heading">
            <div><b>{readableName(row.title)}</b><small>Venta {row.id}, pago {row.credit!.reference}</small></div>
            <Tag color={colors[d.stage]}>{stages[d.stage]}</Tag>
          </div>
          <div className="mx-balances">
            <span>Diferencia<b>{amount(d.delta)}</b></span>
            <span>Explicado<b>{d.delta===null?'—':currency(d.explained)}</b></span>
            <span>Falta explicar<b className={d.remaining===0?'mc-positive':(d.remaining??0)<0?'mc-negative':''}>{amount(d.remaining)}</b></span>
          </div>
          {d.stage==='changed' && <Alert type="warning" message="El pago o la venta cambió. Mira en el historial lo que habías explicado."/>}
          {d.stage==='blocked' && <Alert type="warning" message={row.reason || 'Falta un dato de la venta para poder explicarla.'}/>}
          {!!d.lines.length && <div className="mc-actions">{d.lines.map(l=><Tag key={l.reason}>{reasons[l.reason]} {currency(l.amount)}</Tag>)}</div>}
          <ReportCharges row={row}/>
          <div className="mc-heading">
            <SettlementHistory row={row}/>
            <div className="mc-actions">
              <Button onClick={()=>goToCredit(row.id)}>Ver el pago</Button>
              {!!d.lines.length && <Button onClick={()=>edit({item:d,reopen:true})}>Borrar la explicación</Button>}
              {d.delta!==null && <Button type="primary" onClick={()=>edit({item:d,reopen:false})}>{d.lines.length?'Corregir':'Explicar'}</Button>}
            </div>
          </div>
        </article>;
      })}
      {!visible.length && <div className="mc-empty">{differences.length?'Nada coincide con lo que elegiste.':'No hay diferencias en estas fechas. Los pagos sin anotar están en «Lo que te pagaron».'}</div>}
      {visible.length>limit && <Button onClick={()=>more(limit+12)}>Mostrar más, van {limit} de {visible.length}</Button>}
    </section>
    {draft && <Explain {...draft} sellerId={sellerId} close={()=>edit(undefined)} saved={()=>{edit(undefined);choose('all');search('');refresh();}}/>}
  </div>;
}
