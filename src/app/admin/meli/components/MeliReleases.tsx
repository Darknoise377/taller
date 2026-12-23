'use client';

import { useState } from 'react';
import { Alert,Button,Checkbox,Input,Modal,Tag,message } from 'antd';
import { ArrowLeftOutlined,ReloadOutlined,FileSearchOutlined } from '@ant-design/icons';
import { channel,dateLabel,useChannel } from './channelTools';
import { reportPage,type ReleaseReport,type ReleaseList,type ReleasePreview } from '@/lib/meli/releases';
import { batchLimit,currency } from '@/lib/meli/settlements';
import { bogotaDay } from '@/lib/meli/dispatch';

const api='/api/admin/meli/settlements';
const range=(r:ReleaseReport)=>bogotaDay(Date.parse(r.start))+' al '+bogotaDay(Date.parse(r.end));
const labels={all:'Todos',match:'Coinciden',difference:'Diferencias',existing:'Registrados',review:'Por revisar'};
const rowLabels={match:'Coincide',difference:'Diferencia',existing:'Registrado',review:'Por revisar'};
const colors={match:'green',difference:'orange',existing:'blue',review:'red'};
type Props={sellerId:string;close:()=>void;saved:()=>void};

function Review({sellerId,report,offset,close,saved}:Props & {report:ReleaseReport;offset:number}) {
  const preview=useChannel<ReleasePreview>({action:'releases',sellerId,reportId:report.id,offset},api);
  const [selected,choose]=useState<string[]>([]);
  const [filter,select]=useState<keyof typeof labels>('all');
  const [query,search]=useState('');
  const [limit,more]=useState(15);
  const [confirming,confirm]=useState(false);
  const [saving,work]=useState(false);
  const [error,fail]=useState('');
  const data=preview.data;
  function refresh() {choose([]);fail('');preview.refresh();}
  const rows=data?.rows??[];
  const visible=rows.filter(r=>(filter==='all'||r.state===filter) && [r.source,r.id].join(' ').includes(query.trim().replace(/^#/,'')));
  const matches=visible.filter(r=>r.state==='match').slice(0,batchLimit).map(r=>r.source);
  const changes=rows.flatMap(r=>r.change && selected.includes(r.source)?[r.change]:[]);
  const sum=changes.reduce((n,c)=>n+c.credit!.amount,0);
  const differences=changes.filter(c=>c.expected!==c.credit!.amount).length;
  async function save() {
    if (!changes.length || saving || !confirming) return;
    work(true);
    try {
      const result=await channel<{saved:number}>({action:'save',sellerId,origin:'mercadopago',reportId:report.id,
        offset,changes,confirm:true,note:'Revisión de abonos en Mercado Pago'},undefined,api);
      message.success('Cobros guardados · '+result.saved);
      saved();
    } catch(e) {fail((e as Error).message);confirm(false);choose([]);}
    finally {work(false);}
  }

  return <div className="meli-control ml-releases">
    <div className="mc-heading">
      <Button icon={<ArrowLeftOutlined/>} onClick={close}>Otros reportes</Button>
      <Button icon={<ReloadOutlined/>} onClick={refresh} disabled={preview.loading}>Volver a consultar</Button>
    </div>
    <div className="ml-band">
      <div><small>Mercado Pago · Liberaciones #{report.id}</small><h2>{range(report)}</h2></div>
      <span>Fechas de liberación en Bogotá · Las ventas pueden ser anteriores</span>
    </div>
    {preview.status}
    {data && <>
      <div className="md-stats ml-tabs" role="group" aria-label="Filtrar movimientos">
        {(Object.keys(labels) as (keyof typeof labels)[]).map(key=><button key={key} type="button" data-stage={key}
          aria-pressed={key===filter} onClick={()=>{select(key);more(15);}}>
          <small>{labels[key]}</small><b>{key==='all'?rows.length:rows.filter(r=>r.state===key).length}</b></button>)}
      </div>
      <div className="ml-caption">{data.unlinked} movimientos sin vínculo con órdenes importadas · {data.ignored} filas de saldo u otros conceptos omitidas</div>
      {error && <Alert type="error" message={error} showIcon action={<Button onClick={refresh}>Actualizar</Button>}/>}
      <section>
        <div className="mc-heading">
          <Input allowClear aria-label="Buscar orden o pago" placeholder="Orden o ID de pago" value={query}
            onChange={e=>{search(e.target.value);more(15);}}/>
          <div className="mc-actions">
            <Button disabled={!matches.length || !!error} onClick={()=>choose(matches)}>Solo coincidencias ({matches.length})</Button>
            <Button disabled={!selected.length} onClick={()=>choose([])}>Limpiar</Button>
          </div>
        </div>
        <small>Selecciona hasta {batchLimit} cobros. «Solo coincidencias» reemplaza la selección por las coincidencias del filtro. Revisa cada diferencia antes de incluirla.</small>
        <div className="ml-total">
          <div aria-live="polite"><b>{currency(sum)}</b><small>{changes.length} seleccionados · {differences} con diferencia</small></div>
          <Button type="primary" disabled={!changes.length || !!error} onClick={()=>confirm(true)}>Revisar selección</Button>
        </div>
        {visible.slice(0,limit).map(r=><article key={r.source} className="ml-move">
          <div>
            <div className="mc-actions">
              {r.change && <Checkbox checked={selected.includes(r.source)} aria-label={'Incluir pago '+r.source}
                disabled={!!error || (selected.length>=batchLimit && !selected.includes(r.source))}
                onChange={e=>choose(e.target.checked?[...selected,r.source]:selected.filter(s=>s!==r.source))}/>}
              <b>{r.id?'Orden #'+r.id:'Varias órdenes'}</b><Tag color={colors[r.state]}>{rowLabels[r.state]}</Tag>
            </div>
            <small>Pago {r.source} · {r.day??'Fecha sin verificar'}</small>
            {(r.state==='review' || r.state==='difference') && <div className="ml-warning">{r.reason}</div>}
          </div>
          <div><small>Esperado</small><b>{r.expected===null?'—':currency(r.expected)}</b></div>
          <div><small>Crédito</small><b>{r.amount===null?'—':currency(r.amount)}</b></div>
          <div><small>Diferencia</small><b className={r.state==='difference'?'mc-negative':''}>{r.state!=='review' && r.amount!==null && r.expected!==null?currency(r.amount-r.expected):'—'}</b></div>
        </article>)}
        {!visible.length && <div className="mc-empty">{rows.length?'Sin resultados para el filtro.':'No se encontraron pagos vinculados. Verifica las órdenes importadas y el período del reporte.'}</div>}
        {visible.length>limit && <Button onClick={()=>more(limit+15)}>Mostrar más · {limit} de {visible.length}</Button>}
      </section>
    </>}
    <Modal className="mr-inspect" title="Confirmar cobros de Mercado Pago" open={confirming} maskClosable={false}
      onCancel={()=>confirm(false)} onOk={save} confirmLoading={saving} closable={!saving} keyboard={!saving}
      cancelButtonProps={{disabled:saving}} okText="Guardar cobros" cancelText="Volver">
      <div><b>{currency(sum)} · {changes.length} cobros</b><p>Incluye toda la selección, aunque cambies de filtro. Solo se modifica la conciliación interna.</p></div>
      {!!differences && <Alert type="warning" showIcon message={'Cobros con diferencia · '+differences}/>}
      <div className="ms-batch">{changes.map(c=><div key={c.id}>
        <strong>Orden #{c.id} · {currency(c.credit!.amount)}</strong>
        <span>{c.credit!.reference} · {c.credit!.credited}</span>
        <span>Esperado {currency(c.expected)} · Diferencia {currency(c.credit!.amount-c.expected!)}</span>
      </div>)}</div>
    </Modal>
  </div>;
}

export default function MeliReleases({sellerId,close,saved}:Props) {
  const [offset,page]=useState(0);
  const [report,pick]=useState<ReleaseReport>();
  const list=useChannel<ReleaseList>({action:'releases',sellerId,offset},api);
  if (report) return <Review sellerId={sellerId} report={report} offset={offset} close={()=>pick(undefined)} saved={saved}/>;
  return <div className="meli-control ml-releases">
    <div className="mc-heading">
      <Button icon={<ArrowLeftOutlined/>} onClick={close}>Volver a cobros</Button>
      <Button icon={<ReloadOutlined/>} disabled={list.loading} onClick={list.refresh}>Actualizar lista</Button>
    </div>
    <div className="ml-band"><div><small>Mercado Pago · Cuenta {sellerId}</small><h2>Reportes de liberaciones</h2></div>
      <span>Consulta de movimientos en COP · Solo lectura</span></div>
    {list.status}
    {list.data && !list.data.configured && <Alert showIcon type="info" message="Conexión con Mercado Pago pendiente"
      description="Configura MELI_MP_ACCESS_TOKEN en el servidor con acceso a los reportes del vendedor. Puedes seguir registrando cobros manualmente o por Excel."/>}
    {list.data?.configured && <section>
      <h3>Selecciona un reporte</h3>
      <p>Elige un período por fecha de liberación. Verás los pagos que se pueden vincular a tus ventas antes de guardar.</p>
      {list.data.reports.map(r=><div className="mc-line" key={r.id}>
        <div><b>{range(r)}</b><small>#{r.id} · Generado el {dateLabel(r.created)}</small></div>
        <Button icon={<FileSearchOutlined/>} onClick={()=>pick(r)}>Comparar pagos</Button>
      </div>)}
      {!list.data.reports.length && <div className="mc-empty">No hay reportes CSV disponibles en esta página. Genera un reporte de Liberaciones en Mercado Pago y actualiza la lista.</div>}
      {(offset>0 || list.data.more) && <div className="mc-heading">
        <Button disabled={!offset} onClick={()=>page(offset-reportPage)}>Anterior</Button>
        <span>Página {1+offset/reportPage}</span>
        <Button disabled={!list.data.more} onClick={()=>page(offset+reportPage)}>Siguiente</Button>
      </div>}
    </section>}
  </div>;
}
