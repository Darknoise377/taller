'use client';

import { useEffect, useState } from 'react';
import { Alert, AutoComplete, Button, Checkbox, Image, Input, Popconfirm, Select, Tag, Tooltip } from 'antd';
import { CheckCircleOutlined, CloudUploadOutlined, QuestionCircleOutlined, ThunderboltOutlined } from '@ant-design/icons';
import type { MeliCategoryAttribute } from '@/lib/meli/client';
import { changesOf, checkCopy, fieldGroups, issuesFor, pendingFields, publishedFields, valuesOf,
  type Change, type PushResult, type PushState, type SheetDetail } from '@/lib/meli/editorial';
import { DESCRIPTION_LIMIT, plainText, titleIssues, WARRANTY_TYPES } from '@/lib/meli/listingText';
import { sentences } from '@/lib/panel/period';
import type { Draft } from '@/lib/meli/listingSheet';
import { MIN_PHOTOS, type Score } from '@/lib/meli/quality';
import { channel, lineDate, useChannel } from './channelTools';
import { plural } from '../../ui/charts';
import { ScoreValue } from './MeliQualityList';
import { message } from './notify';

const STATES: Record<PushState,{color:string;text:string}> = {
  applied:{color:'green',text:'Cambió'}, pending:{color:'gold',text:'Lo recibió, aún no se ve'},
  refused:{color:'red',text:'No lo aceptó'}, unconfirmed:{color:'orange',text:'No se sabe'},
};

function Field({a,value,live,disabled,onChange}:{a:MeliCategoryAttribute; value:string; live?:string; disabled:boolean; onChange:(value?:string)=>void}) {
  const options = a.values?.length ? a.values.map(v=>({label:v.name,value:v.name})) : null;
  const closed = !!options && ['boolean','list'].includes(a.value_type);
  const common = {'aria-label':a.name,disabled};
  return <label>
    <span>{a.name}{a.tags?.required && ' *'}{a.tooltip && <Tooltip title={a.tooltip}> <QuestionCircleOutlined aria-label="Ayuda"/></Tooltip>}</span>
    {closed && a.tags?.multivalued ? <Select {...common} mode="multiple" optionFilterProp="label" options={options} placeholder="Seleccionar"
        value={valuesOf(a,value)} onChange={(list:string[])=>onChange(list.join(', '))}/>
      : closed ? <Select {...common} allowClear showSearch optionFilterProp="label" options={options} placeholder="Seleccionar"
        value={value || undefined} onChange={onChange}/>
      : options && !a.tags?.multivalued ? <AutoComplete {...common} allowClear options={options} value={value} onChange={onChange}
        filterOption={(text,option)=>!!option?.label.toLowerCase().includes(text.toLowerCase())}/>
      : <Input {...common} value={value} maxLength={2000} onChange={e=>onChange(e.target.value)} placeholder={
        a.value_type==='number_unit' ? 'Por ejemplo, 10 '+(a.default_unit ?? a.allowed_units?.[0]?.name ?? '') : a.tags?.multivalued ? 'Separa varios con comas' : undefined}/>}
    {a.hint && <small>{a.hint}</small>}
    {live && live!==value.trim() && <small>En Mercado Libre: {live}</small>}
  </label>;
}

function BuyerQuestions({itemId}:{itemId:string}) {
  const [open,show] = useState(false);
  const {data,status} = useChannel<{id:string;text:string;date:string;answered:boolean}[]>(open ? {action:'asked',itemId} : null);
  if (!open) return <Button onClick={()=>show(true)}>Ver qué preguntan los compradores</Button>;
  return <div className="mg-callout"><b>Últimas preguntas de esta publicación</b>{status}
    {data && (data.length ? <><small>Si una duda se repite, agrega el dato a la descripción o a la ficha técnica.</small>
      <ul className="mq-list">{data.map(q=><li key={q.id}>{q.text} <small>{lineDate(q.date)}{q.answered?'':', sin responder'}</small></li>)}</ul></>
      : <small>Todavía no tiene preguntas.</small>)}</div>;
}

function ChangeLine({change,checked,disabled,toggle}:{change:Change;checked:boolean;disabled:boolean;toggle:()=>void}) {
  const long = change.before.length>160 || change.after.length>160;
  return <div className="mq-change">
    <Checkbox checked={checked} disabled={disabled || !!change.blocked} onChange={toggle}>{change.label}</Checkbox>
    <div className="mq-diff"><del>{change.before || 'Sin dato'}</del><ins>{change.after || 'Se quitará el dato'}</ins></div>
    {long && <small>Tenía {change.before.length} letras y queda con {change.after.length}</small>}
    {(change.blocked || change.warning) && <small className="mc-negative">{change.blocked ?? change.warning}</small>}
  </div>;
}

type Answer = { results:PushResult[]; lost:string[]; detail:SheetDetail|null };

