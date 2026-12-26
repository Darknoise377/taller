'use client';

import { memo, useCallback, useState } from 'react';
import { Button, Checkbox, Input, Popconfirm, Select, Tag } from 'antd';
import { CheckCircleOutlined, ClockCircleOutlined, CloseCircleOutlined } from '@ant-design/icons';
import { isReady, withEdit, type Correction, type Edit, type LinkRow, type Need, type Outcome, type StoreProduct } from '@/lib/meli/correctionModel';
import { SECTIONS } from '@/lib/meli/partCategory';
import { readableName } from '@/lib/catalog/partName';
import { formatCurrency } from '@/utils/formatCurrency';
import { channel } from './channelTools';

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
/** Cada palabra escrita aparece en la sección, sin importar tildes ni orden. */
export const sectionMatches = (text: string, section: string) => plain(text).split(/\s+/).every(word=>plain(section).includes(word));
const OPTIONS = Object.entries(SECTIONS).map(([value,label])=>({value,label}));
export const AGAIN = 'Se crea otra con los mismos datos, las fotos de la tienda y el precio según tus ajustes, y la anterior se cierra. Las visitas, las preguntas y las ventas de la anterior no pasan a la nueva.';

/** Lo que una persona cambia en cada fila, con los datos que pide la sección que elige. */
export function useEdits(initial:Record<string,Edit> = {}) {
  const [edits,set] = useState(initial);
  const patch = useCallback((key:string,change:(old:Edit)=>Edit)=>set(all=>({...all,[key]:change(all[key] ?? {})})),[]);
  const write = useCallback((key:string,id:string,value:string)=>patch(key,old=>({...old,values:{...old.values,[id]:value}})),[patch]);
  const choose = useCallback(async (key:string,categoryId:string)=>{
    const target = {id:categoryId,sure:true};
    patch(key,({values})=>({values,target}));
    const answer = await channel<Need[]>({action:'needs',key,categoryId}).then(needs=>({needs}),(e:Error)=>({needs:null,error:e.message}));
    // The answer about a section that is no longer the chosen one is ignored.
    patch(key,old=>old.target===target ? {...old,...answer} : old);
  },[patch]);
  return {edits,write,choose};
}

export function SectionSelect({target,name,disabled,onChoose}:{target:Correction['target']; name:string; disabled?:boolean; onChoose:(categoryId:string)=>void}) {
  const options = !target || target.id in SECTIONS ? OPTIONS : [{value:target.id,label:target.name ?? target.id},...OPTIONS];
  return <Select aria-label={'Sección de '+readableName(name)} showSearch placeholder="Elegir sección" disabled={disabled} value={target?.id} options={options}
    onSelect={onChoose} filterOption={(text,option)=>sectionMatches(text,option?.label ?? '')}/>;
}

/** Los datos que ya se conocen se leen. Los que faltan se escriben. */
export function NeedFields({needs,values={},editable,disabled,write}:{needs:Need[]; values?:Record<string,string>; editable?:boolean; disabled?:boolean; write:(field:string,value:string)=>void}) {
  const [open,show] = useState(false);
  const known = open ? [] : needs.filter(need=>need.value.trim());
  return <>
    {!!known.length && <small>{known.map(need=>need.name+': '+(values[need.id] ?? need.value)).join(', ')}
      {editable && <button type="button" className="mg-link" disabled={disabled} onClick={()=>show(true)}>Cambiar</button>}</small>}
    {needs.length>known.length && <div className="fx-needs">{needs.filter(need=>!known.includes(need)).map(need=>{
      const value = values[need.id] ?? need.value, common = {'aria-label':need.name,disabled,status:value.trim() ? undefined : 'warning' as const};
      return <label className="fx-need" key={need.id}><span>{need.name}</span>
        {need.options ? <Select {...common} showSearch optionFilterProp="label" placeholder="Elegir" value={value || undefined}
            options={need.options.map(option=>({value:option,label:option}))} onChange={(next:string)=>write(need.id,next)}/>
          : <Input {...common} value={value} maxLength={2000} placeholder={need.units && 'Por ejemplo, 10 '+need.units[0]} onChange={e=>write(need.id,e.target.value)}/>}
        {need.hint && <small>{need.hint}</small>}
      </label>;})}</div>}
  </>;
}

/** La sección a la que va y los datos que pide. */
export function SectionFields({base,edit,editable,disabled,choose,write}:{base:Correction; edit?:Edit; editable?:boolean; disabled?:boolean;
  choose:(categoryId:string)=>void; write:(field:string,value:string)=>void}) {
  const {target} = withEdit(base,edit), needs = edit?.target ? edit.needs : base.needs;
  return <>
    <div className="fx-section"><SectionSelect target={target} name={base.name} disabled={disabled} onChoose={choose}/>
      {target?.sure===false && <Tag color="gold">Por confirmar</Tag>}</div>
    {needs ? <NeedFields key={target?.id} needs={needs} values={edit?.values} editable={editable} disabled={disabled} write={write}/>
      : target && <small className={needs===undefined ? undefined : 'mc-negative'}>{needs===undefined ? 'Consultando qué datos pide…'
        : edit?.error ?? 'No se pudo leer qué datos pide esta sección. Consulta otra vez.'}</small>}
  </>;
}

