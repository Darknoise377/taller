'use client';

import { useState } from 'react';
import { Alert, Button, Input, InputNumber, Popconfirm, Select, Tag } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { DAY } from '@/lib/meli/analytics';
import { deliveryDate, deliveryStatus, orderTotals, pending, type InboundOrder } from '@/lib/meli/inbound';
import type { Part, Plan } from '@/lib/meli/planning';
import { readableName } from '@/lib/catalog/partName';
import { dayName } from '@/lib/panel/period';
import { plural } from '../../ui/charts';
import { channel, lineDate } from './channelTools';
import { message } from './notify';

type Line={productId:string;quantity:number|null;unitCost:number|null};
type Props={
  plan:Plan;parts:Part[];sellerId:string;lead:number;initial?:string;
  refresh:(id:string)=>void;
};
type Action='create'|'receive'|'cancel'|'reschedule';
/** «2026-12-26» as «26 de diciembre». */
const date=(day:string)=>dayName(Date.parse(day+'T12:00:00Z'));
const units=(count:number)=>plural(count,'unidad','unidades');
const statusLabels:Record<string,string>={create:'Pedido anotado',receive:'Llegaron unidades',reschedule:'Cambió la fecha',cancel:'Se canceló lo que faltaba'};
const valid=(v:number|null,max:number)=>v!=null && Number.isSafeInteger(v) && v>=1 && v<=max;

