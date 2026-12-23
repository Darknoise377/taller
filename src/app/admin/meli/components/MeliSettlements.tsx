'use client';

import { useRef,useState } from 'react';
import { Alert,Button,Checkbox,Input,InputNumber,Modal,Select,Tag,message } from 'antd';
import { DownloadOutlined,ReloadOutlined,UploadOutlined } from '@ant-design/icons';
import { bogotaDay } from '@/lib/meli/dispatch';
import { batchLimit,compare,currency,hundredths,periodRows,settlementTotals,states,validDate,validRef,
  type SettlementBoard,type SettlementChange,type SettlementRow } from '@/lib/meli/settlements';
import { channel,useChannel } from './channelTools';
import { downloadSettlements,readSettlements } from './settlementWorkbook';
import MeliDifferences,{ SettlementHistory } from './MeliDifferences';
import { difference } from '@/lib/meli/differences';
import MeliReleases from './MeliReleases';
import MeliOrderDetailModal from './MeliOrderDetailModal';
import type { MeliConfig } from '../types';

const endpoint='/api/admin/meli/settlements';
type Draft={row:SettlementRow;voided:boolean}|{changes:SettlementChange[]};
const ordersLabel=(count:number)=>count===1?'1 orden':count+' órdenes';
const colors={pending:'gold',matched:'green',short:'red',extra:'blue',unknown:'default',review:'orange'};

function Reconcile({draft,board,close,saved}:{draft:Draft;board:SettlementBoard;close:()=>void;saved:()=>void}) {
  const row='row' in draft?draft.row:null;
  const voided='voided' in draft && draft.voided;
  const [money,setMoney]=useState<number|null>(row?.credit?row.credit.amount/100:null);
  const [day,setDay]=useState(row?.credit?.credited??'');
  const [ref,setRef]=useState(row?.credit?.reference??'');
  const [note,describe]=useState('');
  const [confirmed,confirm]=useState(false);
  const [busy,work]=useState(false);
  const [error,fail]=useState('');
  const amount=hundredths(money);
  const reference=ref.trim().toUpperCase();
  const credit=voided || amount===null?null:{reference,amount,credited:day};
  const duplicate=!!row && !voided && board.orders.some(r=>r.id!==row.id && r.credit?.reference===reference);
  const valid=voided || !row || (!!credit && !duplicate && validRef(reference) && validDate(day,row.time,board.now) &&
    !(row.credit?.reference===reference && row.credit.amount===amount && row.credit.credited===day));
  const changes='changes' in draft?draft.changes:[{id:draft.row.id,version:draft.row.version,expected:draft.row.expected,credit}];
  const ready=valid && !error && confirmed && note.trim().length>=4;
  async function submit() {
    if (!ready || busy) return;
    work(true);
    try {
      const result=await channel<{saved:number}>({action:'save',origin:row?'manual':'excel',sellerId:board.sellerId,
        changes,note,confirm:true},undefined,endpoint);
      message.success(voided?'Registro anulado':'Cobros guardados · '+result.saved);
      saved();
    } catch(e) {fail((e as Error).message);}
    finally {work(false);}
  }
  return <Modal open width={660} className="mr-inspect ms-dialog" title={!row?'Revisar '+changes.length+(changes.length===1?' cobro':' cobros'):
    (voided?'Anular registro':row.credit?'Corregir cobro':'Registrar cobro')+' #'+row.id}
    onCancel={close} onOk={submit} okText={voided?'Anular registro':'Guardar'} cancelText="Cancelar" maskClosable={false}
    closable={!busy} keyboard={!busy} confirmLoading={busy} cancelButtonProps={{disabled:busy}} okButtonProps={{disabled:!ready,danger:voided}}>
    {row && (voided?<Alert showIcon type="warning" message={'Se retirará del reporte el cobro '+row.credit?.reference+' por '+currency(row.credit?.amount??null)+'. Se conservará el historial. No se mueve dinero.'}/>:
      <>
        <div className="ms-fields">
          <label>Recibido en COP<InputNumber value={money} controls={false} changeOnBlur={false}
            placeholder="Importe neto" disabled={busy} onChange={v=>{setMoney(v);confirm(false);}}/></label>
          <label>Fecha del abono<input type="date" min={row.time===null?undefined:bogotaDay(row.time)} max={bogotaDay(board.now)}
            disabled={busy} value={day} onChange={e=>{setDay(e.target.value);confirm(false);}}/></label>
          <label>Comprobante<Input maxLength={80} placeholder="Ej. MP-5021" value={ref} disabled={busy}
            onChange={e=>{setRef(e.target.value);confirm(false);}}/></label>
        </div>
        <small>Registra el neto total de la orden, con máximo dos decimales. Usa una referencia única de 2 a 80 caracteres sin espacios.</small>
        {reference && !validRef(reference) && <Alert type="error" message="Comienza con una letra o número. Admite letras A-Z, números, punto, barra, guion y guion bajo."/>}
        {duplicate && <Alert type="error" message="Este comprobante ya se usó en otra orden."/>}
        {day && !validDate(day,row.time,board.now) && <Alert type="error" message="La fecha debe estar entre la venta y hoy en Bogotá."/>}
        {money!==null && amount===null && <Alert type="error" message="Verifica el importe y los decimales."/>}
        <div className="mr-preview"><span>Esperado · {currency(row.expected)}</span>
          <strong>Diferencia · {amount!==null && row.expected!==null?currency(amount-row.expected):'—'}</strong></div>
      </>)}
    {!row && <div className="ms-batch">{changes.map(c=><div key={c.id}>
      <b>#{c.id}</b><span>{c.credit?.reference} · {c.credit?.credited}</span>
      <span>Esperado {currency(c.expected)} · Recibido {currency(c.credit!.amount)}</span>
      <strong>Diferencia {currency(c.credit!.amount-c.expected!)}</strong></div>)}</div>}
    <label>Motivo o fuente del registro<Input.TextArea rows={2} value={note} disabled={busy} maxLength={240}
      placeholder="Ej. Extracto de diciembre" onChange={e=>{describe(e.target.value);confirm(false);}}/></label>
    <Checkbox checked={confirmed} disabled={busy} onChange={e=>confirm(e.target.checked)}>
      Revisé los importes y confirmo el registro interno.</Checkbox>
    {error && <Alert type="error" showIcon message={error}/>}
  </Modal>;
}

