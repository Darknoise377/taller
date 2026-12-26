'use client';

import { useMemo, useRef, useState } from 'react';
import { Alert, Button, Popconfirm, Progress } from 'antd';
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { batchLimit, keyFor, type CostLine, type CostPreview } from '@/lib/meli/costImport';
import type { Sale } from '@/lib/meli/analytics';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { readableName } from '@/lib/catalog/partName';
import { plural } from '../../ui/charts';
import { channel } from './channelTools';
import { downloadCosts, readCosts } from './costWorkbook';
import { message } from './notify';

/** What it was, only when it was something, and what it will be. */
function Change({from,to}:{from:number|null;to:number|null}) {
  return <><b>{to==null?'—':money(to)}</b>{from!=null && from!==to && <small>Antes {money(from)}</small>}</>;
}

function Coverage({title,total,known,note}:{title:string;total:number;known:number;note:string}) {
  return <div className="mf-coverage">
    <div className="mc-heading"><b>{title}</b><span>{known} de {total}</span></div>
    <Progress percent={total?Math.floor(known*100/total):0} strokeColor="var(--good)" showInfo={false}/>
    <small>{!total ? 'No hay nada que revisar' : total===known ? 'Están todos' : 'Faltan '+(total-known).toLocaleString('es-CO')+'. '+note}</small>
  </div>;
}