export default function MeliSheetEditor({initial,recordKey,onSave,onDirty,reload}:{initial:SheetDetail;recordKey:string;
  onSave:(version:number)=>void;onDirty:(dirty:boolean)=>void;reload:()=>void}) {
  const [sheet,set] = useState(initial);
  const [saved,save] = useState(initial);
  const [busy,work] = useState('');
  const [error,fail] = useState('');
  const [candidate,preview] = useState<Draft>();
  const [choice,choose] = useState<Record<string,boolean>>({});
  const [photos,add] = useState<string[]>([]);
  const [answer,report] = useState<Answer>();
  const quality = useChannel<Score[]>(initial.itemId ? {action:'quality',itemIds:[initial.itemId]} : null);
  const score = quality.data?.[0];
  const {live} = saved;
  const published = live ? publishedFields(live) : {};
  const dirty = JSON.stringify(sheet)!==JSON.stringify(saved);
  useEffect(()=>{ onDirty(dirty); return ()=>onDirty(false); },[dirty,onDirty]);

  const issues = issuesFor(sheet.fields,sheet.attributes,live ? published : undefined);
  try { checkCopy(sheet.title.trim(),sheet.description,sheet.titleLimit,live); } catch(e) {issues.push((e as Error).message);}
  const pending = pendingFields(sheet.fields,sheet.attributes);
  const hints = titleIssues(sheet.title,sheet.titleLimit);
  const changes = live && saved.version && !saved.categoryChanged ? changesOf(saved.fields,live,saved) : [];
  // A name with sales is usually refused, so it is sent only when someone ticks it.
  const picked = changes.filter(c=>!c.blocked && (choice[c.id] ?? !(c.id==='title' && live?.sold)));
  const total = picked.length+photos.length;
  const canAdd = !!live && !live.catalog && !live.variations;
  const room = live ? sheet.pictureLimit-live.pictures.length-photos.length : 0;

  const run = async (action:string, task:()=>Promise<void>) => {
    if (busy) return;
    work(action); fail('');
    try { await task(); } catch(e) { fail((e as Error).message); } finally { work(''); }
  };
  const edit = (id:string, value='') => set(s=>{
    const attributes = {...s.attributes,[id]:value};
    if (!value && saved.attributes[id]===undefined) delete attributes[id];
    return {...s,attributes};
  });
  const approve = () => run('save',async()=>{
    const data = await channel<SheetDetail>({action:'save',key:recordKey,version:sheet.version,categoryId:sheet.categoryId,
      title:sheet.title,description:sheet.description,attributes:sheet.attributes});
    set(data);save(data);preview(undefined);report(undefined);onSave(data.version);
    message.success(live ? 'Ficha guardada. Revisa abajo los cambios para enviar a Mercado Libre.' : 'Ficha guardada. Se usará al publicar.');
  });
  const propose = () => run('draft',async()=>preview(await channel<Draft>({action:'draft',key:recordKey})));
  const send = () => run('push',async()=>{
    const data = await channel<Answer>({action:'push',key:recordKey,version:saved.version,itemId:saved.itemId,stamp:saved.stamp,
      changes:picked.map(c=>c.id),photos,confirm:true});
    report(data);choose({});add([]);
    if (data.detail) {set(data.detail);save(data.detail);}
  });

  return <>
    <div className="mg-facts">
      <div><small>Sección</small><b>{sheet.categoryName ?? sheet.categoryId}</b></div>
      <div><small>Puntaje de Mercado Libre</small>{!sheet.itemId ? <b>Sin publicar</b> : score ? <ScoreValue score={score}/> : <small>{quality.error ?? 'Consultando…'}</small>}</div>
      <div><small>Fotos</small><b>{live ? live.pictures.length+' en Mercado Libre' : sheet.photos.length}</b>{live && <small>{sheet.photos.length} en la tienda</small>}</div>
      <div><small>Te quedan</small><b>{plural(sheet.stock,'unidad','unidades')}</b></div>
    </div>
    {sheet.categoryChanged && <Alert type="warning" showIcon message="Cambió la sección. Revisa los datos técnicos y guarda la ficha otra vez."/>}
    {live && !['active','paused'].includes(live.status) && <Alert type="warning" showIcon message="La publicación no está activa. Mercado Libre puede no aceptar los cambios."/>}
    {!!score?.tips.length && <section>
      <h3>Lo que Mercado Libre pide mejorar</h3>
      <div>{score.tips.map(t=><div className="mc-line" key={t.text}><span>{t.urgent && <Tag color="orange">Importante</Tag>} {t.text}</span>
        {t.link && <Button size="small" href={t.link} target="_blank" rel="noopener noreferrer">{t.action || 'Abrir en Mercado Libre'}</Button>}</div>)}</div>
    </section>}

    <div className="mc-grid">
      <section className="mg-form">
        <div className="mc-heading"><h3>Nombre y descripción</h3>{!saved.version && <Tag>Sin guardar</Tag>}</div>
        <label>Nombre en Mercado Libre<Input showCount maxLength={Math.max(sheet.titleLimit,sheet.title.length)} value={sheet.title} disabled={!!busy}
          onChange={e=>set({...sheet,title:e.target.value})}/></label>
        {!!hints.length && <small className="mc-negative">{sentences(hints)}</small>}
        {live && live.name!==sheet.title.trim() && <small>En Mercado Libre: {live.name}</small>}
        {live && live.title!==live.name && <small>Título que ve el comprador: {live.title}</small>}
        {sheet.suggested.title!==sheet.title && <div className="mq-suggestion"><small>Sugerido: {sheet.suggested.title}</small>
          <Button size="small" disabled={!!busy} onClick={()=>set({...sheet,title:sheet.suggested.title})}>Usar este nombre</Button></div>}
        <label>Descripción<Input.TextArea value={sheet.description} autoSize={{minRows:8,maxRows:20}} maxLength={DESCRIPTION_LIMIT} disabled={!!busy}
          onChange={e=>set({...sheet,description:e.target.value})}/></label>
        {live?.description && live.description.trim()!==sheet.description.trim() && <details><summary>Ver el texto publicado</summary><p className="mg-copy">{live.description}</p></details>}
        {sheet.suggested.description!==sheet.description && <details><summary>Ver el texto sugerido</summary><p className="mg-copy">{sheet.suggested.description}</p>
          <Button size="small" disabled={!!busy} onClick={()=>set({...sheet,description:sheet.suggested.description})}>Usar este texto</Button></details>}
        <div className="mc-actions">
          <Button icon={<ThunderboltOutlined/>} loading={busy==='draft'} disabled={!!busy} onClick={propose}>Proponer un texto con IA</Button>
          {plainText(sheet.description)!==sheet.description.trim() && <Button disabled={!!busy} onClick={()=>set({...sheet,description:plainText(sheet.description)})}>Quitar los símbolos</Button>}
          <Button disabled={!dirty || !!busy} onClick={()=>{set(saved);preview(undefined);}}>Deshacer lo que cambié</Button>
        </div>
        <small>La IA usa los datos del repuesto y de esta ficha. Revisa las medidas, las referencias y los modelos antes de guardar.</small>
        {candidate && <div className="mg-callout">
          <b>{candidate.title}</b><p className="mg-copy">{candidate.description}</p>
          {!!candidate.attributes.length && <ul className="mq-list">{candidate.attributes.map(a=><li key={a.id}>{a.name}: <b>{a.value}</b> <small>Tomado de «{a.evidence}»</small></li>)}</ul>}
          {!!candidate.doubts.length && <Alert type="warning" showIcon message={'Revisa estos números, no están en la ficha del repuesto: '+candidate.doubts.join(', ')}/>}
          <div className="mc-actions"><Button type="primary" onClick={()=>{const {title,description,attributes}=candidate;
            set({...sheet,title,description,attributes:{...sheet.attributes,...Object.fromEntries(attributes.map(a=>[a.id,a.value]))}});preview(undefined);}}>Usar este texto</Button>
            <Button onClick={()=>preview(undefined)}>Descartar</Button></div>
        </div>}
        <div className="mq-pair">
          <label>Garantía<Select value={sheet.attributes.WARRANTY_TYPE || undefined} placeholder={WARRANTY_TYPES[0]} disabled={!!busy} aria-label="Tipo de garantía"
            options={WARRANTY_TYPES.map(value=>({value,label:value}))} onChange={v=>edit('WARRANTY_TYPE',v)}/></label>
          <label>Duración<Input value={sheet.attributes.WARRANTY_TIME ?? ''} placeholder="90 días" maxLength={20} disabled={!!busy}
            onChange={e=>edit('WARRANTY_TIME',e.target.value)}/></label>
        </div>
        {sheet.itemId && <BuyerQuestions itemId={sheet.itemId}/>}
      </section>

      <section className="mg-form">
        <div className="mc-heading"><h3>Datos técnicos</h3>{!!pending.length && <Tag color="gold">{pending.length} por completar</Tag>}</div>
        <p>Los que tienen * son obligatorios. Usa los datos del fabricante. Si no conoces alguno, déjalo vacío.</p>
        {!sheet.fields.length && <p>Esta sección no pide datos.</p>}
        {fieldGroups(sheet.fields).map(group=><fieldset className="mq-group" key={group.title}>
          <legend>{group.title}</legend>
          {group.fields.map(a=><Field key={a.id} a={a} value={sheet.attributes[a.id] ?? ''} live={published[a.id]} disabled={!!busy} onChange={v=>edit(a.id,v)}/>)}
        </fieldset>)}
      </section>
    </div>

    <section>
      <h3>Fotos</h3>
      {live && <><small>Las que ya están publicadas. Para quitarlas, ordenarlas o cambiar la portada, hazlo en Mercado Libre.</small>
        <div className="mq-photos">{live.pictures.map((p,i)=><figure key={p.id}><Image src={p.url} alt={'Foto '+(i+1)+' publicada'} width={92} height={92}/><figcaption>{p.size}</figcaption></figure>)}</div></>}
      {sheet.photos.length ? <><small>{!canAdd ? 'Las de la tienda.' : saved.version ? 'Las de la tienda. Marca solo las que falten arriba.'
        : 'Las de la tienda. Guarda la ficha para poder agregar las que falten arriba.'}</small>
        <div className="mq-photos">{sheet.photos.map((url,i)=>{
          const sent = sheet.sentPhotos.includes(url), chosen = photos.includes(url);
          return <figure key={url}><Image src={url} alt={'Foto '+(i+1)+' de la tienda'} width={92} height={92}/>
            {canAdd && <figcaption>{sent ? 'Ya enviada' : <Checkbox checked={chosen} disabled={!!busy || !saved.version || (!chosen && room<1)}
              onChange={()=>add(chosen ? photos.filter(p=>p!==url) : [...photos,url])}>Agregar</Checkbox>}</figcaption>}</figure>;
        })}</div></> : <p>No tiene fotos en la tienda.</p>}
      {(live ? live.pictures.length+photos.length : sheet.photos.length)<MIN_PHOTOS &&
        <Alert type="info" showIcon message={'Mercado Libre pide al menos '+MIN_PHOTOS+' fotos para dar un buen puntaje.'}/>}
    </section>

    <section>
      <h3>Guardar y enviar</h3>
      {!sheet.itemId && (!sheet.stock || !sheet.photos.length) && <Alert type="info" showIcon message="Puedes dejar lista la ficha. Para publicar hacen falta fotos y unidades."/>}
      {!!issues.length && <Alert type="warning" showIcon message={sentences(issues)}/>}
      {!!error && <Alert type="error" showIcon message={error}/>}
      <div className="mc-actions mg-submit">
        <Button type="primary" icon={<CheckCircleOutlined/>} loading={busy==='save'} onClick={approve}
          disabled={!!busy || !!issues.length || (!!sheet.version && !dirty && !sheet.categoryChanged)}>Guardar la ficha</Button>
        {live && <Button disabled={!!busy || dirty} onClick={reload}>Comparar otra vez</Button>}
      </div>
      {answer && <div className="mg-callout"><b>Cómo quedó</b>
        <ul className="mq-list">{answer.results.map(r=><li key={r.id}><Tag color={STATES[r.state].color}>{STATES[r.state].text}</Tag> {r.label}{r.reason && <small>{r.reason}</small>}</li>)}</ul>
        {answer.results.some(r=>r.state==='pending') && <small>Mercado Libre puede tardar unos minutos en mostrar un cambio. Compara otra vez antes de repetirlo.</small>}
        {!!answer.lost.length && <Alert type="warning" showIcon message={'Estos datos ya no aparecen en la publicación: '+answer.lost.join(', ')}/>}
        {!answer.detail && <Alert type="warning" showIcon message="No pudimos ver cómo quedó. Compara otra vez antes de repetir."/>}
      </div>}
      {!live ? <p>La ficha se usa cuando lo publiques. Guardarla no cambia nada en la tienda.</p>
        : !saved.version ? <p>La ficha empieza con lo que hoy está publicado. Cámbiala y guárdala para elegir qué enviar.</p>
        : dirty ? <p>Guarda la ficha para compararla con la publicación.</p>
        : <>
          <p>{changes.length ? 'Marca lo que quieres enviar a la publicación. El precio y las unidades no cambian.' : 'La publicación ya tiene lo mismo que la ficha.'}</p>
          {changes.map(c=><ChangeLine key={c.id} change={c} disabled={!!busy} checked={picked.includes(c)} toggle={()=>choose({...choice,[c.id]:!picked.includes(c)})}/>)}
          {!!total && <div className="mg-submit"><Popconfirm title={'¿Enviar '+(total===1?'un cambio':total+' cambios')+' a Mercado Libre?'} onConfirm={send} okText="Enviar" cancelText="Cancelar"
            description="Cambia la publicación que ven los compradores. Lo que tenía antes queda guardado en el registro.">
            <Button type="primary" icon={<CloudUploadOutlined/>} loading={busy==='push'} disabled={!!busy}>{total===1?'Enviar un cambio a Mercado Libre':'Enviar '+total+' cambios a Mercado Libre'}</Button>
          </Popconfirm></div>}
        </>}
    </section>
  </>;
}
