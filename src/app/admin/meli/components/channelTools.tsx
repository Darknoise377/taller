'use client';

import { useEffect, useState } from 'react';
import { Alert, Button, Spin } from 'antd';

export async function channel<T>(params: Record<string,unknown>, signal?: AbortSignal, endpoint='/api/admin/meli/channel'): Promise<T> {
  const response = await fetch(endpoint,{ method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(params),signal,cache:'no-store' });
  const data = await response.json().catch(()=>null);
  if (!response.ok || !data) throw Object.assign(new Error(data?.error || 'No se pudo completar la operación.'),{status:response.status});
  return data;
}

export function useChannel<T>(params: Record<string,unknown> | null, endpoint='/api/admin/meli/channel') {
  const [nonce,reload] = useState(0);
  const [state,set] = useState<{key:string;value?:T;error?:string}>();
  const key = JSON.stringify(params);
  useEffect(()=>{
    if (key==='null') return;
    const controller = new AbortController();
    set({key});
    channel<T>(JSON.parse(key),controller.signal,endpoint)
      .then(value=>{if (!controller.signal.aborted) set({key,value});})
      .catch(e=>{if (!controller.signal.aborted) set({key,error:e.message});});
    return ()=>controller.abort();
  },[key,nonce,endpoint]);
  const data = state?.key===key ? state.value : undefined;
  const error = state?.key===key ? state.error : undefined;
  const refresh = ()=>reload(i=>i+1);
  const loading = !!params && !data && !error;
  const status = error ? <Alert type="warning" showIcon message={error} action={<Button onClick={refresh}>Reintentar</Button>}/>
    : loading ? <div className="mg-wait"><Spin size="small"/> Consultando el canal…</div> : null;
  return {data,refresh,loading,status,error};
}

export function Pager({offset,total,count,onChange}:{offset:number;total?:number;count:number;onChange:(n:number)=>void}) {
  if (!offset && count<10 && (total??count)<=count) return null;
  return <div className="mc-heading mg-pages">
    <Button disabled={!offset} onClick={()=>onChange(Math.max(0,offset-10))}>Anterior</Button>
    <small>Página {offset/10+1}{total!=null?' · '+total+' registros':''}</small>
    <Button disabled={total!=null?offset+10>=total:count<10} onClick={()=>onChange(offset+10)}>Siguiente</Button>
  </div>;
}

export const dateLabel = (date?:string) => date && Number.isFinite(Date.parse(date)) ?
  new Date(date).toLocaleString('es-CO',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'America/Bogota'}) : '—';
