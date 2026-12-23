'use client';

import { useState } from 'react';
import { Alert, Button, Input, Popconfirm, Tag, message } from 'antd';
import { ReloadOutlined, SendOutlined } from '@ant-design/icons';
import type { Reputation } from '@/lib/meli/client';
import { publicText } from '@/lib/meli/editorial';
import { percent } from './MeliPerformance';
import { CompatibilityPanel } from './MeliSheets';
import { channel, dateLabel, Pager, useChannel } from './channelTools';

type Question = { id:string; title?:string; itemId:string; text:string; answer?:string; date:string; stock?:number };

const medal:Record<string,string> = {gold:'Oro',platinum:'Platino',silver:'Plata'};
function periodName(value?:string) {
  if (!value) return 'Sin período';
  return value==='historic' ? 'Histórico' : value.replace(/^(\d+)_days$/,'$1 días');
}

function ReputationCard() {
  const {data,status,refresh,loading} = useChannel<Reputation>({action:'reputation'});
  const level = data?.level_id;
  const levels:Record<string,string> = {'5_green':'Verde','4_light_green':'Verde claro','3_yellow':'Amarillo','2_orange':'Naranja','1_red':'Rojo'};
  return <section>
    <div className="mc-heading">
      <h3>Reputación del vendedor</h3>
      <Button onClick={refresh} loading={loading} icon={<ReloadOutlined/>}>Actualizar</Button>
    </div>
    {status}
    {data && <>
      <div className="mg-rank">
        <b>{level ? levels[level] || level : 'Sin nivel asignado'}</b>
        {data.power_seller_status && <Tag color="blue">MercadoLíder · {medal[data.power_seller_status] ?? data.power_seller_status}</Tag>}
        <span>{data.transactions?.completed ?? '—'} ventas completadas · {periodName(data.transactions?.period)}</span>
      </div>
      <div className="mg-facts">
        {Object.entries({sales:'Ventas',claims:'Reclamos',delayed_handling_time:'Despachos tardíos',cancellations:'Cancelaciones'}).map(([id,label])=>{
          const m = data.metrics?.[id];
          return <div key={id}><small>{label}</small>
            <b>{id==='sales' ? m?.value ?? '—' : percent(m?.rate == null ? null : m.rate*100)}</b>
            <small>{periodName(m?.period)}{id!=='sales' && m?.value!=null?' · '+m.value+(m.value===1?' caso':' casos'):''}</small>
          </div>;
        })}
      </div>
      <p>Indicadores informados por MeLi. Cada métrica conserva su propio período. Un guion indica que no se recibió el dato.</p>
    </>}
  </section>;
}

export default function MeliService() {
  const [status,setStatus] = useState('UNANSWERED');
  const [offset,page] = useState(0);
  const {data,loading,status:notice,refresh} = useChannel<{total:number;questions:Question[]}>({action:'questions',status,offset});
  const [drafts,setDrafts] = useState<Record<string,string>>({});
  const [busy,work] = useState('');
  const [fit,showFit] = useState('');
  const [sent,remember] = useState<string[]>([]);
  const [error,fail] = useState('');
  const pending = status==='UNANSWERED';
  function change(id:string,text:string) { setDrafts(prev=>({...prev,[id]:text})); }
  async function send(question:Question) {
    if (busy || sent.includes(question.id)) return;
    work(question.id);fail('');
    try {
      await channel({action:'answer',questionId:question.id,itemId:question.itemId,text:drafts[question.id],confirm:true});
      remember(list=>[...list,question.id]); change(question.id,'');
      message.success('Respuesta enviada a MeLi.');
      if (data?.questions.length===1 && offset) page(offset-10); else refresh();
    } catch (e) { fail((e as Error).message); }
    finally { work(''); }
  }
  return <div className="meli-control mg-area">
    <ReputationCard/>
    <section>
      <div className="mc-heading"><h2>Preguntas de compradores</h2>
        <Button icon={<ReloadOutlined/>} loading={loading} disabled={!!busy} onClick={refresh}>Actualizar preguntas</Button>
      </div>
      <div className="mc-switch" role="group" aria-label="Estado de preguntas">
        {['UNANSWERED','ANSWERED'].map((s,i)=><button key={s} aria-pressed={status===s} disabled={!!busy} onClick={()=>{
          setStatus(s);page(0);showFit('');fail('');
        }}>{i?'Respondidas':'Pendientes'}{status===s && data?' ('+data.total+')':''}</button>)}
      </div>
      {notice}
      {error && <Alert type="error" showIcon message={error}/>}
      {data && !data.questions.length && <div className="mc-empty">{pending?'No hay preguntas pendientes.':'No hay respuestas en esta página.'}</div>}
      {data?.questions.map(q=>{
        const text = drafts[q.id] ?? '';
        const hours = Math.floor((Date.now()-Date.parse(q.date))/3600000);
        return <article className="mg-question" key={q.id}>
          <div className="mc-heading">
            <b>{q.title || q.itemId}</b><small>{dateLabel(q.date)} {pending && hours>=1 && <Tag color={hours>=24?'red':'orange'}>{hours} h en espera</Tag>}</small>
          </div>
          <small>{q.itemId} · Pregunta #{q.id}{q.stock!=null?' · Stock local '+q.stock:''}</small>
          <p className="mg-copy">{q.text}</p>
          {pending && !sent.includes(q.id) ? <>
            <div className="mc-actions">
              <Button size="small" disabled={!!text || !!busy} onClick={()=>change(q.id,'Hola, gracias por tu consulta. ¿Nos confirmas la marca, el modelo, el año y el cilindraje de tu moto para verificar la referencia?')}>Pedir datos de la moto</Button>
              <Button size="small" onClick={()=>showFit(fit===q.id?'':q.id)}>{fit===q.id?'Ocultar compatibilidades':'Ver compatibilidades'}</Button>
            </div>
            {fit===q.id && <CompatibilityPanel itemId={q.itemId}/>}
            <Input.TextArea aria-label={'Respuesta a '+q.id} placeholder="Escribe tu respuesta sin datos de contacto" value={text}
              onChange={e=>change(q.id,e.target.value)} rows={3} disabled={!!busy} maxLength={2000}/>
            <div className="mc-heading">
              <small>{text.length}/2000 · {publicText(text)?'La respuesta será pública.':'Retira los enlaces o datos de contacto.'}</small>
              <Popconfirm title="¿Publicar esta respuesta en MeLi?" description={'Pregunta #'+q.id+' · '+q.itemId}
                okText="Publicar" cancelText="Volver" onConfirm={()=>send(q)}>
                <Button type="primary" icon={<SendOutlined/>} loading={busy===q.id} disabled={!!busy || !text.trim() || !publicText(text)}>Responder</Button>
              </Popconfirm>
            </div>
          </> : <div className="mg-callout mg-copy">{q.answer || 'Respuesta enviada'}</div>}
        </article>;
      })}
      {data && <Pager offset={offset} count={data.questions.length} total={data.total} onChange={page}/>}
    </section>
  </div>;
}
