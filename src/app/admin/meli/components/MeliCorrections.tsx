'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Popconfirm, Progress, Select } from 'antd';
import { ReloadOutlined, StopOutlined } from '@ant-design/icons';
import { correctionRequest, groupFacts, isReady, linkRequest, rowId, sendOneByOne, startsPicked, summaryOf, withEdit, type Blocker, type Board, type Correction, type LinkRow,
  type Outcome, type StoreProduct } from '@/lib/meli/correctionModel';
import { FIXED_COST, LOGISTICS } from '@/lib/meli/priceModel';
import { channel, dateLabel } from './channelTools';
import { readableName } from '@/lib/catalog/partName';
import { AGAIN, CorrectionRow, LinkItem, useEdits, type RowActions } from './MeliCorrectionRow';
import { message } from './notify';

type Group = 'wrong'|'review'|'missing'|'links';
/** Lo que hace un envío: mientras avanza y cuando termina. */
type Kind = { doing:string; done:[string,string] };
type Task = { id:string; name:string; request:Record<string,unknown> };
type Run = { doing:string; name:string; sent:number; total:number; stopping?:boolean };
type Report = { counts:Record<Outcome['state'],number>; left:number; done:Kind['done']; reason?:string };

const count = (n:number,one:string,many:string) => n+' '+(n===1 ? one : many);
const listings = (n:number) => count(n,'publicación','publicaciones');
const REPLACE: Kind = {doing:'Publicando de nuevo',done:['publicada de nuevo','publicadas de nuevo']};
const MOVE = {
  button:(n:number)=>'Mover '+(n ? n+' ' : '')+'a su sección', ask:(n:number)=>'¿Mover '+listings(n)+' a su sección?', doing:'Moviendo a su sección', done:['corregida','corregidas'] as [string,string],
  detail:'Se envían a Mercado Libre una por una. Conservan su número, sus visitas y sus preguntas. Si Mercado Libre no permite un cambio, esa publicación queda como estaba.',
};
const GROUPS: Record<Group,Kind & {title:string; intro:string; empty:string; button:(n:number)=>string; ask:(n:number)=>string; detail:string}> = {
  wrong:{ title:'En otra sección', empty:'Todas están en su sección.', ...MOVE,
    intro:'Cambia de sección las publicaciones que ya existen. Las que dicen «Por confirmar» no empiezan marcadas: mira la sección y marca la casilla si es la correcta. Tampoco las que Mercado Libre cerró: lee antes el motivo.' },
  missing:{ title:'Sin publicar', empty:'Todos los repuestos con unidades están publicados.', doing:'Publicando', done:['publicado','publicados'],
    intro:'Repuestos con unidades que no se venden en Mercado Libre. Salen con las unidades y las fotos de la tienda, y con un precio que cubre lo que cobra Mercado Libre.',
    button:n=>n ? 'Publicar '+n : 'Publicar', ask:n=>'¿Publicar '+count(n,'repuesto','repuestos')+' en Mercado Libre?',
    detail:'Quedan a la venta en cuanto Mercado Libre los acepta. Se envían uno por uno, y el precio se calcula con lo que Mercado Libre cobre en ese momento.' },
  links:{ title:'Sin su repuesto', empty:'Cada publicación descuenta las unidades de su propio repuesto.', doing:'Uniendo a su repuesto', done:['unida a su repuesto','unidas a su repuesto'],
    intro:'Publicaciones que descuentan las unidades de otro repuesto, o que están en tu cuenta y no tienen ninguno de la tienda.',
    button:n=>'Unir '+(n ? n+' ' : '')+'a su repuesto', ask:n=>'¿Unir '+listings(n)+' a su repuesto?',
    detail:'Cada venta descontará del repuesto elegido, y Mercado Libre recibirá sus unidades. El nombre y el precio publicados no cambian.' },
  review:{ title:'Retenidas por Mercado Libre', empty:'Mercado Libre no tiene ninguna retenida, aparte de las que están en otra sección.', ...MOVE,
    intro:'Mercado Libre las ocultó o las limitó, aunque están en su sección. Corrige en la ficha lo que pide. Si pide otra sección, elígela aquí y envíala.' },
};
const ORDER = Object.keys(GROUPS) as Group[];

