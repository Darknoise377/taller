'use client';

import { ChevronRight, CircleCheck, Link2, Plus } from 'lucide-react';
import Link from 'next/link';
import IntentLink from '@/components/IntentLink';
import type { Task } from '@/lib/panel/attention';
import type { HomePanel } from '@/lib/panel/home';
import { dayWords, wholeDay } from '@/lib/panel/period';
import { CHANNELS } from '@/lib/panel/sales';
import { formatCurrency } from '@/utils/formatCurrency';
import { ChannelMark, plural, SalesChart } from './ui/charts';
import { Card, FOCUS, LINK, PageHeader, PRIMARY, Rows, SECONDARY } from './ui/kit';

/** What the buyers asked in Mercado Libre and nobody has answered. It is the only thing that is asked outside, so it arrives later. */
export type Questions = 'asking' | 'failed' | { total: number; first?: string };

const asked = (questions: Questions): Task[] => typeof questions === 'string' || !questions.total ? [] : [{
  id: 'questions', count: questions.total, urgent: true, title: plural(questions.total, 'pregunta sin responder en Mercado Libre', 'preguntas sin responder en Mercado Libre'),
  detail: questions.first ? `«${questions.first}»` : 'Quien responde primero suele quedarse con la venta.', action: 'Responder', href: '/admin/meli?ver=atencion',
}];

/** The number goes on a plate and the phrase continues at its side. */
function TaskRow({ count, title, detail, action, href, urgent }: Task) {
  return (
    <li>
      <IntentLink href={href} className={`relative flex items-center gap-3.5 rounded-xl px-2 py-3 transition-colors hover:bg-(--faint) sm:gap-4 sm:px-3 ${FOCUS}`}>
        <span className="task-plate shrink-0" data-urgent={urgent}>{count}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold leading-snug"> {title.replace(/^\d+ /, '')}{urgent && <span className="sr-only">, urgente</span>}</span>
          <span className="mt-0.5 line-clamp-2 text-sm text-(--soft)">{detail}</span>
        </span>
        <span className="hidden shrink-0 text-sm font-semibold text-(--link) sm:inline">{action}</span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-(--soft)" />
      </IntentLink>
    </li>
  );
}

function Attention({ tasks, questions }: { tasks: Task[]; questions: Questions }) {
  const all = [...asked(questions), ...tasks];
  return (
    <Card title="Por atender">
      {all.length > 0 ? <ul className="-mx-2 divide-y divide-(--line) sm:-mx-3">{all.map((task) => <TaskRow key={task.id} {...task} />)}</ul>
        : typeof questions !== 'string' && (
          <div className="flex items-center gap-4 rounded-xl bg-(--good-faint) p-5">
            <CircleCheck aria-hidden="true" className="size-8 shrink-0 text-(--good)" />
            <div><p className="font-semibold">Todo al día</p><p className="text-sm text-(--soft)">No hay pedidos, despachos ni repuestos por atender.</p></div>
          </div>
        )}
      {typeof questions === 'string' && (
        <p role="status" className={`text-sm text-(--soft) ${all.length ? 'mt-3 border-t border-(--line) pt-3' : ''}`}>
          {questions === 'asking' ? 'Consultando las preguntas de Mercado Libre…' : <>No se pudo consultar si hay preguntas en Mercado Libre. <Link href="/admin/meli?ver=atencion" className={LINK}>Abrir Atención</Link></>}
        </p>
      )}
    </Card>
  );
}

function Month({ month, months }: Pick<NonNullable<HomePanel['sales']>, 'month' | 'months'>) {
  const { before, previousName } = month;
  return (
    <Card title="Ventas por mes" action={<Link href="/admin/analytics" className={`text-sm ${LINK}`}>Ver estadísticas</Link>}>
      <SalesChart slices={months} label="Ventas de los últimos seis meses" />
      <p className="mt-3 border-t border-(--line) pt-3 text-sm text-(--soft)">
        {before.count ? `A esta altura de ${previousName} ibas en ${formatCurrency(before.value)}, con ${plural(before.count, 'venta', 'ventas')}.` : `A esta altura de ${previousName} no habías vendido.`}
      </p>
    </Card>
  );
}

