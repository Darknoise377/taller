'use client';

import { useRef,useState } from 'react';
import { Alert,Button,Checkbox,Input,InputNumber,Modal,Select,Tag } from 'antd';
import { DownloadOutlined,ReloadOutlined,UploadOutlined } from '@ant-design/icons';
import { bogotaDay } from '@/lib/meli/dispatch';
import { batchLimit,compare,currency,hundredths,periodRows,settlementTotals,states,validDate,validRef,
  type SettlementBoard,type SettlementChange,type SettlementRow } from '@/lib/meli/settlements';
import { readableName } from '@/lib/catalog/partName';
import { dayName } from '@/lib/panel/period';
import { plural } from '../../ui/charts';
import { channel,useChannel } from './channelTools';
import { downloadSettlements,readSettlements } from './settlementWorkbook';
import MeliDifferences,{ SettlementHistory } from './MeliDifferences';
import { difference } from '@/lib/meli/differences';
import MeliReleases from './MeliReleases';
import SaleSheet from './SaleSheet';
import type { MeliConfig } from '../types';
import { message } from './notify';

const endpoint='/api/admin/meli/settlements';
type Draft={row:SettlementRow;voided:boolean}|{changes:SettlementChange[]};
const sales=(count:number)=>plural(count,'venta','ventas');
/** «2026-12-23» as «23 de diciembre». */
const written=(day:string)=>dayName(Date.parse(day+'T12:00:00Z'));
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
      message.success(voided?'Pago quitado.':result.saved===1?'Pago anotado.':result.saved+' pagos anotados.');
      saved();
    } catch(e) {fail((e as Error).message);}
    finally {work(false);}
  }
  return <Modal open width={660} className="mr-inspect ms-dialog" title={!row?'Revisar '+plural(changes.length,'pago','pagos'):
    (voided?'Quitar el pago':row.credit?'Corregir el pago':'Anotar el pago')+' de la venta '+row.id}
    onCancel={close} onOk={submit} okText={voided?'Quitar el pago':'Guardar'} cancelText="Cancelar" maskClosable={false}
    closable={!busy} keyboard={!busy} confirmLoading={busy} cancelButtonProps={{disabled:busy}} okButtonProps={{disabled:!ready,danger:voided}}>
    {row && (voided?<Alert showIcon type="warning" message={'Se quita el pago '+row.credit?.reference+' por '+currency(row.credit?.amount??null)+'. Queda en el historial y no se mueve dinero.'}/>:
      <>
        <div className="ms-fields">
          <label>Cuánto te pagaron<InputNumber prefix="$" value={money} controls={false} changeOnBlur={false}
            disabled={busy} onChange={v=>{setMoney(v);confirm(false);}}/></label>
          <label>Qué día te llegó<input type="date" min={row.time===null?undefined:bogotaDay(row.time)} max={bogotaDay(board.now)}
            disabled={busy} value={day} onChange={e=>{setDay(e.target.value);confirm(false);}}/></label>
          <label>Comprobante<Input maxLength={80} placeholder="Ej. MP-5021" value={ref} disabled={busy}
            onChange={e=>{setRef(e.target.value);confirm(false);}}/></label>
        </div>
        <small>Escribe lo que te llegó por toda la venta. Cada comprobante se usa una sola vez y va sin espacios.</small>
        {reference && !validRef(reference) && <Alert type="error" message="El comprobante empieza con una letra o un número. Puede llevar letras, números, punto, barra y guion."/>}
        {duplicate && <Alert type="error" message="Ese comprobante ya está en otra venta."/>}
        {day && !validDate(day,row.time,board.now) && <Alert type="error" message="El pago no puede ser de antes de la venta ni de después de hoy."/>}
        {money!==null && amount===null && <Alert type="error" message="Revisa el valor. Lleva dos decimales como máximo."/>}
        <div className="mr-preview"><span>Debías recibir {currency(row.expected)}</span>
          <strong>Diferencia {amount!==null && row.expected!==null?currency(amount-row.expected):'—'}</strong></div>
      </>)}
    {!row && <div className="ms-batch">{changes.map(c=><div key={c.id}>
      <b>Venta {c.id}</b><span>{c.credit!.reference}, del {written(c.credit!.credited)}</span>
      <span>Debías recibir {currency(c.expected)} y recibiste {currency(c.credit!.amount)}</span>
      <strong>Diferencia {currency(c.credit!.amount-c.expected!)}</strong></div>)}</div>}
    <label>De dónde sale el dato<Input.TextArea rows={2} value={note} disabled={busy} maxLength={240}
      placeholder="Ej. Extracto de diciembre" onChange={e=>{describe(e.target.value);confirm(false);}}/></label>
    <Checkbox checked={confirmed} disabled={busy} onChange={e=>confirm(e.target.checked)}>
      Revisé los valores. Solo se anota aquí, no se mueve dinero.</Checkbox>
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
    ['pending','Sin anotar',currency(totals.pendingAmount),'De '+sales(totals.pending)],
    ['matched','Completas',String(totals.matched),'De '+sales(totals.compared)+' con pago anotado'],
    ['short','Te pagaron menos',currency(totals.short),'Lo que falta'],
    ['extra','Te pagaron de más',currency(totals.extra),'Lo que sobra'],
  ];
  async function fileTask(task:()=>Promise<void>,key:string) {
    work(key);report([]);
    try {await task();} catch(e) {report([(e as Error).message]);} finally {work('');}
  }
  return <div className="meli-control ms-area">
    <div className="mc-heading">
      <div><h2>Lo que Mercado Libre te pagó</h2><small>Por fecha de venta, {sales(rows.length)}</small></div>
      <div className="mc-actions">
        <Button className="ml-connect" disabled={!!busy} onClick={()=>showReleases(true)}>Traer de Mercado Pago</Button>
        <Button icon={<ReloadOutlined/>} disabled={!!busy} onClick={()=>{report([]);board.refresh();}}>Actualizar</Button>
        <Button icon={<DownloadOutlined/>} loading={busy==='export'} disabled={!visible.length || !!busy}
          onClick={()=>fileTask(()=>downloadSettlements(data.sellerId,visible),'export')}>Descargar en Excel</Button>
        <Button type="primary" icon={<UploadOutlined/>} disabled={!!busy} loading={busy==='import'}
          onClick={()=>picker.current?.click()}>Cargar el Excel</Button>
        <input type="file" hidden ref={picker} accept=".xlsx" onChange={e=>{
          const file=e.target.files?.[0];e.target.value='';
          if (!file) return;
          void fileTask(async()=>{
            if (file.size>3000000) throw Error('El archivo pesa más de 3 MB.');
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
      <div><small>Debías recibir</small><b>{totals.compared?currency(totals.expected):'—'}</b></div>
      <div><small>Recibiste</small><b>{totals.compared?currency(totals.credited):'—'}</b></div>
      <div><small>Diferencia</small><b>{totals.compared?currency(totals.credited-totals.expected):'—'}</b></div>
      <span>{totals.compared?'Compara '+sales(totals.compared)+' con pago anotado':'Aún no hay pagos anotados en estas fechas'}</span>
    </div>
    {!!data.omitted && <Alert type="warning" showIcon message="Hay ventas que no se pueden comparar porque les falta la cuenta, el estado o el envío."/>}
    {!!totals.unverified && <Alert type="warning" showIcon message={totals.unverified===1?'Una venta no se compara porque le falta un dato.':totals.unverified+' ventas no se comparan porque les falta un dato.'}
      action={<Button onClick={()=>choose('unknowns')}>{totals.unverified===1?'Verla':'Verlas'}</Button>}/>}
    <details className="ms-help"><summary>Cómo compararlos y llenar el Excel</summary>
      <p>Debías recibir lo vendido menos la comisión y el envío que confirmó Mercado Libre. Si te llegó menos, mira en tu extracto si hubo una retención o un ajuste.</p>
      <p>Descarga el Excel y llena solo las celdas verdes: cuánto te pagaron, la fecha, por ejemplo 2026-12-23, y el comprobante. Caben {batchLimit} pagos nuevos por archivo. Antes de guardar ves la lista completa. Un pago ya anotado se corrige aquí, venta por venta.</p>
    </details>
    {!!errors.length && <Alert type="error" showIcon message={'No se guardó nada. Hay '+plural(errors.length,'cosa','cosas')+' por corregir.'}
      description={errors.slice(0,8).map((s,i)=><div key={i}>{s}</div>)}/>}
    <section>
      <div className="mc-heading">
        <Input allowClear value={query} aria-label="Buscar pagos" placeholder="Repuesto, venta o comprobante"
          onChange={e=>{search(e.target.value);more(12);}}/>
        <Select aria-label="Cómo está el pago" value={filter} onChange={choose} options={[
          {value:'all',label:'Todas'},{value:'unknowns',label:'Sin comparar'},
          ...Object.entries(states).map(([value,label])=>({value,label}))]}/>
        <small>{sales(visible.length)}</small>
      </div>
      {visible.slice(0,limit).map(row=>{
        const {state,delta}=compare(row);
        const diff=difference(row);
        return <article className="ms-order" key={row.id}>
          <div className="ms-main">
            <div><button type="button" onClick={()=>open(row.id)}>{readableName(row.title)}</button>
              <small>{row.time===null?'Venta ':dayName(row.time)+', venta '}{row.id}</small></div>
            <Tag color={colors[state]}>{states[state]}</Tag>
          </div>
          <div className="ms-values">
            <div><small>Debías recibir</small><b>{row.expected===null?'—':currency(row.expected)}</b></div>
            <div><small>Recibiste</small><b>{row.credit?currency(row.credit.amount):'—'}</b></div>
            <div><small>Diferencia</small><b className={state==='short'?'mc-negative':state==='matched'?'mc-positive':''}>{delta===null?'—':currency(delta)}</b></div>
            <div className="mc-actions">
              {row.expected!==null && <Button onClick={()=>edit({row,voided:false})}>{row.credit?'Corregir':'Anotar el pago'}</Button>}
              {row.credit && <Button danger onClick={()=>edit({row,voided:true})}>Quitar</Button>}
            </div>
          </div>
          <details className="ms-formula"><summary>De dónde sale</summary>
            <div><span>Vendido <b>{currency(row.gross)}</b></span>
              <span>Comisión <b>{currency(row.fee)}</b></span>
              <span>Envío <b>{currency(row.freight)}</b></span>
              <span>Debías recibir <b>{currency(row.expected)}</b></span></div>
          </details>
          {row.reason && <small>{row.reason}</small>}
          {row.credit && row.expected!==null && row.history.at(-1)?.expected!==row.expected &&
            <small className="mc-negative">Lo que debías recibir cambió después de anotar el pago. Mira el historial.</small>}
          {row.credit && <small>Comprobante {row.credit.reference}, del {written(row.credit.credited)}</small>}
          {diff && <div className="mc-heading">
            <small>{diff.remaining===null?'Falta un dato para comparar':diff.remaining===0?'Diferencia explicada':'Falta explicar '+currency(diff.remaining)}</small>
            <Button size="small" onClick={()=>navigate('differences',row.id)}>Ver la diferencia</Button>
          </div>}
          <SettlementHistory row={row}/>
        </article>;
      })}
      {!visible.length && <div className="mc-empty">{rows.length?'Nada coincide con lo que elegiste.':'No hay ventas en estas fechas.'}</div>}
      {visible.length>limit && <Button onClick={()=>more(limit+12)}>Mostrar más</Button>}
    </section>
    {draft && <Reconcile board={data} draft={draft} close={()=>edit(undefined)} saved={()=>{edit(undefined);choose('all');search('');board.refresh();}}/>}
    {orderId && <SaleSheet config={config} id={orderId} onClose={()=>open(null)}/>}
  </div>;
}
