'use client';

import { Suspense, useDeferredValue, useState } from 'react';
import Link from 'next/link';
import { FileSpreadsheet, Printer } from 'lucide-react';
import Sheet from '@/components/Sheet';
import { hasRole } from '@/config/adminMenu';
import { useAuth } from '@/context/AuthContext';
import { countViews, inMonth, matches, monthsOf, VIEWS, type PanelOrder } from '@/lib/panel/orders';
import { monthWords } from '@/lib/panel/period';
import { formatCurrency } from '@/utils/formatCurrency';
import { Failure, FIELD, LINK, Outcome, PageHeader, SECONDARY, Skeleton, Tabs } from '../ui/kit';
import { ORDERS_CHANGED } from '../ui/Shell';
import { useAddress } from '../ui/useAddress';
import { askPanel, useAction, usePanelData } from '../ui/usePanelData';
import { savePackingSlips, saveWorkbook } from './files';
import OrderDetail, { type OrderChanges } from './OrderDetail';
import OrderList from './OrderList';

type Answer = { items: PanelOrder[]; total: number };
const Waiting = () => <div role="status" aria-label="Cargando los pedidos" className="grid gap-4"><Skeleton className="h-11" /><Skeleton className="h-11" /><Skeleton className="h-96" /></div>;
const refreshMenu = () => window.dispatchEvent(new Event(ORDERS_CHANGED));

function Screen() {
  const { params, show, open, close } = useAddress();
  const { user } = useAuth();
  const { data, error, loading, reload, change } = usePanelData<Answer>('/api/orders?limit=200');
  const [text, setText] = useState(''), search = useDeferredValue(text.trim()), [month, setMonth] = useState('');
  const save = useAction(), now = Date.now();

  const orders = data?.items ?? [];
  const view = VIEWS.find(({ id }) => id === params.get('ver')) ?? VIEWS.find(({ id, has }) => id === 'despachar' && orders.some(has)) ?? VIEWS[4];
  const found = orders.filter((order) => inMonth(order, month) && matches(order, search)), counts = countViews(found);
  const shown = found.filter(view.has), sum = shown.reduce((total, order) => total + order.total, 0);
  const asked = params.get('pedido'), selected = orders.find(({ id }) => String(id) === asked);

  const update = (id: number) => async (changes: OrderChanges) => {
    const after = await askPanel<PanelOrder>(`/api/orders/${id}`, { method: 'PATCH', body: JSON.stringify(changes) });
    change((before) => ({ ...before, items: before.items.map((order) => order.id === id ? after : order) }));
    refreshMenu();
    return after;
  };
  const remove = (id: number) => async () => {
    await askPanel(`/api/orders/${id}`, { method: 'DELETE' });
    change((before) => ({ total: before.total - 1, items: before.items.filter((order) => order.id !== id) }));
    refreshMenu();
    close('pedido');
  };
  const resend = ({ id, reference }: PanelOrder) => async () => {
    await askPanel('/api/admin/emails/flush', { method: 'POST', body: JSON.stringify({ referenceCode: reference }) });
    const fresh = await askPanel<Answer>('/api/orders?limit=200');
    change(() => fresh);
    if (fresh.items.find((order) => order.id === id)?.unsent) throw new Error('El correo sigue sin salir. Avísale por WhatsApp.');
  };

  return (
    <>
      <PageHeader title="Pedidos" text={<>Los de tu página.{user && hasRole(user.role, 'ADMIN') && <> Los de Mercado Libre se despachan en <Link href="/admin/meli?ver=despachos" className={LINK}>su módulo</Link>.</>}</>}>
        {view.id === 'despachar' && shown.length > 0 && <button type="button" disabled={save.busy} onClick={() => void save.run(() => savePackingSlips(shown))} className={SECONDARY}><Printer aria-hidden="true" className="size-4" />Hojas para empacar</button>}
        <button type="button" disabled={!shown.length || save.busy} onClick={() => void save.run(() => saveWorkbook(shown))} className={SECONDARY}><FileSpreadsheet aria-hidden="true" className="size-4" />Bajar a Excel</button>
      </PageHeader>
      <Outcome problem={save.problem && 'No se pudo preparar el archivo. Intenta otra vez.'} />
      {error && <div className="mb-4"><Failure message={error} onRetry={reload} /></div>}
      {data ? (
        <>
          <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,26rem)_auto] sm:justify-start">
            <input type="search" value={text} onChange={(event) => setText(event.target.value)} aria-label="Buscar pedidos" placeholder="Buscar pedidos" className={FIELD} />
            <select value={month} onChange={(event) => setMonth(event.target.value)} aria-label="Mes" className={`${FIELD} w-auto!`}>
              <option value="">Todas las fechas</option>
              {monthsOf(orders).map((value) => <option key={value} value={value}>{monthWords(value)}</option>)}
            </select>
          </div>
          <Tabs label="Qué pedidos ver" tabs={VIEWS.map(({ id, label }) => ({ id, label, count: counts[id] }))} value={view.id} onChange={(id) => show({ ver: id })} />
          <div role="tabpanel" id={`parte-${view.id}`} aria-labelledby={`ver-${view.id}`} aria-busy={loading} className={`mt-4 transition-opacity ${loading ? 'opacity-50' : ''}`}>
            {shown.length > 0 && view.id !== 'todos' && view.id !== 'cancelados' && <p className="mb-3 text-sm text-(--soft)">{shown.length === 1 ? 'Es' : 'Suman'} <strong className="text-(--ink)">{formatCurrency(sum)}</strong>, con el envío incluido.</p>}
            <OrderList orders={shown} view={view.id} search={search} now={now} onOpen={(id) => open('pedido', id)} />
            {data.total > orders.length && <p className="mt-3 text-sm text-(--soft)">Ves los {orders.length} más recientes, de {data.total}.</p>}
          </div>
        </>
      ) : !error && <Waiting />}
      {asked && data && user && (
        <Sheet key={asked} side="right" title={selected ? `Pedido ${selected.id}` : 'Pedido'} onClose={() => close('pedido')}>
          {selected ? <OrderDetail order={selected} role={user.role} now={now} origin={window.location.origin} onChange={update(selected.id)} onDelete={remove(selected.id)} onResend={resend(selected)} />
            : <p className="py-6 text-sm">Ese pedido no está entre los más recientes, o ya no existe.</p>}
        </Sheet>
      )}
    </>
  );
}

export default function OrdersPage() {
  return <Suspense fallback={<Waiting />}><Screen /></Suspense>;
}
