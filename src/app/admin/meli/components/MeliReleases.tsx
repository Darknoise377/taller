'use client';

import { useState } from 'react';
import { Alert,Button,Checkbox,Input,Modal,Tag } from 'antd';
import { ArrowLeftOutlined,ReloadOutlined,FileSearchOutlined } from '@ant-design/icons';
import { channel,dateLabel,useChannel } from './channelTools';
import { reportPage,type ReleaseReport,type ReleaseList,type ReleasePreview } from '@/lib/meli/releases';
import { batchLimit,currency } from '@/lib/meli/settlements';
import { dayName, daysName } from '@/lib/panel/period';
import { plural } from '../../ui/charts';
import { message } from './notify';

const api='/api/admin/meli/settlements';
const range=(r:ReleaseReport)=>daysName(Date.parse(r.start),Date.parse(r.end));
const labels={all:'Todos',match:'Coinciden',difference:'Con diferencia',existing:'Ya anotados',review:'Por revisar'};
const rowLabels={match:'Coincide',difference:'Con diferencia',existing:'Ya anotado',review:'Por revisar'};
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
        offset,changes,confirm:true,note:'Tomado del reporte de Mercado Pago'},undefined,api);
      message.success(result.saved===1?'Pago anotado.':result.saved+' pagos anotados.');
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
      <div><small>Reporte {report.id} de Mercado Pago</small><h2>{range(report)}</h2></div>
      <span>Son los días en que quedó disponible el dinero. Las ventas pueden ser de antes.</span>
    </div>
    {preview.status}
    {data && <>
      <div className="md-stats ml-tabs" role="group" aria-label="Filtrar movimientos">
        {(Object.keys(labels) as (keyof typeof labels)[]).map(key=><button key={key} type="button" data-stage={key}
          aria-pressed={key===filter} onClick={()=>{select(key);more(15);}}>
          <small>{labels[key]}</small><b>{key==='all'?rows.length:rows.filter(r=>r.state===key).length}</b></button>)}
      </div>
      <div className="ml-caption">{plural(data.unlinked,'movimiento no es','movimientos no son')} de tus ventas y {plural(data.ignored,'fila es','filas son')} de saldos u otras cosas.</div>
      {error && <Alert type="error" message={error} showIcon action={<Button onClick={refresh}>Actualizar</Button>}/>}
      <section>
        <div className="mc-heading">
          <Input allowClear aria-label="Buscar venta o pago" placeholder="Número de la venta o del pago" value={query}
            onChange={e=>{search(e.target.value);more(15);}}/>
          <div className="mc-actions">
            <Button disabled={!matches.length || !!error} onClick={()=>choose(matches)}>Marcar los que coinciden ({matches.length})</Button>
            <Button disabled={!selected.length} onClick={()=>choose([])}>Quitar las marcas</Button>
          </div>
        </div>
        <small>Puedes marcar hasta {batchLimit}. Mira cada diferencia antes de incluirla.</small>
        <div className="ml-total">
          <div aria-live="polite"><b>{currency(sum)}</b><small>{plural(changes.length,'pago marcado','pagos marcados')}{differences>0 && `, ${differences} con diferencia`}</small></div>
          <Button type="primary" disabled={!changes.length || !!error} onClick={()=>confirm(true)}>Revisar los marcados</Button>
        </div>
        {visible.slice(0,limit).map(r=><article key={r.source} className="ml-move">
          <div>
            <div className="mc-actions">
              {r.change && <Checkbox checked={selected.includes(r.source)} aria-label={'Incluir pago '+r.source}
                disabled={!!error || (selected.length>=batchLimit && !selected.includes(r.source))}
                onChange={e=>choose(e.target.checked?[...selected,r.source]:selected.filter(s=>s!==r.source))}/>}
              <b>{r.id?'Venta '+r.id:'Varias ventas'}</b><Tag color={colors[r.state]}>{rowLabels[r.state]}</Tag>
            </div>
            <small>Pago {r.source}{r.day?', '+dayName(Date.parse(r.day+'T12:00:00Z')):', sin fecha clara'}</small>
            {(r.state==='review' || r.state==='difference') && <div className="ml-warning">{r.reason}</div>}
          </div>
          <div><small>Debías recibir</small><b>{r.expected===null?'—':currency(r.expected)}</b></div>
          <div><small>Te pagaron</small><b>{r.amount===null?'—':currency(r.amount)}</b></div>
          <div><small>Diferencia</small><b className={r.state==='difference'?'mc-negative':''}>{r.state!=='review' && r.amount!==null && r.expected!==null?currency(r.amount-r.expected):'—'}</b></div>
        </article>)}
        {!visible.length && <div className="mc-empty">{rows.length?'Nada coincide con lo que buscas.':'Este reporte no trae pagos de tus ventas. Revisa sus fechas.'}</div>}
        {visible.length>limit && <Button onClick={()=>more(limit+15)}>Mostrar más, van {limit} de {visible.length}</Button>}
      </section>
    </>}
    <Modal className="mr-inspect" title="Anotar estos pagos" open={confirming} maskClosable={false}
      onCancel={()=>confirm(false)} onOk={save} confirmLoading={saving} closable={!saving} keyboard={!saving}
      cancelButtonProps={{disabled:saving}} okText="Anotarlos" cancelText="Volver">
      <div><b>{currency(sum)} en {plural(changes.length,'pago','pagos')}</b><p>Entran todos los marcados, aunque no se vean ahora. Solo se anota aquí, no se mueve dinero.</p></div>
      {!!differences && <Alert type="warning" showIcon message={plural(differences,'pago no es','pagos no son')+' lo que debías recibir.'}/>}
      <div className="ms-batch">{changes.map(c=><div key={c.id}>
        <strong>Venta {c.id}, {currency(c.credit!.amount)}</strong>
        <span>{c.credit!.reference}, del {dayName(Date.parse(c.credit!.credited+'T12:00:00Z'))}</span>
        <span>Debías recibir {currency(c.expected)}. Diferencia {currency(c.credit!.amount-c.expected!)}</span>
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
      <Button icon={<ArrowLeftOutlined/>} onClick={close}>Volver a los pagos</Button>
      <Button icon={<ReloadOutlined/>} disabled={list.loading} onClick={list.refresh}>Actualizar lista</Button>
    </div>
    <div className="ml-band"><div><small>Cuenta {sellerId}</small><h2>Reportes de Mercado Pago</h2></div>
      <span>Solo se leen. No se mueve dinero.</span></div>
    {list.status}
    {list.data && !list.data.configured && <Alert showIcon type="info" message="Falta conectar Mercado Pago"
      description="Para traer los pagos solos hay que guardar en Vercel la llave de tu cuenta de Mercado Pago, con el nombre MELI_MP_ACCESS_TOKEN. Mientras tanto puedes anotarlos a mano o con el Excel."/>}
    {list.data?.configured && <section>
      <h3>Elige un reporte</h3>
      <p>Cada uno cubre los días en que quedó disponible el dinero. Antes de guardar verás qué pagos son de tus ventas.</p>
      {list.data.reports.map(r=><div className="mc-line" key={r.id}>
        <div><b>{range(r)}</b><small>Reporte {r.id}, hecho {dateLabel(r.created)}</small></div>
        <Button icon={<FileSearchOutlined/>} onClick={()=>pick(r)}>Comparar los pagos</Button>
      </div>)}
      {!list.data.reports.length && <div className="mc-empty">Aquí no hay reportes. Genera uno de Liberaciones en Mercado Pago y actualiza la lista.</div>}
      {(offset>0 || list.data.more) && <div className="mc-heading">
        <Button disabled={!offset} onClick={()=>page(offset-reportPage)}>Anterior</Button>
        <span>Página {1+offset/reportPage}</span>
        <Button disabled={!list.data.more} onClick={()=>page(offset+reportPage)}>Siguiente</Button>
      </div>}
    </section>}
  </div>;
}
