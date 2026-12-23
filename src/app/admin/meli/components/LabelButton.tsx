'use client';

import { useState } from 'react';
import { Button, message } from 'antd';
import { FilePdfOutlined } from '@ant-design/icons';

export function LabelButton({ids,disabled=false}:{ids:string[];disabled?:boolean}) {
  const [busy,setBusy]=useState(false);
  async function download() {
    if (!ids.length || busy) return;
    setBusy(true);
    try {
      const response=await fetch('/api/admin/meli/dispatch',{method:'POST',cache:'no-store',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'labels',ids})});
      if (!response.ok || !response.headers.get('content-type')?.startsWith('application/pdf')) {
        const data=await response.json().catch(()=>null);
        throw Error(data?.error||'No se pudo obtener el PDF de MeLi.');
      }
      const url=URL.createObjectURL(await response.blob());
      const link=document.createElement('a');
      link.href=url;
      link.download='etiquetas-meli-'+ids.join('-')+'.pdf';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    } catch (e) {message.error((e as Error).message,7);}
    finally {setBusy(false);}
  }
  return <Button type="primary" icon={<FilePdfOutlined/>} disabled={disabled || !ids.length}
    loading={busy} onClick={download}>{ids.length>1?'Etiquetas PDF ('+ids.length+')':'Etiqueta PDF'}</Button>;
}
