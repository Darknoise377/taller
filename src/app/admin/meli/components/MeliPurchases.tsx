'use client';

import { useState } from 'react';
import { Alert, Button, Input, InputNumber, Popconfirm, Select, Tag, message } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { DAY } from '@/lib/meli/analytics';
import { deliveryDate, deliveryStatus, orderTotals, pending, type InboundOrder } from '@/lib/meli/inbound';
import type { Part, Plan } from '@/lib/meli/planning';
import { channel, dateLabel } from './channelTools';

type Line={productId:string;quantity:number|null;unitCost:number|null};
type Props={
  plan:Plan;parts:Part[];sellerId:string;lead:number;initial?:string;
  refresh:(id:string)=>void;
};
type Action='create'|'receive'|'cancel'|'reschedule';
const date=(day:string)=>new Date(day).toLocaleDateString('es-CO',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});
const statusLabels:Record<string,string>={create:'Pedido registrado',receive:'Recepción',reschedule:'Fecha actualizada',cancel:'Saldo cancelado'};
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
  const units=lines.reduce((n,l)=>n+(l.quantity??0),0);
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
      message.success(action==='receive'?'Recepción confirmada. Stock actualizado y sincronización en cola.':statusLabels[action]);
      refresh(result.id);
    } catch(e) {fail((e as Error).message);}
    finally {work('');}
  }
  function confirm(action:Action,title:string,description:string,label:string,allowed:boolean) {
    return <Popconfirm styles={{root:{maxWidth:'min(370px, 94vw)'}}} title={title} description={description} okText="Confirmar" cancelText="Volver"
      disabled={!!busy || !allowed} onConfirm={()=>submit(action)}>
      <Button danger={action==='cancel'} type={action==='create'||action==='receive'?'primary':'default'}
        disabled={!!busy || !allowed} loading={busy===action}>{label}</Button>
    </Popconfirm>;
  }

  return <section className="mb-orders">
    <div className="mc-heading">
      <div><h3>Compras a proveedores</h3><small>Registra pedidos que ya realizaste. El panel no contacta al proveedor.</small></div>
      {creating || order?<Button onClick={reset} disabled={!!busy}>Volver a compras</Button>:
        <Button type="primary" icon={<PlusOutlined/>} onClick={()=>create(true)}>Registrar pedido</Button>}
    </div>
    {error && <Alert type="error" showIcon message={error} action={<Button onClick={()=>refresh(order?.id??'')}>Actualizar plan</Button>}/>}
    {creating?<div className="mb-form">
      <div className="mb-fields">
        <label>Proveedor<Input value={supplier} aria-label="Proveedor" maxLength={120} onChange={e=>setSupplier(e.target.value)} placeholder="Nombre del proveedor"/></label>
        <label>Número de pedido<Input value={reference} aria-label="Número de pedido" maxLength={80} onChange={e=>setReference(e.target.value)} placeholder="Ej. OC-1042"/></label>
        <label>Entrega prevista<Input type="date" aria-label="Entrega prevista" value={expected} onChange={e=>setDate(e.target.value)}/></label>
      </div>
      <Select showSearch optionFilterProp="label" placeholder="Agregar repuesto por nombre o SKU" value={null} aria-label="Agregar repuesto"
        disabled={!!busy || lines.length>=80} onChange={id=>add(String(id))}
        options={parts.filter(p=>!lines.some(l=>l.productId===p.id)).map(p=>({value:p.id,label:p.name+' · '+(p.sku??p.id)}))}/>
      <small>Revisa las cantidades sugeridas y los costos del catálogo. Puedes dejar el costo vacío. Los importes de este pedido no actualizan los costos de las fichas ni de las ventas.</small>
      {lines.map(l=>{
        const p=products.get(l.productId)!;
        return <div className="mb-line" key={l.productId}>
          <div><b>{p.name}</b><small>{p.sku??p.id} · Stock {p.stock} · Sugerido {suggestions.get(p.id)??0}</small></div>
          <label>Unidades<InputNumber aria-label={'Unidades '+p.name} min={1} max={100000} precision={0} value={l.quantity} onChange={quantity=>patch(p.id,{quantity})}/></label>
          <label>Compra unitaria COP<InputNumber aria-label={'Costo '+p.name} min={1} max={1000000000} precision={0} value={l.unitCost} onChange={unitCost=>patch(p.id,{unitCost})}/></label>
          <Button disabled={!!busy} onClick={()=>edit(lines.filter(x=>x!==l))}>Quitar</Button>
        </div>;
      })}
      {expected && expected<today && <Alert type="warning" message="La entrega ya está atrasada. No se descontará de la sugerencia hasta actualizar la fecha o recibirla."/>}
      {lines.some(l=>plan.stock.some(p=>p.id===l.productId && (p.later || p.delayed))) &&
        <Alert type="warning" showIcon message="Hay saldos atrasados o posteriores al plazo para estos repuestos. Verifica los pedidos antes de registrar otro."/>}
      <div className="mc-heading"><div className="mb-total"><b>{units} uds. · {money(amount)}</b>
        <small>{lines.some(l=>l.unitCost==null)?'Importe parcial, hay costos pendientes.':'Valor de la mercancía en COP'}</small></div>
        {confirm('create','¿Registrar el pedido ya realizado?',supplier+' · '+reference+' · '+units+' unidades. Las existencias se conservan hasta recibir la mercancía.','Guardar pedido',ready)}
      </div>
    </div>:order?<OrderDetail order={order} today={today}>
      {order.status==='open' && <>
        <p>Ingresa solo las piezas recibidas ahora que aún no se hayan sumado al inventario de la tienda.</p>
        {order.items.filter(i=>pending(order,i)>0).map(i=><div key={i.productId} className="mb-receipt">
          <div><b>{i.name}</b><small>{i.sku??i.productId} · Pendientes {pending(order,i)} · Stock actual {products.get(i.productId)?.stock??'Sin ficha'}</small></div>
          <label>Recibir ahora<InputNumber aria-label={'Recibir '+i.name} min={0} precision={0} placeholder="0" value={received[i.productId]??null}
            onChange={n=>receive({...received,[i.productId]:n})}/></label>
        </div>)}
        {excessive && <Alert type="error" message="La cantidad debe estar entre cero y el saldo pendiente de cada repuesto."/>}
        <div className="mc-heading">
          <Button disabled={!!busy} onClick={()=>receive(Object.fromEntries(order.items.map(i=>[i.productId,pending(order,i)])))}>Completar cantidades</Button>
          {confirm('receive','¿Sumar '+arrived+' unidades al stock de la tienda?','Se registrará la entrega y se encolará la sincronización de las publicaciones y combos afectados.','Confirmar recepción',arrived>0 && !excessive)}
        </div>
        <details><summary>Reprogramar entrega o cancelar el saldo</summary>
          <div className="mb-receipt">
            <label>Nueva fecha de entrega<Input type="date" value={revised} onChange={e=>reprogram(e.target.value)}/></label>
            {confirm('reschedule','¿Cambiar la fecha de entrega?',revised?'Nueva fecha · '+date(revised):'','Reprogramar',!!revised && revised!==order.expected)}
          </div>
          <div className="mb-receipt">
            <label>Motivo de cancelación<Input maxLength={240} value={reason} onChange={e=>setReason(e.target.value)}/></label>
            {confirm('cancel','¿Cancelar el saldo pendiente?','Se conservan las unidades ya recibidas. Solo se cierra el registro local.','Cancelar saldo',!!reason.trim())}
          </div>
        </details>
      </>}
    </OrderDetail>:<>
      <div className="mi-summary">
        <div><small>Pedidos abiertos</small><b>{open.length}</b></div>
        <div><small>Unidades pendientes</small><b>{totals.reduce((n,t)=>n+t.outstanding,0)}</b></div>
        <div><small>Valor pendiente {missing?'parcial':''}</small><b>{missing && !subtotal?'Sin costo':money(subtotal)}</b></div>
        <div><small>Entregas atrasadas</small><b>{late.length}</b></div>
      </div>
      <div className="mc-actions mc-tools">
        <Input aria-label="Buscar compras" allowClear placeholder="Proveedor, número, SKU o repuesto" value={query} onChange={e=>{search(e.target.value);more(12);}}/>
        <Select aria-label="Filtrar compras" value={filter} onChange={v=>{show(v);more(12);}} options={[
          {value:'all',label:'Todas las compras'},{value:'open',label:'Abiertas'},{value:'late',label:'Atrasadas'},{value:'closed',label:'Cerradas recientes'}]}/>
      </div>
      {list.slice(0,limit).map(o=>{
        const t=orderTotals(o);
        return <div key={o.id} className="mb-order">
          <div><b>{o.supplier} · {o.reference}</b><small>Entrega · {date(o.expected)}</small></div>
          <div><Tag color={o.status!=='open'?'default':o.expected<today?'red':'cyan'}>{deliveryStatus(o,today)}</Tag>
            <small>{t.received} de {t.ordered} recibidas</small></div>
          <div><small>Saldo por recibir</small><b>{t.outstanding} uds.</b> · {t.missing?'Costo incompleto':money(t.amount)}</div>
          <Button onClick={()=>select(o.id)}>{o.status==='open'?'Gestionar':'Ver historial'}</Button>
        </div>;
      })}
      {!list.length && <div className="mc-empty">{orders.length?'No hay pedidos para este filtro.':'Registra tu primera compra para descontar del plan las unidades que están por llegar.'}</div>}
      {list.length>limit && <Button onClick={()=>more(limit+20)}>Mostrar más</Button>}
      <small>Incluye todos los pedidos abiertos y los últimos 30 cerrados. Los valores reflejan la mercancía registrada, sin gastos adicionales.</small>
    </>}
  </section>;
}

