'use client';

import { Suspense, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import Sheet from '@/components/Sheet';
import { TALK_VIEWS, waiting, type Talk, type TalkRow } from '@/lib/panel/conversations';
import { PERIODS, readDays } from '@/lib/panel/period';
import { Choice, Failure, FIELD, PageHeader, SECONDARY, Skeleton, Tabs } from '../ui/kit';
import { useAddress } from '../ui/useAddress';
import { usePanelData } from '../ui/usePanelData';
import TalkList from './TalkList';
import TalkView from './TalkView';

type Answer = { rows: TalkRow[]; connected: { assistant: boolean; whatsapp: boolean } };
const Waiting = () => <div role="status" aria-label="Cargando las conversaciones" className="grid gap-4"><Skeleton className="h-11" /><Skeleton className="h-96" /></div>;
const periods = PERIODS.map(({ days, label }) => ({ value: days, label }));

function OpenTalk({ id, now }: { id: string; now: number }) {
  const { data, error, reload } = usePanelData<Talk>(`/api/admin/chat-analytics/${encodeURIComponent(id)}`);
  return data ? <TalkView talk={data} now={now} /> : error ? <Failure message={error} onRetry={reload} /> : <Skeleton className="mt-2 h-96" />;
}

function Screen() {
  const { params, show, open, close } = useAddress(), now = useMemo(() => Date.now(), []), search = params.get('buscar') ?? '', days = readDays(params.get('dias') ?? 30);
  const [text, setText] = useState(search);
  const { data, error, loading, reload } = usePanelData<Answer>(`/api/admin/chat-analytics?dias=${days}&buscar=${encodeURIComponent(search)}`);
  const rows = data?.rows ?? [], view = TALK_VIEWS.find(({ id }) => id === params.get('ver')) ?? TALK_VIEWS[0], asked = params.get('chat');
  const pending = rows.filter(waiting).length;

  return (
    <>
      <PageHeader title="Conversaciones" text={data && !data.connected.whatsapp ? 'Lo que la gente le pregunta al asistente en la tienda y en Messenger. En WhatsApp no está conectado.' : 'Lo que la gente le pregunta al asistente en la tienda, WhatsApp y Messenger.'}>
        <Choice label="Período" options={periods} value={days} onChange={(value) => show({ dias: value })} />
      </PageHeader>
      {data && !data.connected.assistant && <p role="alert" className="mb-4 rounded-2xl border border-(--line) bg-(--bad-faint) p-4 text-sm font-medium text-(--bad)">El asistente no está contestando: falta su conexión con la inteligencia artificial.</p>}
      <form role="search" onSubmit={(event) => { event.preventDefault(); show({ buscar: text.trim() || null }); }} className="mb-3 flex max-w-xl gap-2">
        <input type="search" value={text} onChange={({ target }) => { setText(target.value); if (!target.value && search) show({ buscar: null }); }} aria-label="Buscar en las conversaciones" placeholder="Repuesto, moto o celular" className={FIELD} />
        <button type="submit" className={SECONDARY}><Search aria-hidden="true" className="size-4" />Buscar</button>
      </form>
      {error && <div className="mb-4"><Failure message={error} onRetry={reload} /></div>}
      {data ? (
        <>
          <Tabs label="Qué conversaciones ver" tabs={TALK_VIEWS.map(({ id, label, has }) => ({ id, label, count: rows.filter(has).length }))} value={view.id} onChange={(id) => show({ ver: id })} />
          <div role="tabpanel" id={`parte-${view.id}`} aria-labelledby={`ver-${view.id}`} aria-busy={loading} className={`mt-4 transition-opacity ${loading ? 'opacity-50' : ''}`}>
            {view.id === 'sin-respuesta' && pending > 0 && <p className="mb-3 text-sm text-(--soft)">{pending === 1 ? 'A una le puedes escribir' : `A ${pending} les puedes escribir`}: un mensaje a tiempo puede cerrar la venta.</p>}
            <TalkList rows={rows.filter(view.has)} view={view.id} search={search} now={now} onOpen={(id) => open('chat', id)} />
          </div>
        </>
      ) : !error && <Waiting />}
      {asked && <Sheet key={asked} side="right" title={rows.find(({ id }) => String(id) === asked)?.who ?? 'Conversación'} onClose={() => close('chat')}><OpenTalk id={asked} now={now} /></Sheet>}
    </>
  );
}

export default function ConversationsPage() {
  return <Suspense fallback={<Waiting />}><Screen /></Suspense>;
}