const ICONS = {done:CheckCircleOutlined,refused:CloseCircleOutlined,pending:ClockCircleOutlined};
/** `held`: faltan ajustes para publicar. */
export function OutcomeLine({outcome,held,disabled,again}:{outcome:Outcome; held?:boolean; disabled?:boolean; again?:()=>void}) {
  const Icon = ICONS[outcome.state], offer = outcome.again && again;
  return <div className="fx-outcome" data-state={outcome.state}><span><Icon/> {outcome.text}</span>
    {offer && <Popconfirm title="¿Publicar de nuevo en la sección correcta?" description={AGAIN} okText="Publicar de nuevo" cancelText="Cancelar" onConfirm={again}
      overlayClassName="fx-confirm" disabled={held || disabled}><Button size="small" disabled={held || disabled}>Publicar de nuevo</Button></Popconfirm>}
    {offer && held && <small>Completa primero lo que falta para publicar.</small>}
  </div>;
}

const Title = ({name,href}:{name:string; href?:string|null}) => href ? <a href={href} target="_blank" rel="noopener noreferrer">{name}</a> : <b>{name}</b>;
const facts = (...list:(string|null|undefined|false)[]) => list.filter(Boolean).join(', ');
const label = ({id,name}:Pick<StoreProduct,'id'|'name'>) => readableName(name)+(id.startsWith('combo:') ? ' (combo)' : '');

/** `id` identifica la fila en la pantalla y `key` el producto. */
export type RowActions = {
  pick:(id:string,on:boolean)=>void;
  choose:(id:string,key:string,categoryId:string)=>void;
  write:(id:string,key:string,field:string,value:string)=>void;
  again:(id:string,row:Correction)=>void;
  open:(key:string)=>void;
  edit:(key:string)=>void;
  assign:(id:string,itemId:string,product:StoreProduct)=>void;
};
type RowProps = { id:string; outcome?:Outcome; picked:boolean; disabled?:boolean; act:RowActions };

/** Una publicación por corregir o un producto por publicar. */
export const CorrectionRow = memo(function CorrectionRow({id,base,edit,outcome,picked,disabled,publishing,held,act}:RowProps & {base:Correction; edit?:Edit;
  publishing?:boolean; held?:boolean}) {
  const row = withEdit(base,edit), ready = isReady(row), sent = outcome?.state==='done';
  const about = facts(base.itemId,base.status,base.sold>0 && base.sold+(base.sold===1 ? ' venta' : ' ventas'));
  return <article className="fx-row">
    {row.target ? <Checkbox aria-label={'Marcar '+readableName(base.name)} checked={picked && ready} disabled={disabled || !ready || sent} onChange={e=>act.pick(id,e.target.checked)}/> : <span/>}
    <div>
      <Title name={label({id:base.key,name:base.name})} href={base.permalink}/>
      {about && <small>{about}</small>}
      {base.from && <small>Hoy en {base.from}</small>}
      {base.offer && <small>{facts('Tienda '+formatCurrency(base.offer.price),base.offer.estimate!==undefined && 'Mercado Libre cerca de '+formatCurrency(base.offer.estimate),
        base.offer.stock+(base.offer.stock===1 ? ' unidad' : ' unidades'))}
        {base.key.startsWith('product:') && <button type="button" className="mg-link" onClick={()=>act.edit(base.key)}>Editar producto</button>}</small>}
      {base.review && <div className="fx-notice"><b>{base.review.stage}</b>{base.review.reason && <span>{base.review.reason}</span>}
        {base.review.remedy && <span><b>Qué pide Mercado Libre:</b> {base.review.remedy}</span>}</div>}
      {base.problem && <div className="fx-notice">{base.problem}</div>}
      {base.itemId && (base.review || outcome?.state==='refused') && <button type="button" className="mg-link" onClick={()=>act.open(base.key)}>Abrir ficha</button>}
    </div>
    <div><SectionFields base={base} edit={edit} editable={publishing} disabled={disabled || sent} choose={section=>act.choose(id,base.key,section)}
      write={(field,value)=>act.write(id,base.key,field,value)}/></div>
    {outcome && <OutcomeLine outcome={outcome} held={held} disabled={disabled} again={()=>act.again(id,row)}/>}
  </article>;
});

/** Una publicación que descuenta de otro producto, o que ningún producto tiene. `free`: los que no tienen publicación. */
export const LinkItem = memo(function LinkItem({id,row,free,outcome,picked,disabled,act}:RowProps & {row:LinkRow; free:StoreProduct[]}) {
  const {product,linkedTo} = row, sent = outcome?.state==='done', products = product && !free.some(p=>p.id===product.id) ? [product,...free] : free;
  return <article className="fx-row">
    <Checkbox aria-label={'Marcar '+readableName(row.name)} checked={picked && !!product} disabled={disabled || !product || sent} onChange={e=>act.pick(id,e.target.checked)}/>
    <div>
      <Title name={readableName(row.name)} href={row.permalink}/>
      <small>{facts(row.itemId,row.status)}</small>
      <small>{linkedTo ? 'Hoy descuenta las unidades de '+label(linkedTo) : 'No tiene repuesto en la tienda'}</small>
    </div>
    <div>
      <div className="fx-section"><Select aria-label={'Repuesto de '+readableName(row.name)} showSearch optionFilterProp="label" placeholder="Elegir el repuesto que vende" disabled={disabled || sent}
        value={product?.id} options={products.map(p=>({value:p.id,label:facts(label(p),p.sku)}))}
        onSelect={value=>act.assign(id,row.itemId,products.find(p=>p.id===value)!)}/>{product && !row.sure && <Tag color="gold">Por confirmar</Tag>}</div>
      {product?.itemId && <small>Ese repuesto hoy tiene la publicación {product.itemId}. Se intercambian.</small>}
    </div>
    {outcome && <OutcomeLine outcome={outcome}/>}
  </article>;
});
