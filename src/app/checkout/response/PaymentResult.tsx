import type { ReactNode } from 'react';
import Link from 'next/link';
import { CheckIcon, ClockIcon, QuestionMarkCircleIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { WHATSAPP_BUTTON } from '@/components/InfoPage';
import OrderSteps from '@/components/OrderSteps';
import { shownCode } from '@/lib/orders/shownCode';
import type { ReturnStatus } from '@/lib/payments/paymentStatus';
import { whatsapp } from '@/lib/store/contact';

const RING = 'focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]';
const MAIN = `flex min-h-[52px] items-center justify-center rounded-xl bg-[#0A2A66] px-6 font-bold text-white transition-colors hover:bg-[#123a85] dark:bg-[#2E5FA7] dark:hover:bg-[#3a6fbd] ${RING}`;
const OTHER = `flex min-h-[52px] items-center justify-center rounded-xl border border-slate-300 px-6 font-semibold transition-colors hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800 ${RING}`;
const GOOD = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300';
const WAIT = 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200';
const BAD = 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300';

/** What each state means for the buyer. */
const STATES = {
  APPROVED: { Icon: CheckIcon, tone: GOOD, title: 'Pago confirmado', text: 'Gracias por tu compra. Te enviamos el detalle a tu correo y te escribimos otra vez cuando salga tu pedido.', reached: 2 },
  PENDING: { Icon: ClockIcon, tone: WAIT, title: 'Pago en proceso', text: 'Falta que tu banco lo confirme. Puedes cerrar esta página: te avisamos por correo.', reached: 1 },
  DECLINED: { Icon: XMarkIcon, tone: BAD, title: 'Pago rechazado', text: 'Tu pedido sigue guardado. Puedes intentarlo otra vez, con el mismo medio de pago o con otro, mientras queden unidades.' },
  WAITING: { Icon: ClockIcon, tone: WAIT, title: 'Tu pedido está sin pagar', text: 'Puedes pagarlo ahora, mientras queden unidades.' },
  SOLD_OUT: { Icon: XMarkIcon, tone: BAD, title: 'Ya no quedan unidades', text: 'Lo que pediste se agotó y por eso no abrimos el pago. Escríbenos y te ayudamos a encontrar una opción.' },
  CLOSED: { Icon: XMarkIcon, tone: BAD, title: 'No pudimos abrir el pago', text: 'No se ha cobrado nada. Intenta otra vez en unos minutos o escríbenos y te ayudamos a pagar.' },
  UNKNOWN: { Icon: QuestionMarkCircleIcon, tone: WAIT, title: 'No pudimos ver tu pago', text: 'Si ya pagaste, no lo repitas. Rastrea tu pedido o escríbenos y lo revisamos contigo.' },
} satisfies Record<ReturnStatus | 'WAITING' | 'SOLD_OUT' | 'CLOSED', { Icon: typeof CheckIcon; tone: string; title: string; text: string; reached?: number }>;

export type PaymentState = keyof typeof STATES;

/** What the buyer sees on coming back from paying. Without a status, the store is still asking for it. */
export default function PaymentResult({ status, code }: { status: PaymentState | null; code: string | null }) {
  if (!status) {
    return (
      <div role="status" className="flex items-center gap-3 text-lg">
        <span aria-hidden="true" className="size-6 animate-spin rounded-full border-[3px] border-slate-300 border-t-[#0A2A66] dark:border-slate-600 dark:border-t-white" />
        Consultando tu pago…
      </div>
    );
  }

  const state = STATES[status], { Icon } = state;
  const help = whatsapp(code ? `Hola, quiero consultar mi pedido #${code}` : 'Hola, quiero consultar un pedido que hice en la página.');
  const actions: ReactNode = status === 'SOLD_OUT' ? (
    <>
      <a href={help} target="_blank" rel="noopener noreferrer" className={WHATSAPP_BUTTON}>Buscar una opción por WhatsApp</a>
      <Link href="/products" className={OTHER}>Ver otros repuestos</Link>
    </>
  ) : (
    <>
      {status === 'DECLINED' || status === 'WAITING' || status === 'CLOSED'
        ? <a href={`/api/wompi/redirect?ref=${encodeURIComponent(code ?? '')}`} className={MAIN}>{status === 'WAITING' ? 'Pagar ahora' : 'Intentar el pago otra vez'}</a>
        : <Link href={code ? `/seguimiento?ref=${encodeURIComponent(code)}` : '/seguimiento'} className={MAIN}>Rastrear mi pedido</Link>}
      <a href={help} target="_blank" rel="noopener noreferrer" className={OTHER}>Escribir por WhatsApp</a>
    </>
  );

  return (
    <div role="status">
      <span aria-hidden="true" className={`flex size-14 items-center justify-center rounded-full ${state.tone}`}><Icon className="size-7 stroke-2" /></span>
      <h1 className="mt-5 text-balance text-3xl font-extrabold tracking-tight text-[#0A2A66] dark:text-white">{state.title}</h1>
      {code && <p className="mt-1.5 font-semibold">{`Pedido #${shownCode(code)}`}</p>}
      <p className="mt-3 text-lg leading-relaxed text-slate-700 dark:text-slate-300">{state.text}</p>
      {'reached' in state && <div className="mt-8 rounded-2xl border border-slate-200 px-2 py-5 dark:border-slate-700"><OrderSteps reached={state.reached} /></div>}
      <div className="mt-8 grid gap-3 sm:grid-cols-2">{actions}</div>
    </div>
  );
}