export default function MeliPurchases({plan,parts,sellerId,lead,initial,refresh}:Props) {
  const orders=plan.inboundOrders;
  const today=deliveryDate(plan.window.end);
  const [selected,select]=useState(initial);
  const [creating,create]=useState(initial==='new');
  const [supplier,setSupplier]=useState('');
  const [reference,setReference]=useState('');
  const [expected,setDate]=useState(deliveryDate(plan.window.end+lead*DAY));
  const [lines,edit]=useState<Line[]>([]);
  const [received,receive]=useState<Record<string,number|null>>({});
  const [reason,setReason]=useState('');
  const [revised,reprogram]=useState('');
  const [busy,work]=useState('');
  const [error,fail]=useState('');
  const [filter,show]=useState('all');
  const [query,search]=useState('');
  const [limit,more]=useState(12);
  const products=new Map(parts.map(p=>[p.id,p]));
  const suggestions=new Map(plan.stock.map(p=>[p.id,p.buy]));
  const open=orders.filter(o=>o.status==='open');
  const late=open.filter(o=>o.expected<today);
  const totals=open.map(orderTotals);
  const subtotal=totals.reduce((n,t)=>n+t.amount,0);
  const missing=totals.reduce((n,t)=>n+t.missing,0);
  const order=orders.find(o=>o.id===selected);
  const list=orders.filter(o=>(filter==='all'||(filter==='late'?o.status==='open' && o.expected<today:
    filter==='open'?o.status==='open':o.status!=='open')) &&
    [o.reference,o.supplier,...o.items.flatMap(i=>[i.name,i.sku])].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const patch=(id:string,next:Partial<Line>)=>edit(old=>old.map(l=>l.productId===id?{...l,...next}:l));
  function add(id:string) {
    const part=products.get(id);
    if (!part || lines.some(l=>l.productId===id)) return;
    edit([...lines,{productId:id,quantity:suggestions.get(id)||1,unitCost:part.cost || null}]);
  }
  const count=lines.reduce((n,l)=>n+(l.quantity??0),0);
  const amount=lines.reduce((n,l)=>n+(l.quantity??0)*(l.unitCost??0),0);
  const ready=!!supplier.trim() && !!reference.trim() && !!expected && !!lines.length &&
    lines.every(l=>valid(l.quantity,100000) && (l.unitCost==null || valid(l.unitCost,1000000000)));
  const arriving=order?.items.flatMap(i=>received[i.productId]?
    [{productId:i.productId,quantity:received[i.productId]!}]:[])??[];
  const excessive=order?.items.some(i=>received[i.productId]!=null &&
    (!Number.isSafeInteger(received[i.productId]) || received[i.productId]!<0 || received[i.productId]!>pending(order,i)));
  const arrived=arriving.reduce((n,l)=>n+l.quantity,0);
  const reset=()=>{select(undefined);create(false);receive({});reprogram('');setReason('');fail('');};
  async function submit(action:Action) {
    if (busy) return;
    const body=action==='create'?{supplier,reference,expected,lines}:
      {id:order?.id,version:order?.version,...(action==='receive'?{lines:arriving}:action==='cancel'?{reason}:{expected:revised})};
    work(action);fail('');
    try {
      const result=await channel<{id:string}>({action,sellerId,confirm:true,...body},undefined,'/api/admin/meli/inbound');
      message.success(action==='receive'?'Las unidades ya están en la tienda y van camino a Mercado Libre.':statusLabels[action]+'.');
      refresh(result.id);
    } catch(e) {fail((e as Error).message);}
    finally {work('');}
  }
  function confirm(action:Action,title:string,description:string,label:string,allowed:boolean) {
    return <Popconfirm styles={{root:{maxWidth:'min(370px, 94vw)'}}} title={title} description={description} okText={label} cancelText="Volver"
      disabled={!!busy || !allowed} onConfirm={()=>submit(action)}>
      <Button danger={action==='cancel'} type={action==='create'||action==='receive'?'primary':'default'}
        disabled={!!busy || !allowed} loading={busy===action}>{label}</Button>
    </Popconfirm>;
  }

  return <section className="mb-orders">
    <div className="mc-heading">
      <div><h3>Pedidos a proveedores</h3><small>Anota lo que ya pediste. El panel no le escribe al proveedor.</small></div>
      {creating || order?<Button onClick={reset} disabled={!!busy}>Volver a los pedidos</Button>:
        <Button type="primary" icon={<PlusOutlined/>} onClick={()=>create(true)}>Anotar un pedido</Button>}
    </div>
    {error && <Alert type="error" showIcon message={error} action={<Button onClick={()=>refresh(order?.id??'')}>Actualizar</Button>}/>}
    {creating?<div className="mb-form">
      <div className="mb-fields">
        <label>Proveedor<Input value={supplier} aria-label="Proveedor" maxLength={120} onChange={e=>setSupplier(e.target.value)} placeholder="A quién le compraste"/></label>
        <label>Número de pedido<Input value={reference} aria-label="Número de pedido" maxLength={80} onChange={e=>setReference(e.target.value)} placeholder="El de la factura o el que tú uses"/></label>
        <label>Cuándo llega<Input type="date" aria-label="Cuándo llega" value={expected} onChange={e=>setDate(e.target.value)}/></label>
      </div>
      <Select showSearch optionFilterProp="label" placeholder="Agregar un repuesto" value={null} aria-label="Agregar un repuesto"
        disabled={!!busy || lines.length>=80} onChange={id=>add(String(id))}
        options={parts.filter(p=>!lines.some(l=>l.productId===p.id)).map(p=>({value:p.id,label:readableName(p.name)+(p.sku?', '+p.sku:'')}))}/>
      <small>Revisa las cantidades y los costos. El costo puede quedar vacío, y el que escribas aquí no cambia el de la ficha del repuesto.</small>
      {lines.map(l=>{
        const p=products.get(l.productId)!;
        return <div className="mb-line" key={l.productId}>
          <div><b>{readableName(p.name)}</b><small>Te quedan {p.stock}{!!suggestions.get(p.id) && '. Conviene comprar '+suggestions.get(p.id)}</small></div>
          <label>Unidades<InputNumber aria-label={'Unidades de '+readableName(p.name)} min={1} max={100000} precision={0} value={l.quantity} onChange={quantity=>patch(p.id,{quantity})}/></label>
          <label>Costo de cada una<InputNumber prefix="$" aria-label={'Costo de '+readableName(p.name)} min={1} max={1000000000} precision={0} value={l.unitCost} onChange={unitCost=>patch(p.id,{unitCost})}/></label>
          <Button disabled={!!busy} onClick={()=>edit(lines.filter(x=>x!==l))}>Quitar</Button>
        </div>;
      })}
      {expected && expected<today && <Alert type="warning" message="Esa fecha ya pasó. El pedido no se descuenta de lo que debes comprar hasta que llegue o cambies la fecha."/>}
      {lines.some(l=>plan.stock.some(p=>p.id===l.productId && (p.later || p.delayed))) &&
        <Alert type="warning" showIcon message="Ya hay un pedido atrasado o que llega tarde de alguno de estos repuestos. Míralo antes de anotar otro."/>}
      <div className="mc-heading"><div className="mb-total"><b>{units(count)}{amount>0 && ' por '+money(amount)}</b>
        <small>{lines.some(l=>l.unitCost==null)?'Falta el costo de algún repuesto.':'Sin contar lo que cobre el proveedor por el envío.'}</small></div>
        {confirm('create','¿Guardar este pedido?',supplier+', pedido '+reference+', '+units(count)+'. Se suman a la tienda cuando lleguen.','Guardar el pedido',ready)}
      </div>
    </div>:order?<OrderDetail order={order} today={today}>
      {order.status==='open' && <>
        <p>Escribe lo que llegó. Si ya lo sumaste en la ficha del repuesto, no lo escribas aquí.</p>
        {order.items.filter(i=>pending(order,i)>0).map(i=><div key={i.productId} className="mb-receipt">
          <div><b>{readableName(i.name)}</b><small>Faltan por llegar {pending(order,i)}. {products.has(i.productId)?'En la tienda quedan '+products.get(i.productId)!.stock+'.':'Ese repuesto ya no está en la tienda.'}</small></div>
          <label>Llegaron<InputNumber aria-label={'Llegaron de '+readableName(i.name)} min={0} precision={0} placeholder="0" value={received[i.productId]??null}
            onChange={n=>receive({...received,[i.productId]:n})}/></label>
        </div>)}
        {excessive && <Alert type="error" message="No puede llegar más de lo que falta de cada repuesto."/>}
        <div className="mc-heading">
          <Button disabled={!!busy} onClick={()=>receive(Object.fromEntries(order.items.map(i=>[i.productId,pending(order,i)])))}>Llegó todo</Button>
          {confirm('receive','¿Sumar '+units(arrived)+' a la tienda?','También se envían a las publicaciones y los combos que las usan.','Sumarlas a la tienda',arrived>0 && !excessive)}
        </div>
        <details><summary>Cambiar la fecha o cancelar lo que falta</summary>
          <div className="mb-receipt">
            <label>Nueva fecha<Input type="date" value={revised} onChange={e=>reprogram(e.target.value)}/></label>
            {confirm('reschedule','¿Cambiar la fecha?',revised?'Llegaría el '+date(revised)+'.':'','Cambiar la fecha',!!revised && revised!==order.expected)}
          </div>
          <div className="mb-receipt">
            <label>Por qué se cancela<Input maxLength={240} value={reason} onChange={e=>setReason(e.target.value)}/></label>
            {confirm('cancel','¿Cancelar lo que falta por llegar?','Lo que ya llegó se queda. Al proveedor le avisas tú.','Cancelar lo que falta',!!reason.trim())}
          </div>
        </details>
      </>}
    </OrderDetail>:<>
      <div className="mi-summary">
        <div><small>Pedidos por llegar</small><b>{open.length}</b></div>
        <div><small>Unidades por llegar</small><b>{totals.reduce((n,t)=>n+t.outstanding,0)}</b></div>
        <div><small>{missing?'Valen, sin contar las que no tienen costo':'Valen'}</small><b>{missing && !subtotal?'Falta el costo':money(subtotal)}</b></div>
        <div><small>Pedidos atrasados</small><b>{late.length}</b></div>
      </div>
      <div className="mc-actions mc-tools">
        <Input aria-label="Buscar pedidos" allowClear placeholder="Proveedor, número o repuesto" value={query} onChange={e=>{search(e.target.value);more(12);}}/>
        <Select aria-label="Qué pedidos ver" value={filter} onChange={v=>{show(v);more(12);}} options={[
          {value:'all',label:'Todos los pedidos'},{value:'open',label:'Por llegar'},{value:'late',label:'Atrasados'},{value:'closed',label:'Terminados'}]}/>
      </div>
      {list.slice(0,limit).map(o=>{
        const t=orderTotals(o);
        return <div key={o.id} className="mb-order">
          <div><b>{o.supplier}</b><small>Pedido {o.reference}{o.status==='open' && (o.expected<today?', debía llegar el ':', llega el ')+date(o.expected)}</small></div>
          <div><Tag color={o.status!=='open'?'default':o.expected<today?'red':'cyan'}>{deliveryStatus(o,today)}</Tag>
            <small>Llegaron {t.received} de {t.ordered}</small></div>
          <div><small>Falta por llegar</small><b>{units(t.outstanding)}</b>{t.outstanding>0 && <small>{t.missing?'Falta algún costo':money(t.amount)}</small>}</div>
          <Button onClick={()=>select(o.id)}>{o.status==='open'?'Abrir':'Ver'}</Button>
        </div>;
      })}
      {!list.length && <div className="mc-empty">{orders.length?'Nada coincide con lo que elegiste.':'Cuando le pidas algo a un proveedor, anótalo aquí y se descuenta de lo que debes comprar.'}</div>}
      {list.length>limit && <Button onClick={()=>more(limit+20)}>Mostrar más</Button>}
      {orders.length>0 && <small>Salen todos los que están por llegar y los últimos 30 terminados.</small>}
    </>}
  </section>;
}

function OrderDetail({order,today,children}:{order:InboundOrder;today:string;children:React.ReactNode}) {
  const t=orderTotals(order);
  const names=new Map(order.items.map(i=>[i.productId,i.name]));
  return <div className="mb-form">
    {order.status==='open' && order.expected<today && <Alert type="warning" showIcon
      message="Este pedido está atrasado. No se descuenta de lo que debes comprar hasta que llegue o cambies la fecha."/>}
    <div className="mi-summary">
      <div><small>{order.supplier}</small><b>{order.reference}</b></div>
      <div><small>{deliveryStatus(order,today)}</small><b>{date(order.expected)}</b></div>
      <div><small>Llegaron</small><b>{t.received} de {t.ordered}</b></div>
      <div><small>{t.cancelled?'Se cancelaron':'Faltan por llegar'}</small><b>{t.cancelled||t.outstanding}</b></div>
    </div>
    {order.items.map(i=><div className="mc-heading" key={i.productId}><span>{readableName(i.name)}</span>
      <small>Llegaron {i.received} de {i.ordered}{i.unitCost?', a '+money(i.unitCost)+' cada una':', sin costo'}</small></div>)}
    {children}
    <h3>Historial del pedido</h3>
    {order.events.map((e,i)=><div className="mc-line" key={i}><span><b>{statusLabels[e.action]}</b>
      <small>{e.details.reason??(e.details.expected?'Llegaría el '+date(e.details.expected):
        e.details.lines?.map(l=>l.quantity+' de '+readableName(names.get(l.productId)??'un repuesto que ya no está')).join(', '))}</small></span>
      <small>{lineDate(e.createdAt)}</small></div>)}
  </div>;
}
