'use client';

import { useMemo, useState } from 'react';
import { Alert, Button, Tag } from 'antd';
import { priority, TIP_LABELS, type Score, type Tip, type TipKind } from '@/lib/meli/quality';
import { channel, Pager } from './channelTools';
import { readableName } from '@/lib/catalog/partName';
import { plural } from '../../ui/charts';

export type SheetRow = { key: string; name: string; itemId?: string; status?: string; version: number; visits: number | null; tips: Tip[] };

const STATUS: Record<string, string> = { PAUSED:'Pausada', UNDER_REVIEW:'En revisión de Mercado Libre', ERROR:'Con error' };
const KINDS = Object.keys(TIP_LABELS) as TipKind[];
const PAGE = 10;

export function ScoreValue({score}:{score?:Score}) {
  if (!score) return null;
  return score.score == null ? <small>{score.note ?? 'Sin puntaje'}</small> :
    <span className="mq-score" data-level={score.score<50?'low':score.score<80?'mid':'high'}><b>{score.score}</b> de 100{score.level && <small>{score.level}</small>}</span>;
}

/** Qué conviene mejorar primero: lo que tiene más pendientes y más visitas. */
export default function MeliQualityList({rows,scores,keep,open}:{rows:SheetRow[]; scores:Record<string,Score>; keep:(list:Score[])=>void; open:(key:string)=>void}) {
  const [filter,choose] = useState<TipKind>();
  const [offset,page] = useState(0);
  const [busy,work] = useState(false);
  const [error,fail] = useState('');
  const ranked = useMemo(()=>rows.filter(r=>r.status!=='CLOSED')
    .sort((a,b)=>priority(b.tips,b.visits)-priority(a.tips,a.visits)),[rows]);
  const matches = filter ? ranked.filter(r=>r.tips.some(t=>t.kind===filter)) : ranked;
  const visible = matches.slice(offset,offset+PAGE);
  const missing = visible.flatMap(r=>r.itemId && !scores[r.itemId] ? [r.itemId] : []);
  const consult = async () => {
    work(true);fail('');
    try { keep(await channel<Score[]>({action:'quality',itemIds:missing})); }
    catch(e) { fail((e as Error).message); }
    finally { work(false); }
  };
  if (!ranked.length) return <div className="mc-empty">Marca productos o combos para Mercado Libre y aparecerán aquí.</div>;
  return <section>
    <div className="mc-heading"><h3>Qué mejorar primero</h3>
      <Button loading={busy} disabled={!missing.length} onClick={consult}>{missing.length || busy ? 'Consultar los puntajes' : 'Puntajes consultados'}</Button></div>
    <p>Primero salen las que tienen más por mejorar y más visitas. El puntaje lo pone Mercado Libre.</p>
    <div className="mq-filters" role="group" aria-label="Qué falta mejorar">
      <button type="button" aria-pressed={!filter} onClick={()=>{choose(undefined);page(0);}}>Todas <b>{ranked.length}</b></button>
      {KINDS.map(kind=>({kind,count:ranked.filter(r=>r.tips.some(t=>t.kind===kind)).length})).filter(k=>k.count).map(({kind,count})=>
        <button key={kind} type="button" aria-pressed={filter===kind} onClick={()=>{choose(kind);page(0);}}>{TIP_LABELS[kind]} <b>{count}</b></button>)}
    </div>
    {!!error && <Alert type="warning" showIcon message={error}/>}
    <div>
      {visible.map(r=>{
        // Every listing starts without a sheet, so that tip only matters when it is the only one.
        const tips = r.tips.filter(t=>t.kind!=='sheet' || r.tips.length===1 || filter==='sheet');
        return <article className="mq-row" key={r.key}>
          <div><button type="button" className="mq-name" onClick={()=>open(r.key)}>{readableName(r.name)}</button>
            <small>{[r.key.startsWith('combo:') && 'Combo',r.itemId ? r.status && STATUS[r.status] : 'Sin publicar',r.visits!=null && plural(r.visits,'visita','visitas')+' en 30 días'].filter(Boolean).join(', ')}</small></div>
          <div className="mq-tips">{tips.map(t=><Tag key={t.kind}>{t.text}</Tag>)}{!r.tips.length && <Tag color="green">Nada por mejorar</Tag>}</div>
          <ScoreValue score={r.itemId ? scores[r.itemId] : undefined}/>
        </article>;
      })}
    </div>
    <Pager offset={offset} count={visible.length} total={matches.length} onChange={page}/>
  </section>;
}