function Settings({blockers,saved}:{blockers:Blocker[]; saved:()=>void}) {
  const [values,set] = useState<Record<string,string|undefined>>({logistics:blockers.find(b=>b.id==='logistics')?.suggested});
  const [busy,work] = useState(false);
  const labels: Record<Blocker['id'],Record<string,string>> = {fixedCost:FIXED_COST,logistics:LOGISTICS};
  const save = async () => {
    work(true);
    try {
      const response = await fetch('/api/meli/config',{method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({fixedCostMode:values.fixedCost,logisticType:values.logistics})});
      if (!response.ok) throw new Error((await response.json().catch(()=>null))?.error ?? 'No se pudieron guardar los ajustes.');
      message.success('Ajustes guardados. Ya puedes publicar.');
      saved();
    } catch (e) { message.error((e as Error).message); }
    finally { work(false); }
  };
  return <div className="mg-callout"><b>{blockers.length===1 ? 'Falta un ajuste' : 'Faltan dos ajustes'} para publicar</b>
    {blockers.map(({id,text,suggested})=><label key={id} className="fx-setting"><span>{text}</span>
      <Select aria-label={text} placeholder="Elegir" value={values[id]} onChange={(value:string)=>set({...values,[id]:value})}
        options={Object.entries({...(suggested && {[suggested]:suggested}),...labels[id]}).map(([value,label])=>({value,label}))}/></label>)}
    {blockers.some(b=>b.id==='fixedCost') && <small>Con este dato, los precios publicados también se vuelven a actualizar cuando guardas un repuesto.</small>}
    <Button type="primary" loading={busy} disabled={blockers.some(b=>!values[b.id])} onClick={save}>Guardar los ajustes</Button></div>;
}

function Summary({counts,left,done,reason,close}:Report & {close:()=>void}) {
  const doubt = counts.refused+counts.pending>0;
  return <Alert type={doubt || reason ? 'warning' : 'success'} showIcon closable onClose={close} message={summaryOf(counts,left,done)}
    description={reason ?? (doubt ? 'Cada una muestra lo que respondió Mercado Libre.' : undefined)}/>;
}

