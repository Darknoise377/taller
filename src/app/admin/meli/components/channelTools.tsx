'use client';

import { useEffect, useState } from 'react';
import { Alert, Button, Spin } from 'antd';
import { momentWords } from '@/lib/panel/period';

export async function channel<T>(params: Record<string,unknown>, signal?: AbortSignal, endpoint='/api/admin/meli/channel'): Promise<T> {
  const response = await fetch(endpoint,{ method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(params),signal,cache:'no-store' });
  const data = await response.json().catch(()=>null);
  if (response.status===401) throw Object.assign(new Error('Tu sesión terminó. Vuelve a entrar al panel.'),{status:401});
  if (!response.ok || !data) throw Object.assign(new Error(data?.error || 'No se pudo completar. Intenta otra vez.'),{status:response.status});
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
    : loading ? <div className="mg-wait"><Spin size="small"/> Consultando Mercado Libre…</div> : null;
  return {data,refresh,loading,status,error};
}

export function Pager({offset,total,count,onChange}:{offset:number;total?:number;count:number;onChange:(n:number)=>void}) {
  if (!offset && count<10 && (total??count)<=count) return null;
  return <div className="mc-heading mg-pages">
    <Button disabled={!offset} onClick={()=>onChange(Math.max(0,offset-10))}>Anterior</Button>
    <small>Página {offset/10+1}{total!=null?' de '+Math.ceil(total/10):''}</small>
    <Button disabled={total!=null?offset+10>=total:count<10} onClick={()=>onChange(offset+10)}>Siguiente</Button>
  </div>;
}

/** «hoy a las 4:07 p. m.», «el 15 de diciembre a la 1:30 p. m.»: goes in the middle of a sentence. */
export const dateLabel = (date?:string|number|null) => { const time = typeof date === 'number' ? date : Date.parse(date ?? ''); return Number.isFinite(time) ? momentWords(time,Date.now()) : 'sin fecha'; };
/** The same, when the line begins with it. */
export const lineDate = (date?:string|number|null) => dateLabel(date).replace(/^./, letter=>letter.toUpperCase());
