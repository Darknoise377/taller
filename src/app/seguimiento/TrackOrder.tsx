'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { TEXT_LINK } from '@/components/InfoPage';
import OrderSteps from '@/components/OrderSteps';
import { whatsapp } from '@/lib/store/contact';
import type { OrderStatus } from '@/types/order';

interface Tracked {
  referenceCode: string;
  status: OrderStatus;
  updatedAt: string;
  /** Whether it can still be paid online. */
  payable?: boolean;
}

const RING = 'focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]';
const MAIN = `flex min-h-[50px] items-center justify-center rounded-xl bg-[#0A2A66] px-6 font-bold text-white transition-colors hover:bg-[#123a85] dark:bg-[#2E5FA7] dark:hover:bg-[#3a6fbd] ${RING}`;

/** What each state means for the buyer: its name, what follows and how far it has gone. */
function meaning({ status, payable }: Tracked): [name: string, follows: string, reached: number] {
  const pay = 'Puedes pagarlo ahora si todavía quedan unidades.';
  switch (status) {
    case 'APPROVED': return ['Pago recibido', 'Estamos preparando tu pedido. Te escribimos al correo cuando salga.', 2];
    case 'SHIPPED': return ['Va en camino', 'Tu pedido ya salió hacia la dirección que nos diste.', 3];
    case 'DECLINED': return ['Pago rechazado', payable ? pay : 'Escríbenos y lo revisamos contigo.', 0];
    case 'CANCELLED': return ['Pedido cancelado', payable ? `Se canceló sin recibir el pago. ${pay}` : 'Si tienes dudas, escríbenos.', 0];
    default: return payable ? ['Falta el pago', pay, 1] : ['Esperando el pago', 'Tu pago está en camino. Te avisamos por correo cuando se confirme.', 1];
  }
}

export function OrderState({ order }: { order: Tracked }) {
  const [name, follows, reached] = meaning(order);
  return (
    <section aria-label="Tu pedido" className="mt-8 rounded-2xl border border-slate-200 p-5 dark:border-slate-700 sm:p-7">
      <h2 className="text-2xl font-extrabold tracking-tight text-[#0A2A66] dark:text-white">{name}</h2>
      <p className="mt-2 text-lg leading-relaxed text-slate-700 dark:text-slate-300">{follows}</p>
      {reached > 0 && <div className="mt-6"><OrderSteps reached={reached} /></div>}
      <div className="mt-7 grid gap-3 sm:grid-cols-2">
        {order.payable && <a href={`/api/wompi/redirect?ref=${encodeURIComponent(order.referenceCode)}`} className={MAIN}>{order.status === 'DECLINED' ? 'Intentar el pago otra vez' : 'Pagar ahora'}</a>}
        <a href={whatsapp(`Hola, quiero consultar mi pedido #${order.referenceCode}`)} target="_blank" rel="noopener noreferrer" className={`flex min-h-[50px] items-center justify-center rounded-xl border border-slate-300 px-6 font-semibold transition-colors hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800 ${RING}`}>Preguntar por WhatsApp</a>
      </div>
      <p className="mt-6 break-all text-sm text-slate-600 dark:text-slate-400">Código: {order.referenceCode}</p>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Última actualización: {new Date(order.updatedAt).toLocaleString('es-CO', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' })}</p>
    </section>
  );
}

export default function TrackOrder() {
  const [code, setCode] = useState('');
  const [order, setOrder] = useState<Tracked | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const search = useCallback(async (wanted: string) => {
    setBusy(true);
    setProblem('');
    setOrder(null);
    try {
      const res = await fetch(`/api/orders/status/${encodeURIComponent(wanted)}`);
      if (res.ok) setOrder(await res.json());
      else setProblem(res.status === 404 ? 'No encontramos un pedido con ese código. Revisa que esté completo.' : 'No pudimos consultar tu pedido. Intenta de nuevo.');
    } catch {
      setProblem('No hay conexión. Revísala e intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  }, []);

  // The email of the purchase and the page of the payment bring the code in the address.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('ref')?.trim();
    if (!wanted) return;
    setCode(wanted);
    void search(wanted);
  }, [search]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (code.trim()) void search(code.trim());
  };

  return (
    <>
      <form onSubmit={submit}>
        <label htmlFor="refcode" className="mb-1.5 block font-semibold">Código del pedido</label>
        <div className="flex gap-2">
          <input id="refcode" value={code} onChange={(event) => setCode(event.target.value)} required autoComplete="off" autoCapitalize="none" spellCheck={false} className={`min-h-[50px] w-full min-w-0 rounded-xl border border-slate-300 bg-white px-4 text-base dark:border-slate-600 dark:bg-slate-900 ${RING}`} />
          <button type="submit" disabled={busy} className={`${MAIN} shrink-0 disabled:opacity-60`}>{busy ? 'Buscando…' : 'Buscar'}</button>
        </div>
      </form>
      <div role="status">
        {problem && (
          <p className="mt-4 rounded-xl border border-red-300 bg-red-50 p-4 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100">
            {problem} <a href={whatsapp('Hola, quiero saber en qué va mi pedido.')} target="_blank" rel="noopener noreferrer" className={TEXT_LINK}>Preguntar por WhatsApp</a>
          </p>
        )}
        {order && <OrderState order={order} />}
      </div>
    </>
  );
}
