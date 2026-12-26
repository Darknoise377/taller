'use client';

import { Suspense, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { auditWords, type AuditPage } from '@/lib/panel/audit';
import { dayWords, hourWords } from '@/lib/panel/period';
import { Card, Empty, Failure, FIELD, PageHeader, Rows, SECONDARY, Skeleton } from '../ui/kit';
import { useAddress } from '../ui/useAddress';
import { usePanelData } from '../ui/usePanelData';

const Waiting = () => <div role="status" aria-label="Cargando el registro"><Skeleton className="h-96" /></div>;

function Screen() {
  const { params, show } = useAddress(), now = useMemo(() => Date.now(), []), page = Math.max(1, Number(params.get('pagina')) || 1), asked = params.get('buscar') ?? '';
  const [text, setText] = useState(asked);
  const { data, error, loading, reload } = usePanelData<AuditPage>(`/api/admin/security-audit?page=${page}&q=${encodeURIComponent(asked)}`);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1, go = (to: number) => show({ pagina: to > 1 ? to : null });
  return (
    <>
      <PageHeader title="Registro de seguridad" text="Quién cambió usuarios y pedidos, y cuándo." />
      <form role="search" onSubmit={(event) => { event.preventDefault(); show({ buscar: text.trim() || null, pagina: null }); }} className="mb-4 flex max-w-xl gap-2">
        <input type="search" value={text} onChange={({ target }) => setText(target.value)} placeholder="Persona o pedido" aria-label="Buscar en el registro" className={FIELD} />
        <button type="submit" className={SECONDARY}><Search aria-hidden="true" className="size-4" />Buscar</button>
      </form>
      {error && <div className="mb-4"><Failure message={error} onRetry={reload} /></div>}
      {data ? (
        <Card className={`transition-opacity ${loading ? 'opacity-60' : ''}`}>
          <div aria-busy={loading}>
            {data.items.length ? <Rows rows={data.items.map((row) => {
              const { text: what, href } = auditWords(row), time = Date.parse(row.createdAt), when = `${dayWords(time, now)}, ${hourWords(time)}`;
              return { key: String(row.id), href, title: what, side: <span className="hidden font-normal text-(--soft) sm:inline">{when}</span>, note: <span className="[overflow-wrap:anywhere]"><span className="block sm:hidden">{when}</span>{row.actorEmail ?? 'Alguien sin sesión'}{row.ip && row.ip !== 'unknown' && `, desde ${row.ip}`}</span> };
            })} /> : <Empty title={asked ? `Nada coincide con «${asked}»` : 'Todavía no hay nada que mostrar'}>{asked ? 'Prueba con parte del correo o del número del pedido.' : 'Aquí quedan los cambios de usuarios y de pedidos.'}</Empty>}
          </div>
          {pages > 1 && (
            <nav aria-label="Páginas del registro" className="mt-4 flex items-center justify-between gap-3 border-t border-(--line) pt-4 text-sm">
              <button type="button" disabled={page <= 1} onClick={() => go(page - 1)} className={SECONDARY}><ChevronLeft aria-hidden="true" className="size-4" />Más nuevos</button>
              <span className="text-(--soft)">{page} de {pages}</span>
              <button type="button" disabled={page >= pages} onClick={() => go(page + 1)} className={SECONDARY}>Más viejos<ChevronRight aria-hidden="true" className="size-4" /></button>
            </nav>
          )}
        </Card>
      ) : !error && <Waiting />}
    </>
  );
}

export default function SecurityAuditPage() {
  return <Suspense fallback={<Waiting />}><Screen /></Suspense>;
}