/** Corrige la cuenta en conjunto: una lectura de todo y un envío que va de una en una. */
export default function MeliCorrections({openSheet,editProduct,changed,reloadSettings}:{openSheet:(key:string)=>void; editProduct:(productId:string,saved:()=>unknown)=>void;
  changed:()=>unknown; reloadSettings:()=>unknown}) {
  const [{board,at,busy,error},load] = useState<{board?:Board; at?:string; busy:boolean; error?:string}>({busy:true});
  const [chosen,go] = useState<Group>();
  const {edits,write,choose} = useEdits();
  const [products,assign] = useState<Record<string,StoreProduct>>({});
  // Kept by group and row: after a reading the same product can be in another group.
  const [picks,pick] = useState<Record<string,boolean>>({});
  const [outcomes,note] = useState<Record<string,Outcome>>({});
  const [run,setRun] = useState<Run>();
  const [report,tell] = useState<Report>();
  const reading = useRef(0), stop = useRef(false), sending = useRef(false);

  const read = useCallback(async () => {
    const turn = ++reading.current;
    load(old=>({...old,busy:true,error:undefined}));
    const answer = await channel<Board>({action:'corrections'}).then(board=>({board,error:undefined,
      at:dateLabel(Date.now())}),(e:Error)=>({error:e.message}));
    if (turn===reading.current) load(old=>({...old,...answer,busy:false}));
  },[]);
  useEffect(()=>{ void read(); return ()=>{stop.current = true;}; },[read]);
  const running = !!run;
  useEffect(()=>{
    if (!running) return;
    const warn = (event:BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[running]);

  const send = useCallback(async ({doing,done}:Kind,tasks:Task[]) => {
    if (sending.current || !tasks.length) return;
    sending.current = true;stop.current = false;tell(undefined);
    const counts = {done:0,refused:0,pending:0};
    let sent = 0;
    setRun({doing,name:tasks[0].name,sent,total:tasks.length});
    const reason = await sendOneByOne(tasks,task=>channel<Outcome>(task.request),(task,outcome)=>{
      counts[outcome.state]++;sent++;
      note(all=>({...all,[task.id]:outcome}));pick(all=>({...all,[task.id]:false}));
      setRun(old=>old && {...old,sent,name:tasks[sent]?.name ?? ''});
    },()=>stop.current);
    sending.current = false;
    setRun(undefined);tell({counts,left:tasks.length-sent,done,reason});
    changed();
    await read();
  },[changed,read]);

  const act = useMemo<RowActions>(()=>{
    // What MeLi answered was about the row as it was before this change.
    const touch = (id:string) => { const without = <T,>(all:Record<string,T>) => Object.fromEntries(Object.entries(all).filter(([row])=>row!==id)); note(without);pick(without); };
    return {
      pick:(id,on)=>pick(all=>({...all,[id]:on})),
      choose:(id,key,section)=>{touch(id);void choose(key,section);},
      write:(id,key,field,value)=>{touch(id);write(key,field,value);},
      assign:(id,itemId,product)=>{touch(id);assign(all=>({...all,[itemId]:product}));},
      again:(id,row)=>void send(REPLACE,[{id,name:row.name,request:correctionRequest(row,'replace')}]),
      open:openSheet,
      // The price, the data and the photos of a row come from the product.
      edit:key=>editProduct(key.slice('product:'.length),read),
    };
  },[choose,write,send,openSheet,editProduct,read]);

  const status = error && <Alert type="warning" showIcon message={error} action={<Button onClick={read}>Reintentar</Button>}/>;
  if (!board) return <div className="meli-control mg-area"><section><div className="mc-heading"><h2>Corregir publicaciones</h2></div>
    {status || <div className="mg-wait" role="status"><ReloadOutlined spin/> Leyendo todas tus publicaciones en Mercado Libre. Puede tardar unos segundos…</div>}</section></div>;

  const group = chosen ?? ORDER.find(name=>board[name].length) ?? 'wrong', text = GROUPS[group];
  const rows = group==='links' ? [] : board[group];
  // Choosing the product by hand is the confirmation.
  const links = group==='links' ? board.links.map(row=>products[row.itemId] ? {...row,product:products[row.itemId],sure:true} : row) : [];
  const complete: (Task & {row:Correction|LinkRow})[] = [
    ...rows.map(base=>withEdit(base,edits[base.key])).filter(isReady).map(row=>({row,id:rowId(group,row),name:row.name,request:correctionRequest(row,group==='missing' ? 'publish' : 'move')})),
    ...links.filter(row=>row.product).map(row=>({row,id:rowId(group,row),name:row.name,request:linkRequest(row)})),
  ];
  const sendable = complete.filter(({id})=>outcomes[id]?.state!=='done');
  const picked = sendable.filter(({id,row})=>picks[id] ?? startsPicked(row,outcomes[id])), marked = new Set(picked.map(({id})=>id));
  const doubtful = picked.filter(({row})=>!('kind' in row ? row.sure : row.target?.sure)).length;
  const refused = rows.filter(row=>{ const outcome = outcomes[rowId(group,row)]; return outcome?.state==='refused' && outcome.again; });
  const held = board.blockers.length>0, blocked = group==='missing' && held, waiting = running || busy;
  // What was already corrected no longer counts.
  const still = <T extends Correction|LinkRow>(name:Group,list:T[]) => list.filter(row=>outcomes[rowId(name,row)]?.state!=='done');
  const open: Board = {...board,wrong:still('wrong',board.wrong),missing:still('missing',board.missing),review:still('review',board.review),links:still('links',board.links)};
  const left = (name:Group) => name==='links' ? open.links.filter(l=>l.product).length : open[name].length;
  const linkItem = (row:LinkRow) => { const id = rowId('links',row);
    return <LinkItem key={id} id={id} row={row} free={board.free} outcome={outcomes[id]} picked={marked.has(id)} disabled={running} act={act}/>; };
  const orphans = new Set(board.links.filter(l=>!l.product).map(l=>l.itemId));
  const listed = group==='links' ? links.length-orphans.size : rows.length;

  return <div className="meli-control mg-area">
    <section><div className="mc-heading"><h2>Corregir publicaciones</h2>
        <div className="mc-actions"><small>{busy ? 'Leyendo tu cuenta…' : 'Leído '+at}</small>
          <Button icon={<ReloadOutlined/>} loading={busy} disabled={running} onClick={()=>{note({});pick({});tell(undefined);void read();}}>Consultar otra vez</Button></div></div>
      <p>{listings(board.right)} {board.right===1 ? 'está' : 'están'} en la sección correcta. Lo demás se corrige aquí de una vez: revisa la lista, desmarca lo que no quieras enviar y confirma.</p>
      {status}
      {board.notes.map(note=><Alert key={note} type="info" showIcon message={note}/>)}
      {held && <Settings blockers={board.blockers} saved={()=>{load(old=>({...old,board:old.board && {...old.board,blockers:[]}}));reloadSettings();void read();}}/>}
    </section>
    <div className="mc-metrics" role="group" aria-label="Qué corregir">{ORDER.map(name=>
      <button key={name} type="button" aria-pressed={group===name} onClick={()=>go(name)}><span>{GROUPS[name].title}</span><strong>{left(name)}</strong><small>{groupFacts[name](open)}</small></button>)}</div>
    {run && <div className="fx-run"><div className="mc-heading"><b role="status">{run.doing}, van {run.sent} de {run.total}</b>
        <Button size="small" icon={<StopOutlined/>} loading={run.stopping} onClick={()=>{stop.current = true;setRun({...run,stopping:true});}}>Detener</Button></div>
      <Progress percent={Math.round(run.sent/run.total*100)} showInfo={false} strokeColor="var(--web)"/>
      <small>{readableName(run.name)}</small><small>Puedes ver las otras partes de Mercado Libre mientras termina, pero no cierres esta página.</small></div>}
    {report && <Summary {...report} close={()=>tell(undefined)}/>}
    <section><h3>{text.title}</h3><p>{text.intro}</p>
      {!!(sendable.length || refused.length) && <div className="fx-bar">
        <Checkbox disabled={running} checked={picked.length>0 && picked.length===sendable.length} indeterminate={!!picked.length && picked.length<sendable.length}
          onChange={e=>pick(all=>({...all,...Object.fromEntries(sendable.map(({id})=>[id,e.target.checked]))}))}>{picked.length} de {sendable.length} marcadas</Checkbox>
        <Popconfirm title={text.ask(picked.length)} description={<>{text.detail}{!!doubtful && <b> {doubtful===1 ? 'Una está' : doubtful+' están'} por confirmar.</b>}</>}
          okText={text.button(picked.length)} cancelText="Cancelar" overlayClassName="fx-confirm" disabled={waiting || blocked || !picked.length} onConfirm={()=>void send(text,picked)}>
          <Button type="primary" disabled={waiting || blocked || !picked.length}>{text.button(picked.length)}</Button></Popconfirm>
        {refused.length>1 && <Popconfirm title={'¿Publicar de nuevo '+listings(refused.length)+'?'} description={AGAIN} okText="Publicar de nuevo" cancelText="Cancelar"
          overlayClassName="fx-confirm" disabled={waiting || held} onConfirm={()=>void send(REPLACE,refused.map(base=>({id:rowId(group,base),name:base.name,
            request:correctionRequest(withEdit(base,edits[base.key]),'replace')})))}>
          <Button disabled={waiting || held}>Publicar de nuevo las {refused.length} que Mercado Libre no dejó mover</Button></Popconfirm>}
        {(blocked || (held && refused.length>1)) && <small>Completa primero lo que falta para publicar.</small>}
      </div>}
      {rows.map(base=>{ const id = rowId(group,base);
        return <CorrectionRow key={id} id={id} base={base} edit={edits[base.key]} outcome={outcomes[id]} picked={marked.has(id)} disabled={running}
          publishing={group==='missing'} held={held} act={act}/>; })}
      {links.filter(row=>!orphans.has(row.itemId)).map(linkItem)}
      {!listed && <div className="mc-empty">{text.empty}</div>}
      {group==='links' && !!orphans.size && <details><summary>{listings(orphans.size)} de tu cuenta sin repuesto en la tienda</summary>
        {links.filter(row=>orphans.has(row.itemId)).map(linkItem)}</details>}
    </section>
  </div>;
}
