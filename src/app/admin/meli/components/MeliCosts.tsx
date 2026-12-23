'use client';

import { useMemo, useRef, useState } from 'react';
import { Alert, Button, Popconfirm, Progress, Tag, message } from 'antd';
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { batchLimit, keyFor, type CostLine, type CostPreview } from '@/lib/meli/costImport';
import type { Sale } from '@/lib/meli/analytics';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { channel } from './channelTools';
import { downloadCosts, readCosts } from './costWorkbook';

const amount=(value:number|null)=>value==null?'Sin dato':money(value);

function Coverage({title,total,known,note}:{title:string;total:number;known:number;note:string}) {
  return <div className="mf-coverage">
    <div className="mc-heading"><b>{title}</b><span>{known} de {total}</span></div>
    <Progress percent={total?Math.floor(known*100/total):0} strokeColor="#088172" showInfo={false}/>
    <small>{total ? total-known+' pendientes · '+note : 'Sin registros para revisar'}</small>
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
    try {await downloadCosts(lines);} catch {message.error('No se pudo generar la plantilla.');}
    finally {setBusy('');}
  }
  async function inspect(file:File) {
    reset();setBusy('read');
    try {
      if (!/\.xlsx$/i.test(file.name) || file.size>3000000) throw Error('Elige un archivo .xlsx de hasta 3 MB.');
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
      message.success('Lote #'+result.batch+' guardado · Repuestos '+result.products+' · Ventas '+result.orders,7);
      reset();refresh();
    } catch (e) {setFailure((e as Error).message || 'Actualiza el plan para comprobar el resultado.');}
    finally {setBusy('');}
  }
  return <section className="mf-costs">
    <div className="mc-heading"><h3>Costos por Excel</h3><Tag color="cyan">Pesos colombianos</Tag></div>
    <div className="mf-grid">
      <Coverage title="Repuestos con costo" total={products.length} known={products.filter(p=>p.cost!=null && p.cost>0).length} note="Catálogo y componentes"/>
      <Coverage title="Ventas con costos" total={orders.length} known={orders.filter(o=>o.cost!=null && o.cost>0 && o.preparation!=null && o.preparation>=0).length} note="Compra y preparación del período"/>
    </div>
    <p>Descarga la plantilla y completa las columnas verdes con pesos enteros. Las celdas vacías conservan el valor guardado.</p>
    <div className="mf-instructions">
      <div><b>Repuestos</b><small>Compra por unidad para ventas futuras. Un combo toma el costo de sus componentes.</small></div>
      <div><b>Ventas</b><small>Compra total y preparación por orden pagada del período. Excluye comisión y flete. Usa 0 si no hubo preparación.</small></div>
    </div>
    <div className="mc-actions">
      <Button icon={<DownloadOutlined/>} disabled={!!busy || !lines.length} loading={busy==='download'} onClick={download}>Descargar plantilla</Button>
      <input type="file" ref={fileInput} hidden accept=".xlsx" onChange={e=>{
        const file=e.target.files?.[0];e.target.value='';if(file)void inspect(file);
      }}/>
      <Button type="primary" icon={<UploadOutlined/>} disabled={!!busy || !lines.length} loading={busy==='read'} onClick={()=>fileInput.current?.click()}>Revisar Excel</Button>
    </div>
    <small>Hasta {batchLimit} cambios por lote y 3 MB. El archivo se lee aquí. Solo se envían las filas que confirmes.</small>
    {failure && <Alert type="error" showIcon message={failure} action={<Button onClick={refresh}>Actualizar plan</Button>}/>}
    {preview && <div className="mf-preview" aria-live="polite">
      <div className="mc-heading"><h3>Revisión del lote</h3><Button disabled={!!busy} onClick={reset}>Descartar</Button></div>
      <p>Repuestos por cambiar <b>{edits}</b> · Ventas por cambiar <b>{changed.length-edits}</b> · Sin cambios <b>{preview.unchanged}</b></p>
      {errors.length>0 ? <Alert type="error" showIcon message="Corrige el archivo y vuelve a revisarlo. No se guardó ningún cambio."
        description={<div className="mf-errors">{errors.map((e,i)=><div key={i}>{e}</div>)}</div>}/> :
        !changed.length && <Alert type="info" message="No hay valores nuevos en la plantilla."/>}
      {changed.slice(0,limit).map(c=>{
        const sale=c.kind==='order'?byId.get(c.id):undefined;
        const contribution=sale?.net!=null && !sale.estimatedCommission && !sale.estimatedShipping
          ? sale.net-c.next-c.nextPreparation! : null;
        return <div key={keyFor(c)} className="mf-change">
          <div><b>{c.kind==='order'?'Orden #'+c.id:c.name}</b><small>{c.kind==='order'?c.name:c.ref||c.id}</small></div>
          <div><small>{sale?'Compra total':'Compra por unidad'}</small>{amount(c.cost)} → <b>{money(c.next)}</b></div>
          {sale && <><div><small>Preparación</small>{amount(c.preparation)} → <b>{amount(c.nextPreparation)}</b></div>
            <div><small>Contribución prevista</small><b className={contribution!=null && contribution<0?'mc-negative':''}>{contribution==null?'Cargos pendientes':money(contribution)}</b></div></>}
        </div>;
      })}
      {changed.length>limit && <Button onClick={()=>show(limit+30)}>Ver más cambios</Button>}
      {canSave && <div className="mc-heading">
        <small>El lote modifica costos locales. Puede afectar cotizaciones futuras. El stock y los precios publicados se conservan.</small>
        <Popconfirm title="¿Guardar todos los costos revisados?" description="Las ventas editadas cambiarán los resultados históricos."
          okText="Confirmar lote" cancelText="Cancelar" onConfirm={save}>
          <Button type="primary" loading={busy==='save'} disabled={!!busy}>Guardar lote ({changed.length})</Button>
        </Popconfirm>
      </div>}
    </div>}
  </section>;
}