function OrderDetail({order,today,children}:{order:InboundOrder;today:string;children:React.ReactNode}) {
  const t=orderTotals(order);
  const names=new Map(order.items.map(i=>[i.productId,i.name]));
  return <div className="mb-form">
    {order.status==='open' && order.expected<today && <Alert type="warning" showIcon
      message="Entrega atrasada. El plan no descuenta el saldo de este pedido hasta reprogramarlo dentro del plazo o recibirlo."/>}
    <div className="mi-summary">
      <div><small>{order.supplier}</small><b>{order.reference}</b></div>
      <div><small>{deliveryStatus(order,today)}</small><b>{date(order.expected)}</b></div>
      <div><small>Unidades recibidas</small><b>{t.received} de {t.ordered}</b></div>
      <div><small>{t.cancelled?'Unidades canceladas':'Unidades pendientes'}</small><b>{t.cancelled||t.outstanding}</b></div>
    </div>
    {order.items.map(i=><div className="mc-heading" key={i.productId}><span>{i.name} · {i.sku??i.productId}</span>
      <small>{i.received} de {i.ordered} recibidas · {i.unitCost?money(i.unitCost)+' / ud.':'Sin costo'}</small></div>)}
    {children}
    <h3>Historial del pedido</h3>
    {order.events.map((e,i)=><div className="mc-line" key={i}><span><b>{statusLabels[e.action]}</b>
      <small>{e.details.reason??(e.details.expected?'Entrega · '+date(e.details.expected):
        e.details.lines?.map(l=>names.get(l.productId)+' × '+l.quantity).join(' · '))}</small></span>
      <small>{dateLabel(e.createdAt)} · Bogotá</small></div>)}
  </div>;
}