function Latest({ latest, now }: { latest: NonNullable<HomePanel['sales']>['latest']; now: number }) {
  return (
    <Card title="Últimas ventas" className="order-1 lg:order-none" action={<Link href="/admin/orders" className={`text-sm ${LINK}`}>Ver los pedidos</Link>}>
      {latest.length ? (
        <Rows rows={latest.map(({ channel, id, time, value, name, more }) => ({
          key: channel + id, href: channel === 'web' ? `/admin/orders?pedido=${id}` : '/admin/meli?ver=ventas', title: name + (more > 0 ? ` y ${more} más` : ''), side: formatCurrency(value),
          note: <span className="flex items-center gap-1.5"><ChannelMark channel={channel} />{CHANNELS[channel]}, {dayWords(time, now)}</span>,
        }))} />
      ) : <p className="text-sm text-(--soft)">Aún no hay ventas en los últimos seis meses.</p>}
    </Card>
  );
}

function Catalogue({ parts, withoutCost, withoutBrand, unpublished = 0 }: HomePanel['catalogue']) {
  const rows = [
    { left: withoutCost, text: 'sin costo de compra', why: 'Sin él no se sabe cuánto ganas en cada venta.', href: '/admin/products?ver=sin-costo' },
    { left: withoutBrand, text: 'sin marca', why: 'Con ella te encuentran mejor en Google y en la tienda.', href: '/admin/products?ver=sin-marca' },
    { left: unpublished, text: 'sin publicar en Mercado Libre', why: 'Tienen unidades y nadie los ve allá.', href: '/admin/meli?ver=corregir' },
  ].filter(({ left }) => left > 0);
  if (!rows.length) return null;
  return (
    <Card title="Completa tu catálogo" className="order-2 lg:order-none" text={`Tienes ${plural(parts, 'repuesto', 'repuestos')}.`}>
      <ul className="-mx-2 divide-y divide-(--line) sm:-mx-3">
        {rows.map(({ left, text, why, href }) => (
          <li key={href}>
            <IntentLink href={href} className={`relative flex items-center gap-4 rounded-xl px-2 py-3 transition-colors hover:bg-(--faint) sm:px-3 ${FOCUS}`}>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{plural(left, 'repuesto', 'repuestos')} {text}</span>
                <span className="mt-0.5 block text-sm text-(--soft)">{why}</span>
                <span aria-hidden="true" className="mt-2 block h-1.5 rounded-full bg-(--faint)"><span className="block h-full rounded-full bg-(--web)" style={{ width: `${(parts - left) / parts * 100}%` }} /></span>
              </span>
              <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-(--soft)" />
            </IntentLink>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function HomeView({ panel: { tasks, catalogue, sales }, questions, now }: { panel: HomePanel; questions: Questions; now: number }) {
  return (
    <>
      <PageHeader title={wholeDay(now)}>
        {sales && <Link href="/admin/products?nuevo=1" className={PRIMARY}><Plus aria-hidden="true" className="size-4" />Nuevo repuesto</Link>}
        <Link href="/admin/products?cobrar=1" className={SECONDARY}><Link2 aria-hidden="true" className="size-4" />Enlace de pago</Link>
      </PageHeader>
      {/* Two columns that grow on their own, and a single list on a phone: what to do, how it goes, what was sold and what is missing. */}
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-[1.25fr_1fr] lg:items-start">
        <div className="contents lg:grid lg:gap-5">
          <Attention tasks={tasks} questions={questions} />
          {sales && <Latest latest={sales.latest} now={now} />}
        </div>
        <div className="contents lg:grid lg:gap-5">
          {sales && <Month month={sales.month} months={sales.months} />}
          <Catalogue {...catalogue} />
        </div>
      </div>
    </>
  );
}
