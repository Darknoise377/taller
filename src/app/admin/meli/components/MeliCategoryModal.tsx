'use client';

import { useEffect, useState } from 'react';
import { Button, Modal } from 'antd';
import { correctionRequest, isReady, sendOneByOne, withEdit, type Correction, type Outcome } from '@/lib/meli/correctionModel';
import type { ListingRow } from '../types';
import { channel } from './channelTools';
import { OutcomeLine, SectionFields, useEdits } from './MeliCorrectionRow';

type Props = { listing:ListingRow; changed:()=>unknown; close:()=>void };

export function SectionForm({listing,changed,close}:Props) {
  const {productId,productName:name,meliItemId='',categoryAudit:audit} = listing, key = 'product:'+productId;
  const proposed = audit?.needsCorrection ? audit.targetId : undefined;
  const {edits:{[key]:edit},write,choose} = useEdits(proposed ? {[key]:{target:{id:proposed,sure:true}}} : {});
  const [busy,work] = useState(false);
  const [outcome,tell] = useState<Outcome>();
  useEffect(()=>{ if (proposed) void choose(key,proposed); },[key,proposed,choose]);
  const base: Correction = {key,name,itemId:meliItemId,status:null,sold:0,target:null,needs:null};
  const row = withEdit(base,edit), sent = outcome?.state==='done';
  const send = async (action:'move'|'replace') => {
    work(true);
    await sendOneByOne([row],()=>channel<Outcome>(correctionRequest(row,action)),(_,answer)=>tell(answer),()=>false);
    work(false);
    changed();
  };
  return <div className="fx-form">
    <div><b>{name}</b><small>{meliItemId} · {sent ? 'Antes en' : 'Hoy en'} {listing.meliCategoryPath || listing.meliCategoryName || 'una sección sin leer'}</small></div>
    {audit && !sent && <div className="fx-notice" data-right={!audit.needsCorrection}>{audit.reason}</div>}
    <SectionFields base={base} edit={edit} disabled={busy || sent} choose={section=>{tell(undefined);void choose(key,section);}} write={(field,value)=>{tell(undefined);write(key,field,value);}}/>
    {outcome && <OutcomeLine outcome={outcome} disabled={busy} again={()=>void send('replace')}/>}
    {/* The same button stays, so the keyboard keeps its place when it ends. */}
    <Button type="primary" loading={busy} disabled={!sent && (!isReady(row) || row.target?.id===listing.meliCategoryId)}
      onClick={sent ? close : ()=>void send('move')}>{sent ? 'Listo' : 'Mover a esta sección'}</Button>
  </div>;
}

/** Cambia la sección de una publicación. Varias a la vez se corrigen en la pestaña Corregir. */
export default function MeliCategoryModal(form:Props) {
  return <Modal open onCancel={form.close} footer={null} className="meli-modal" width="min(560px, 95vw)" title="Sección en Mercado Libre">
    <SectionForm key={form.listing.productId} {...form}/></Modal>;
}