export default function MeliCosts({lines,sales,refresh}:{lines:CostLine[];sales:Sale[];refresh:()=>void}) {
  const fileInput=useRef<HTMLInputElement>(null);
  const [busy,setBusy]=useState('');
  const [failure,setFailure]=useState('');
  const [preview,setPreview]=useState<CostPreview>();
  const [limit,show]=useState(12);
  const products=lines.filter(l=>l.kind==='product');
  const orders=lines.filter(l=>l.kind==='order');
  const byId=useMemo(()=>new Map(sales.map(s=>[s.order.meliOrderId,s])),[sales]);
  const changed=preview?.changes??[];
  const edits=changed.filter(c=>c.kind==='product').length;
  const errors=preview?.errors??[];
  const canSave=changed.length>0 && !errors.length && !failure;
  const reset=()=>{setPreview(undefined);setFailure('');show(12);};

  async function download() {
    setBusy('download');
    try {await downloadCosts(lines);} catch {message.error('No se pudo preparar el Excel. Intenta otra vez.');}
    finally {setBusy('');}
  }
  async function inspect(file:File) {
    reset();setBusy('read');
    try {
      if (!/\.xlsx$/i.test(file.name) || file.size>3000000) throw Error('Elige el Excel que descargaste aquí. Puede pesar hasta 3 MB.');
      setPreview(await readCosts(await file.arrayBuffer(),lines));
    } catch (e) {setFailure((e as Error).message);}
    finally {setBusy('');}
  }
  async function save() {
    if (busy || !canSave) return;
    setBusy('save');
    try {
      const result=await channel<{batch:number;products:number;orders:number}>(
        {changes:changed,confirm:true},undefined,'/api/admin/meli/costs');
      message.success('Guardamos el costo de '+[result.products && plural(result.products,'repuesto','repuestos'),result.orders && plural(result.orders,'venta','ventas')].filter(Boolean).join(' y de ')+'.',7);
      reset();refresh();
    } catch (e) {setFailure((e as Error).message || 'Actualiza para ver si se guardó.');}
    finally {setBusy('');}
  }
  return <section className="mf-costs">
    <h3>Costos por Excel</h3>
    <div className="mf-grid">
      <Coverage title="Repuestos con costo" total={products.length} known={products.filter(p=>p.cost!=null && p.cost>0).length} note="Sin el costo no se sabe cuánto ganas."/>
      <Coverage title="Ventas con costos" total={orders.length} known={orders.filter(o=>o.cost!=null && o.cost>0 && o.preparation!=null && o.preparation>=0).length} note="Son las ventas de estos días."/>
    </div>
    <p>Descarga el Excel, llena las columnas verdes en pesos, sin puntos ni centavos, y vuelve a cargarlo. Lo que dejes vacío queda como está.</p>
    <div className="mf-instructions">
      <div><b>Repuestos</b><small>Lo que te cuesta cada uno. Vale para las ventas que vengan. El costo de un combo es la suma de lo que trae.</small></div>
      <div><b>Ventas</b><small>Lo que te costó todo lo que iba en la venta, y la preparación (bolsa, caja). La comisión y el envío no van aquí. Si no gastaste en preparación, escribe 0.</small></div>
    </div>
    <div className="mc-actions">
      <Button icon={<DownloadOutlined/>} disabled={!!busy || !lines.length} loading={busy==='download'} onClick={download}>Descargar el Excel</Button>
      <input type="file" ref={fileInput} hidden accept=".xlsx" onChange={e=>{
        const file=e.target.files?.[0];e.target.value='';if(file)void inspect(file);
      }}/>
      <Button type="primary" icon={<UploadOutlined/>} disabled={!!busy || !lines.length} loading={busy==='read'} onClick={()=>fileInput.current?.click()}>Cargar el Excel</Button>
    </div>
    <small>Caben {batchLimit} cambios por archivo. No se guarda nada hasta que lo confirmes.</small>
    {failure && <Alert type="error" showIcon message={failure} action={<Button onClick={refresh}>Actualizar</Button>}/>}
    {preview && <div className="mf-preview" aria-live="polite">
      <div className="mc-heading"><h3>Revisa antes de guardar</h3><Button disabled={!!busy} onClick={reset}>Descartar</Button></div>
      <p>Cambian <b>{plural(edits,'repuesto','repuestos')}</b> y <b>{plural(changed.length-edits,'venta','ventas')}</b>. {preview.unchanged===1?'Una fila queda igual.':preview.unchanged+' filas quedan igual.'}</p>
      {errors.length>0 ? <Alert type="error" showIcon message="No se guardó nada. Corrige el Excel y vuelve a cargarlo."
        description={<div className="mf-errors">{errors.map((e,i)=><div key={i}>{e}</div>)}</div>}/> :
        !changed.length && <Alert type="info" message="El Excel no trae costos nuevos."/>}
      {changed.slice(0,limit).map(c=>{
        const sale=c.kind==='order'?byId.get(c.id):undefined;
        const contribution=sale?.net!=null && !sale.estimatedCommission && !sale.estimatedShipping
          ? sale.net-c.next-c.nextPreparation! : null;
        return <div key={keyFor(c)} className="mf-change">
          <div><b>{c.kind==='order'?'Venta '+c.id:readableName(c.name)}</b><small>{c.kind==='order'?c.name:c.ref}</small></div>
          <div><small>{sale?'Costo de compra':'Costo por unidad'}</small><Change from={c.cost} to={c.next}/></div>
          {sale && <><div><small>Preparación</small><Change from={c.preparation} to={c.nextPreparation}/></div>
            <div><small>Ganancia</small><b className={contribution!=null && contribution<0?'mc-negative':''}>{contribution==null?'Falta un cobro por confirmar':money(contribution)}</b></div></>}
        </div>;
      })}
      {changed.length>limit && <Button onClick={()=>show(limit+30)}>Ver más</Button>}
      {canSave && <div className="mc-heading">
        <small>Los precios publicados y las unidades no cambian.</small>
        <Popconfirm title="¿Guardar estos costos?" description={changed.length>edits?'Cambia la ganancia de las ventas que corregiste.':'Valen para las ventas que vengan.'}
          okText="Guardar" cancelText="Cancelar" onConfirm={save}>
          <Button type="primary" loading={busy==='save'} disabled={!!busy}>Guardar {plural(changed.length,'costo','costos')}</Button>
        </Popconfirm>
      </div>}
    </div>}
  </section>;
}
