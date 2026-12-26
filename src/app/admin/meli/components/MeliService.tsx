'use client';

import { useState } from 'react';
import { Alert, Button, Input, Popconfirm, Tag } from 'antd';
import { ReloadOutlined, SendOutlined } from '@ant-design/icons';
import type { Reputation } from '@/lib/meli/client';
import { publicText } from '@/lib/meli/editorial';
import { readableName } from '@/lib/catalog/partName';
import { Choice } from '../../ui/kit';
import { plural } from '../../ui/charts';
import { percent } from './MeliPerformance';
import { CompatibilityPanel } from './MeliSheets';
import { channel, lineDate, Pager, useChannel } from './channelTools';
import { message } from './notify';

type Question = { id:string; title?:string; itemId:string; text:string; answer?:string; date:string; stock?:number };

const medal:Record<string,string> = {gold:'Oro',platinum:'Platino',silver:'Plata'};
/** «60_days» as «en los últimos 60 días». */
const inDays = (value?:string) => value==='historic' ? 'desde que vendes' : value?.replace(/^(\d+)[ _]days$/,'en los últimos $1 días') ?? '';

function ReputationCard() {
  const {data,status,refresh,loading} = useChannel<Reputation>({action:'reputation'});
  const level = data?.level_id;
  const levels:Record<string,string> = {'5_green':'Verde','4_light_green':'Verde claro','3_yellow':'Amarillo','2_orange':'Naranja','1_red':'Rojo'};
  return <section>
    <div className="mc-heading">
      <h2>Tu reputación</h2>
      <Button onClick={refresh} loading={loading} icon={<ReloadOutlined/>}>Actualizar</Button>
    </div>
    {status}
    {data && <>
      <div className="mg-rank">
        <b>{level ? levels[level] || level : 'Todavía sin color'}</b>
        {data.power_seller_status && <Tag color="blue">MercadoLíder {medal[data.power_seller_status] ?? ''}</Tag>}
        {data.transactions?.completed!=null && <span>{plural(data.transactions.completed,'venta completada','ventas completadas')} {inDays(data.transactions.period)}</span>}
      </div>
      <div className="mg-facts">
        {Object.entries({sales:'Ventas',claims:'Reclamos',delayed_handling_time:'Despachos tarde',cancellations:'Cancelaciones'}).map(([id,label])=>{
          const m = data.metrics?.[id];
          return <div key={id}><small>{label}</small>
            <b>{id==='sales' ? m?.value ?? '—' : percent(m?.rate == null ? null : m.rate*100)}</b>
            <small>{[id!=='sales' && m?.value!=null && plural(m.value,'caso','casos'),inDays(m?.period)].filter(Boolean).join(' ')}</small>
          </div>;
        })}
      </div>
      <p>Son los datos que da Mercado Libre. Un guion quiere decir que no dio ese dato.</p>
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
      message.success('Respuesta publicada.');
      if (data?.questions.length===1 && offset) page(offset-10); else refresh();
    } catch (e) { fail((e as Error).message); }
    finally { work(''); }
  }
  return <div className="meli-control mg-area">
    <section>
      <div className="mc-heading"><h2>Preguntas de compradores</h2>
        <Button icon={<ReloadOutlined/>} loading={loading} disabled={!!busy} onClick={refresh}>Actualizar</Button>
      </div>
      <div><Choice label="Qué preguntas ver" value={status} disabled={!!busy} onChange={s=>{setStatus(s);page(0);showFit('');fail('');}}
        options={[['UNANSWERED','Sin responder'],['ANSWERED','Respondidas']].map(([value,name])=>({value,label:name+(status===value && data?' ('+data.total+')':'')}))}/></div>
      {notice}
      {error && <Alert type="error" showIcon message={error}/>}
      {data && !data.questions.length && <div className="mc-empty">{pending?'No tienes preguntas sin responder.':'Todavía no has respondido preguntas.'}</div>}
      {data?.questions.map(q=>{
        const text = drafts[q.id] ?? '';
        const hours = Math.floor((Date.now()-Date.parse(q.date))/3600000);
        return <article className="mg-question" key={q.id}>
          <div className="mc-heading">
            <b>{q.title?readableName(q.title):q.itemId}</b><small>{lineDate(q.date)} {pending && hours>=1 && <Tag color={hours>=24?'red':'orange'}>Espera hace {hours<48?plural(hours,'hora','horas'):Math.floor(hours/24)+' días'}</Tag>}</small>
          </div>
          {q.stock!=null && <small>{q.stock>0?(q.stock===1?'Te queda 1 unidad':'Te quedan '+q.stock+' unidades'):'Está agotado'}</small>}
          <p className="mg-copy">{q.text}</p>
          {pending && !sent.includes(q.id) ? <>
            <div className="mc-actions">
              <Button size="small" disabled={!!text || !!busy} onClick={()=>change(q.id,'Hola, gracias por tu consulta. ¿Nos confirmas la marca, el modelo, el año y el cilindraje de tu moto para verificar la referencia?')}>Pedir datos de la moto</Button>
              <Button size="small" onClick={()=>showFit(fit===q.id?'':q.id)}>{fit===q.id?'Ocultar las motos':'Ver a qué motos le sirve'}</Button>
            </div>
            {fit===q.id && <CompatibilityPanel itemId={q.itemId}/>}
            <Input.TextArea aria-label={'Respuesta a: '+q.text} placeholder="Escribe tu respuesta, sin teléfonos ni enlaces" value={text}
              onChange={e=>change(q.id,e.target.value)} rows={3} disabled={!!busy} maxLength={2000}/>
            <div className="mc-heading">
              <small>{publicText(text)?'La verán todos los compradores.':'Quita los enlaces o los datos de contacto.'}{text.length>1800 && ' Van '+text.length+' de 2.000 letras.'}</small>
              <Popconfirm title="¿Publicar esta respuesta?" description="La verán todos en la publicación."
                okText="Publicar" cancelText="Volver" onConfirm={()=>send(q)}>
                <Button type="primary" icon={<SendOutlined/>} loading={busy===q.id} disabled={!!busy || !text.trim() || !publicText(text)}>Publicar</Button>
              </Popconfirm>
            </div>
          </> : <div className="mg-callout mg-copy">{q.answer || 'Respuesta publicada'}</div>}
        </article>;
      })}
      {data && <Pager offset={offset} count={data.questions.length} total={data.total} onChange={page}/>}
    </section>
    <ReputationCard/>
  </div>;
}
