'use client';

import { useCallback, useRef, useState } from 'react';
import { Alert, Button, Input, Popconfirm, Select, Tag, message } from 'antd';
import type { FitReport, SheetDetail } from '@/lib/meli/editorial';
import type { Score } from '@/lib/meli/quality';
import { channel, useChannel } from './channelTools';
import MeliQualityList, { type SheetRow } from './MeliQualityList';
import MeliSheetEditor from './MeliSheetEditor';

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
      if (result.failed) message.warning('Se aplicaron '+(result.created??'—')+' asociaciones y fallaron '+result.failed+'. Revisa el resultado en MeLi.');
      else message.success(result.created!=null ? 'Compatibilidades creadas · '+result.created : 'Solicitud recibida. Comprueba las compatibilidades actualizadas.');
      refresh();
    } catch (e) { message.error((e as Error).message); }
    finally { setBusy(false); }
  };
  return <section>
    <div className="mc-heading"><h3>Compatibilidades de MeLi</h3><Button onClick={refresh} disabled={busy}>Actualizar</Button></div>
    <p>{itemId} · Una marca agrupada no confirma un modelo ni un año específico.</p>
    {status}
    {data && <>
      {data.incomplete && <Alert type="warning" message="MeLi marca la compatibilidad como incompleta." showIcon/>}
      {data.pending && <div className="mg-callout">
        <b>Sugerencias pendientes de Mercado Libre</b>
        <p>Se aplican en conjunto. Revisa los vehículos en Mercado Libre antes de aceptar. El detalle de esta lista solo corresponde a las asociaciones actuales.</p>
        <Popconfirm title="¿Revisaste el conjunto completo de sugerencias?" description="Esta acción aplica todas las sugerencias de MeLi a la publicación. Las correcciones de catálogo se gestionan en Mercado Libre."
          onConfirm={accept} okText="Aplicar todas" cancelText="Cancelar">
          <Button loading={busy}>Aceptar todas las sugerencias</Button>
        </Popconfirm>
      </div>}
      {data.universal && <Tag color="blue">Universal en los dominios indicados por MeLi</Tag>}
      {!data.available ? <p>MeLi no habilitó la consulta para esta publicación.</p> : !!data.products.length ? <>
        <Input allowClear aria-label="Buscar compatibilidad" placeholder="Filtrar marca, modelo o código" value={search}
          onChange={e=>{filter(e.target.value);show(8);}}/>
        {matches.slice(0,limit).map((p,i)=><div className="mc-line" key={(p.catalog_product_id ?? 'group')+i}>
          <span><b>{p.catalog_product_name || p.catalog_product_id || 'Asociación de catálogo'}</b>
            <small>{p.catalog_product_id ?? 'Resumen de marca'}{p.total!=null?' · '+p.total+' asociaciones':''}</small>
            {p.note && <small>{p.note}</small>}
            {p.restrictions?.map(r=><small key={r.attribute_id}>{r.attribute_id} · {r.attribute_values?.flatMap(a=>a.values?.map(v=>v.value_name)).join(', ')}</small>)}
          </span>
        </div>)}
        {!matches.length && <p>Sin coincidencias para este filtro.</p>}
        {matches.length>limit && <Button onClick={()=>show(limit+8)}>Ver más</Button>}
      </> : <p>Sin vehículos detallados en la respuesta de MeLi.</p>}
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
    <section className="mg-form"><div className="mc-heading"><h2>Fichas y calidad</h2><Tag>{approved} de {rows.length} con ficha guardada</Tag></div>
      <p>Mejora el nombre, la descripción, los datos técnicos y las fotos que revisa el comprador antes de decidir.</p>
      {catalog.status}
      <div className="mq-pick">
        <Select aria-label="Elegir ficha" placeholder="Buscar producto, combo o publicación" showSearch optionFilterProp="label"
          value={key} loading={catalog.loading} onChange={go}
          options={rows.map(r=>({value:r.key,label:(r.key.startsWith('combo:')?'Kit · ':'')+r.name+(r.itemId?' · '+r.itemId:'')+
            (versions[r.key] || r.version?' · Guardada':'')}))}/>
        {key && <Button onClick={()=>go()}>Ver lista</Button>}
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