export default function MeliSettlements({days,config,releases,showReleases,differences,focusId,navigate}:{
  differences:boolean;focusId?:string;navigate:(view:'credits'|'differences',id?:string)=>void;
  days:number;config:MeliConfig|null;releases:boolean;showReleases:(value:boolean)=>void;
}) {
  const board=useChannel<SettlementBoard>({action:'board'},endpoint);
  const [filter,select]=useState('all');
  const [query,search]=useState('');
  const [limit,more]=useState(12);
  const [draft,edit]=useState<Draft>();
  const [orderId,open]=useState<string|null>(null);
  const [busy,work]=useState('');
  const [errors,report]=useState<string[]>([]);
  const picker=useRef<HTMLInputElement>(null);
  const data=board.data;
  if (!data) return board.status;
  if (releases) return <MeliReleases sellerId={data.sellerId} close={()=>showReleases(false)}
    saved={()=>{showReleases(false);chooseAfterImport();}}/>;
  function chooseAfterImport() {select('all');search('');more(12);report([]);board.refresh();}
  const rows=periodRows(data.orders,days,data.now);
  if (differences) return <MeliDifferences omitted={data.omitted} rows={rows} sellerId={data.sellerId} refresh={board.refresh} initial={focusId}
    goToCredit={id=>{search(id);select('all');more(12);navigate('credits');}}/>;
  const totals=settlementTotals(rows);
  const choose=(key:string)=>{select(key);more(12);};
  const visible=rows.filter(r=>(filter==='all' || compare(r).state===filter ||
    (filter==='unknowns' && r.expected===null)) && [r.id,r.credit?.reference,r.title].join(' ').toLowerCase()
      .includes(query.trim().toLowerCase().replace(/^#/,'')));
  const cards=[
    ['pending','Sin registrar',currency(totals.pendingAmount),ordersLabel(totals.pending)+' con neto'],
    ['matched','Coinciden',String(totals.matched),'de '+totals.compared+' en comparación'],
    ['short','Faltantes',currency(totals.short),'Recibido por debajo'],
    ['extra','Excedentes',currency(totals.extra),'Recibido por encima'],
  ];
  async function fileTask(task:()=>Promise<void>,key:string) {
    work(key);report([]);
    try {await task();} catch(e) {report([(e as Error).message]);} finally {work('');}
  }
  return <div className="meli-control ms-area">
    <div className="mc-heading">
      <div><h2>Conciliación de cobros</h2><small>Por fecha de venta · Bogotá · COP · {ordersLabel(rows.length)}</small></div>
      <div className="mc-actions">
        <Button className="ml-connect" disabled={!!busy} onClick={()=>showReleases(true)}>Mercado Pago</Button>
        <Button icon={<ReloadOutlined/>} disabled={!!busy} onClick={()=>{report([]);board.refresh();}}>Actualizar</Button>
        <Button icon={<DownloadOutlined/>} loading={busy==='export'} disabled={!visible.length || !!busy}
          onClick={()=>fileTask(()=>downloadSettlements(data.sellerId,visible),'export')}>Excel ({visible.length})</Button>
        <Button type="primary" icon={<UploadOutlined/>} disabled={!!busy} loading={busy==='import'}
          onClick={()=>picker.current?.click()}>Cargar cobros</Button>
        <input type="file" hidden ref={picker} accept=".xlsx" onChange={e=>{
          const file=e.target.files?.[0];e.target.value='';
          if (!file) return;
          void fileTask(async()=>{
            if (file.size>3000000) throw Error('El archivo supera los 3 MB.');
            const result=await readSettlements(await file.arrayBuffer(),data);
            if (result.errors.length) report(result.errors);
            else edit({changes:result.changes});
          },'import');
        }}/>
      </div>
    </div>
    <div className="mc-metrics">{cards.map(([key,label,value,detail])=><button type="button" data-state={key}
      key={key} aria-pressed={filter===key} onClick={()=>choose(key===filter?'all':key)}>
      <span>{label}</span><strong>{value}</strong><small>{detail}</small></button>)}</div>
    <div className="ms-summary">
      <div><small>Neto esperado</small><b>{totals.compared?currency(totals.expected):'—'}</b></div>
      <div><small>Recibido registrado</small><b>{totals.compared?currency(totals.credited):'—'}</b></div>
      <div><small>Diferencia neta</small><b>{totals.compared?currency(totals.credited-totals.expected):'—'}</b></div>
      <span>Solo {ordersLabel(totals.compared)} con ambos importes</span>
    </div>
    {!!data.omitted && <Alert type="warning" showIcon message="Se omitieron órdenes sin vendedor, estado, moneda o envío verificable."/>}
    {!!totals.unverified && <Alert type="warning" showIcon message={totals.unverified===1?'1 orden pendiente de verificar. Se excluye de la comparación.':totals.unverified+' órdenes pendientes de verificar. Se excluyen de la comparación.'}
      action={<Button onClick={()=>choose('unknowns')}>Revisar</Button>}/>}
    <details className="ms-help"><summary>Cómo comparar cobros y completar el Excel</summary>
      <p>El neto esperado resta comisión y flete confirmados al valor de la venta. La diferencia es lo recibido menos ese neto. Revisa posibles retenciones y ajustes en tu extracto.</p>
      <p>Descarga las filas filtradas y completa solo las celdas verdes con el total neto por orden, fecha AAAA-MM-DD y comprobante único como texto.
      Máximo {batchLimit} cobros nuevos por archivo. La vista previa incluye todas las filas nuevas del archivo, incluso fuera del filtro. Las correcciones se hacen por orden.</p>
    </details>
    {!!errors.length && <Alert type="error" showIcon message={'No se guardaron cambios · '+errors.length+' avisos'}
      description={errors.slice(0,8).map((s,i)=><div key={i}>{s}</div>)}/>}
    <section>
      <div className="mc-heading">
        <Input allowClear value={query} aria-label="Buscar cobros" placeholder="Orden, producto o comprobante"
          onChange={e=>{search(e.target.value);more(12);}}/>
        <Select aria-label="Estado del cobro" value={filter} onChange={choose} options={[
          {value:'all',label:'Todos'},{value:'unknowns',label:'Por verificar'},
          ...Object.entries(states).map(([value,label])=>({value,label}))]}/>
        <small>{visible.length===1?'1 resultado':visible.length+' resultados'}</small>
      </div>
      {visible.slice(0,limit).map(row=>{
        const {state,delta}=compare(row);
        const diff=difference(row);
        return <article className="ms-order" key={row.id}>
          <div className="ms-main">
            <div><button type="button" onClick={()=>open(row.id)}>Orden #{row.id}</button>
              <small>{row.time===null?'Sin fecha':bogotaDay(row.time)} · {row.title}</small></div>
            <Tag color={colors[state]}>{states[state]}</Tag>
          </div>
          <div className="ms-values">
            <div><small>Esperado</small><b>{row.expected===null?'—':currency(row.expected)}</b></div>
            <div><small>Recibido</small><b>{row.credit?currency(row.credit.amount):'—'}</b></div>
            <div><small>Diferencia</small><b className={state==='short'?'mc-negative':state==='matched'?'mc-positive':''}>{delta===null?'—':currency(delta)}</b></div>
            <div className="mc-actions">
              {row.expected!==null && <Button onClick={()=>edit({row,voided:false})}>{row.credit?'Corregir':'Registrar cobro'}</Button>}
              {row.credit && <Button danger onClick={()=>edit({row,voided:true})}>Anular</Button>}
            </div>
          </div>
          <details className="ms-formula"><summary>Desglose del neto</summary>
            <div><span>Venta bruta <b>{currency(row.gross)}</b></span>
              <span>Comisión <b>{currency(row.fee)}</b></span>
              <span>Flete del vendedor <b>{currency(row.freight)}</b></span>
              <span>Neto esperado <b>{currency(row.expected)}</b></span></div>
          </details>
          {row.reason && <small>{row.reason}</small>}
          {row.credit && row.expected!==null && row.history.at(-1)?.expected!==row.expected &&
            <small className="mc-negative">El neto cambió desde el último registro. Consulta el historial.</small>}
          {row.credit && <small>Comprobante {row.credit.reference} · Acreditado el {row.credit.credited}</small>}
          {diff && <div className="mc-heading">
            <small>{diff.remaining===null?'Sin base de comparación':diff.remaining===0?'Diferencia explicada':'Pendiente de explicar · '+currency(diff.remaining)}</small>
            <Button size="small" onClick={()=>navigate('differences',row.id)}>Ver diferencia</Button>
          </div>}
          <SettlementHistory row={row}/>
        </article>;
      })}
      {!visible.length && <div className="mc-empty">Sin cobros para este período y filtro.</div>}
      {visible.length>limit && <Button onClick={()=>more(limit+12)}>Mostrar más</Button>}
    </section>
    {draft && <Reconcile board={data} draft={draft} close={()=>edit(undefined)} saved={()=>{edit(undefined);choose('all');search('');board.refresh();}}/>}
    <MeliOrderDetailModal config={config} orderId={orderId} open={!!orderId} onClose={()=>open(null)}/>
  </div>;
}
