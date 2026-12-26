'use client';

import { useCallback, useRef, useState } from 'react';
import { Alert, Button, Input, Popconfirm, Select, Tag } from 'antd';
import { readableName } from '@/lib/catalog/partName';
import type { FitReport, SheetDetail } from '@/lib/meli/editorial';
import type { Score } from '@/lib/meli/quality';
import { channel, useChannel } from './channelTools';
import MeliQualityList, { type SheetRow } from './MeliQualityList';
import MeliSheetEditor from './MeliSheetEditor';
import { message } from './notify';

export function CompatibilityPanel({itemId}:{itemId:string}) {
  const {data,status,refresh} = useChannel<FitReport>({action:'fit',itemId});
  const [search,filter] = useState('');
  const [limit,show] = useState(8);
  const [busy,setBusy] = useState(false);
  const matches = (data?.products ?? []).filter(p => [p.catalog_product_id,p.catalog_product_name,p.note].join(' ')
    .toLowerCase().includes(search.toLowerCase().trim()));
  const accept = async () => {
    if (!data || busy) return;
    setBusy(true);
    try {
      const result = await channel<{created?:number; failed:number}>({action:'accept',itemId,catalogId:data.catalogId,confirm:true});
      if (result.failed) message.warning('Se agregaron '+(result.created??'algunas')+' motos y '+result.failed+' no. Revísalas en Mercado Libre.');
      else message.success(result.created!=null ? 'Se agregaron '+result.created+' motos.' : 'Mercado Libre recibió las motos. Actualiza en un momento para verlas.');
      refresh();
    } catch (e) { message.error((e as Error).message); }
    finally { setBusy(false); }
  };
  return <section>
    <div className="mc-heading"><h3>Motos a las que le sirve</h3><Button onClick={refresh} disabled={busy}>Actualizar</Button></div>
    <p>Es lo que ve el comprador en la publicación. Si solo sale la marca, no quiere decir que sirva para todos sus modelos.</p>
    {status}
    {data && <>
      {data.incomplete && <Alert type="warning" message="Mercado Libre dice que faltan motos." showIcon/>}
      {data.pending && <div className="mg-callout">
        <b>Mercado Libre propone más motos</b>
        <p>Se aceptan todas juntas. Míralas primero en Mercado Libre: esta lista solo muestra las que ya tiene la publicación.</p>
        <Popconfirm title="¿Ya las revisaste en Mercado Libre?" description="Se agregan todas a la publicación."
          onConfirm={accept} okText="Aceptarlas todas" cancelText="Cancelar">
          <Button loading={busy}>Aceptarlas todas</Button>
        </Popconfirm>
      </div>}
      {data.universal && <Tag color="blue">Universal</Tag>}
      {!data.available ? <p>Mercado Libre no deja ver las motos de esta publicación.</p> : !!data.products.length ? <>
        <Input allowClear aria-label="Buscar una moto" placeholder="Buscar una moto" value={search}
          onChange={e=>{filter(e.target.value);show(8);}}/>
        {matches.slice(0,limit).map((p,i)=><div className="mc-line" key={(p.catalog_product_id ?? 'group')+i}>
          <span><b>{p.catalog_product_name || p.catalog_product_id || 'Moto sin nombre'}</b>
            {p.total!=null && <small>{p.total} modelos</small>}
            {p.note && <small>{p.note}</small>}
            {p.restrictions?.map(r=><small key={r.attribute_id}>Solo {r.attribute_values?.flatMap(a=>a.values?.map(v=>v.value_name)).join(', ')}</small>)}
          </span>
        </div>)}
        {!matches.length && <p>Ninguna coincide con lo que buscas.</p>}
        {matches.length>limit && <Button onClick={()=>show(limit+8)}>Ver más</Button>}
      </> : <p>Todavía no tiene motos.</p>}
    </>}
  </section>;
}

export default function MeliSheets({initialKey:key,onSelect}:{initialKey?:string; onSelect:(key?:string)=>void}) {
  const catalog = useChannel<SheetRow[]>({action:'catalog'});
  const [versions,remember] = useState<Record<string,number>>({});
  const [scores,keep] = useState<Record<string,Score>>({});
  const unsaved = useRef(false);
  const track = useCallback((dirty:boolean)=>{unsaved.current = dirty;},[]);
  const detail = useChannel<SheetDetail>(key ? {action:'sheet',key} : null);
  const rows = catalog.data ?? [];
  const approved = rows.filter(r=>versions[r.key] || r.version).length;
  const go = (next?:string) => {
    if (unsaved.current && !window.confirm('La ficha tiene cambios sin guardar. ¿Quieres salir sin guardarlos?')) return;
    if (!next && Object.keys(versions).length) catalog.refresh();
    onSelect(next);
  };
  return <div className="meli-control mg-area">
    <section className="mg-form"><div className="mc-heading"><h2>Fichas</h2>{rows.length>0 && <Tag>{approved} de {rows.length} guardadas</Tag>}</div>
      <p>El nombre, la descripción, los datos técnicos y las fotos que mira el comprador antes de decidir.</p>
      {catalog.status}
      <div className="mq-pick">
        <Select aria-label="Elegir ficha" placeholder="Buscar un repuesto o un combo" showSearch optionFilterProp="label"
          value={key} loading={catalog.loading} onChange={go}
          options={rows.map(r=>({value:r.key,label:readableName(r.name)+(r.key.startsWith('combo:')?', combo':'')+(r.itemId?', '+r.itemId:'')+
            (versions[r.key] || r.version?', guardada':'')}))}/>
        {key && <Button onClick={()=>go()}>Volver a la lista</Button>}
      </div>
    </section>
    {!key && catalog.data && <MeliQualityList rows={rows} scores={scores} open={go}
      keep={list=>keep(old=>({...old,...Object.fromEntries(list.map(x=>[x.itemId,x]))}))}/>}
    {detail.status}
    {detail.data && key && <MeliSheetEditor key={key} recordKey={key} initial={detail.data} onDirty={track} reload={detail.refresh}
      onSave={v=>remember({...versions,[key]:v})}/>}
    {detail.data?.itemId && <CompatibilityPanel itemId={detail.data.itemId}/>}
  </div>;
}
